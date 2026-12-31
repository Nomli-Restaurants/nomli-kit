import { parseArgs } from "node:util";
import { DEPLOY_TOKEN_SHAPE, deployClient } from "./client";
import { readConfig, resolveDeployApi } from "./config";
import { CliError, DEPLOY_TOKEN_ENV, EXIT, type Io } from "./io";
import { en } from "./strings";

export async function deployments(args: string[], io: Io): Promise<void> {
  const { values } = parseArgs({
    args,
    options: { api: { type: "string" } },
    strict: true,
    allowPositionals: false,
  });
  const token = io.env[DEPLOY_TOKEN_ENV];
  const api = resolveDeployApi(values.api, io.env);
  if (!token) throw new CliError(EXIT.auth, en.tokenMissing);
  if (!DEPLOY_TOKEN_SHAPE.test(token)) throw new CliError(EXIT.auth, en.tokenMalformed);
  const config = await readConfig(io.cwd);
  const { deployments: rows } = await deployClient(api, config.tenant, token).list();
  if (rows.length === 0) io.out(en.noDeployments);
  for (const d of rows)
    io.out(en.deploymentRow(d.id, d.status, d.fileCount, d.totalBytes, d.createdAt));
}
