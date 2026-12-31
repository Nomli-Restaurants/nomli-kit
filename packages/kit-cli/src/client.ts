import { SITE_LIMITS, type SiteManifestBody, type ThemeManifestUpload } from "@nomli/deploy-spec";
import { CliError, EXIT } from "./io";
import { en, plain } from "./strings";

export const DEPLOY_TOKEN_SHAPE = /^nomli_dt_[A-Za-z0-9]{40}$/;
const SHOWN_LENGTH = 12;

/** The same prefix the Website screen lists, so a refused token can be matched there. */
export const tokenHint = (token: string) => token.slice(0, SHOWN_LENGTH);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export type DeploymentSummary = {
  id: string;
  status: string;
  fileCount: number;
  totalBytes: number;
  createdAt: string;
};

export type ThemeSetFile = { path: string; sha256: string; size: number };
export type ThemeSet = { deploymentId: string | null; files: ThemeSetFile[] };

type Problem = {
  code?: unknown;
  context?: {
    problems?: unknown;
    missing?: unknown;
    digests?: unknown;
    lint?: unknown;
    scan?: unknown;
  };
};

const SEED_IDS = [
  ["section", "sectionId"],
  ["block", "blockId"],
  ["setting", "settingId"],
] as const;

export const problemLine = (path: string, reason: string, where = "") =>
  reason === "video_too_large"
    ? en.videoTooLarge(path, SITE_LIMITS.maxVideoBytes / (1024 * 1024))
    : en.problem(path, reason, where);

function pathProblemLine(p: Record<string, unknown>): string {
  if (p["path"] === "*") return en.setProblem(plain(p["reason"]));
  const where = SEED_IDS.flatMap(([label, key]) =>
    typeof p[key] === "string" ? [`${label} ${plain(p[key])}`] : [],
  );
  return problemLine(plain(p["path"]), plain(p["reason"]), where.join(", "));
}

function findingLines(ctx: NonNullable<Problem["context"]>): string[] {
  const lines: string[] = [];
  if (Array.isArray(ctx.lint)) {
    for (const f of ctx.lint.filter(isRecord)) {
      lines.push(
        en.lintFinding(plain(f["path"]), plain(f["line"]), plain(f["rule"]), plain(f["severity"])),
      );
    }
  }
  if (Array.isArray(ctx.scan)) {
    for (const f of ctx.scan.filter(isRecord)) {
      lines.push(
        en.scanFinding(
          plain(f["path"]),
          plain(f["rule"]),
          plain(f["severity"]),
          plain(f["detail"]),
        ),
      );
    }
  }
  return lines;
}

function problemLines(body: Problem): string[] {
  const ctx = body.context ?? {};
  const lines: string[] = [];
  if (Array.isArray(ctx.problems))
    lines.push(...ctx.problems.filter(isRecord).map(pathProblemLine));
  lines.push(...findingLines(ctx));
  for (const [list, reason] of [
    [ctx.missing, "missing"],
    [ctx.digests, "size_mismatch"],
  ] as const) {
    if (Array.isArray(list)) for (const d of list) lines.push(en.problem(plain(d), reason));
  }
  return lines;
}

const isStrings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

const isSummary = (d: unknown) =>
  isRecord(d) &&
  typeof d["id"] === "string" &&
  typeof d["status"] === "string" &&
  typeof d["fileCount"] === "number" &&
  typeof d["totalBytes"] === "number" &&
  typeof d["createdAt"] === "string";

function transport(api: string, tenant: string, token: string) {
  const base = `${api}/site-deploy/v1/tenants/${encodeURIComponent(tenant)}`;
  const origin = new URL(api).origin;

  async function request(
    method: string,
    path: string,
    body?: string | Uint8Array,
    type?: string,
  ): Promise<Response> {
    const headers: Record<string, string> = { authorization: `Bearer ${token}` };
    if (type) headers["content-type"] = type;
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method,
        headers,
        body: body ?? null,
        redirect: "error",
      });
    } catch {
      throw new CliError(EXIT.network, en.network(origin));
    }
    if (res.ok) return res;
    const problem = (await res.json().catch(() => ({}))) as Problem;
    const code = typeof problem.code === "string" ? problem.code : "";
    if (res.status === 401) throw new CliError(EXIT.auth, en.tokenRefused(tokenHint(token)));
    if (code === "site_deploy.tenant_not_found") {
      throw new CliError(EXIT.auth, en.wrongTenant(tenant, tokenHint(token)));
    }
    if (code === "site_deploy.storage_unavailable") {
      throw new CliError(EXIT.network, en.storageUnavailable);
    }
    if (code === "themes.install_not_found") throw new CliError(EXIT.problems, en.installNotFound);
    if (res.status >= 500) throw new CliError(EXIT.network, en.serverError(res.status));
    throw new CliError(EXIT.problems, en.refused(res.status, plain(code)), problemLines(problem));
  }

  async function call<T>(
    method: string,
    path: string,
    valid: (json: unknown) => T | null,
    body?: string | Uint8Array,
    type?: string,
  ): Promise<T> {
    const res = await request(method, path, body, type);
    const parsed = valid(await res.json().catch(() => null));
    if (parsed === null) throw new CliError(EXIT.network, en.serverError(res.status));
    return parsed;
  }

  return { request, call };
}

export function deployClient(api: string, tenant: string, token: string) {
  const { call } = transport(api, tenant, token);

  return {
    create: (manifest: SiteManifestBody | ThemeManifestUpload) =>
      call(
        "POST",
        "/deployments",
        (j) =>
          isRecord(j) && typeof j["id"] === "string" && isStrings(j["missing"])
            ? { id: j["id"], missing: j["missing"] }
            : null,
        JSON.stringify(manifest),
        "application/json",
      ),
    upload: (deploymentId: string, digest: string, bytes: Uint8Array) =>
      call(
        "PUT",
        `/blobs/${digest}?deployment=${encodeURIComponent(deploymentId)}`,
        (j) => (isRecord(j) ? j : null),
        bytes,
        "application/octet-stream",
      ),
    finalize: (deploymentId: string) =>
      call("POST", `/deployments/${encodeURIComponent(deploymentId)}/finalize`, (j) =>
        isRecord(j) && typeof j["id"] === "string"
          ? { id: j["id"], previewUrl: j["previewUrl"] }
          : null,
      ),
    list: () =>
      call("GET", "/deployments", (j) =>
        isRecord(j) && Array.isArray(j["deployments"]) && j["deployments"].every(isSummary)
          ? { deployments: j["deployments"] as DeploymentSummary[] }
          : null,
      ),
  };
}

export type DeployClient = ReturnType<typeof deployClient>;

const SHA256_HEX = /^[a-f0-9]{64}$/;

const isThemeSetFile = (f: unknown): f is ThemeSetFile =>
  isRecord(f) &&
  typeof f["path"] === "string" &&
  typeof f["sha256"] === "string" &&
  SHA256_HEX.test(f["sha256"]) &&
  typeof f["size"] === "number" &&
  Number.isSafeInteger(f["size"]) &&
  f["size"] >= 0;

export function themePullClient(api: string, tenant: string, token: string) {
  const { request, call } = transport(api, tenant, token);
  const root = (installId: string) => `/themes/${encodeURIComponent(installId)}/files`;

  return {
    list: (installId: string) =>
      call("GET", root(installId), (j): ThemeSet | null => {
        if (!isRecord(j) || !Array.isArray(j["files"]) || !j["files"].every(isThemeSetFile)) {
          return null;
        }
        const id = j["deploymentId"];
        return typeof id === "string" || id === null
          ? { deploymentId: id, files: j["files"] }
          : null;
      }),
    blob: async (installId: string, sha256: string, maxBytes: number) => {
      const res = await request("GET", `${root(installId)}/${sha256}`);
      const reader = res.body?.getReader();
      if (!reader) throw new CliError(EXIT.network, en.serverError(res.status));
      const chunks: Uint8Array[] = [];
      let total = 0;
      try {
        for (let r = await reader.read(); !r.done; r = await reader.read()) {
          total += r.value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new CliError(EXIT.problems, en.pullBlobOversize);
          }
          chunks.push(r.value);
        }
      } catch (err) {
        if (err instanceof CliError) throw err;
        throw new CliError(EXIT.network, en.serverError(res.status));
      }
      return Buffer.concat(chunks);
    },
  };
}

export type ThemePullClient = ReturnType<typeof themePullClient>;
