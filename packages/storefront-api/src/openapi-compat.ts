type Json = Record<string, unknown>;

type Sch = {
  type?: unknown;
  enum?: unknown;
  properties?: unknown;
  required?: unknown;
  items?: unknown;
  anyOf?: unknown;
  oneOf?: unknown;
};

const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

function compareSchema(baseIn: unknown, nextIn: unknown, at: string, out: string[]): void {
  if (!isObj(baseIn)) return;
  if (!isObj(nextIn)) {
    out.push(`${at}: schema removed`);
    return;
  }
  const base: Sch = baseIn;
  const next: Sch = nextIn;
  for (const key of ["anyOf", "oneOf"] as const) {
    const branches = base[key];
    if (!Array.isArray(branches)) continue;
    const nextBranches = Array.isArray(next[key]) ? (next[key] as unknown[]) : [];
    branches.forEach((b, i) => {
      const hit = nextBranches.some((n) => {
        const probe: string[] = [];
        compareSchema(b, n, at, probe);
        return probe.length === 0;
      });
      if (!hit) out.push(`${at}: ${key} branch ${i} removed or changed`);
    });
    return;
  }
  if (base.type !== undefined && JSON.stringify(base.type) !== JSON.stringify(next.type)) {
    out.push(`${at}: type changed`);
    return;
  }
  if (Array.isArray(base.enum)) {
    const kept = Array.isArray(next.enum) ? next.enum : [];
    for (const v of base.enum) {
      if (!kept.includes(v)) out.push(`${at}: enum value ${JSON.stringify(v)} removed`);
    }
  }
  if (Array.isArray(base.required)) {
    const kept = Array.isArray(next.required) ? next.required : [];
    for (const name of base.required) {
      if (!kept.includes(name)) out.push(`${at}.${name}: no longer always present`);
    }
  }
  if (isObj(base.properties)) {
    const nextProps = isObj(next.properties) ? next.properties : {};
    for (const [name, schema] of Object.entries(base.properties)) {
      compareSchema(schema, nextProps[name], `${at}.${name}`, out);
    }
  }
  if (base.items !== undefined) compareSchema(base.items, next.items, `${at}[]`, out);
}

function dig(root: unknown, ...keys: string[]): unknown {
  let cur = root;
  for (const k of keys) cur = isObj(cur) ? cur[k] : undefined;
  return cur;
}

function entries(v: unknown): [string, unknown][] {
  return isObj(v) ? Object.entries(v) : [];
}

export function findBreakingChanges(baseline: unknown, current: unknown): string[] {
  const out: string[] = [];
  for (const [path, methods] of entries(dig(baseline, "paths"))) {
    const nextMethods = dig(current, "paths", path);
    if (!isObj(nextMethods)) {
      out.push(`${path}: path removed`);
      continue;
    }
    for (const [method, op] of entries(methods)) {
      const nextOp = nextMethods[method];
      if (!isObj(nextOp)) {
        out.push(`${method.toUpperCase()} ${path}: method removed`);
        continue;
      }
      for (const [status, res] of entries(dig(op, "responses"))) {
        const where = `${method.toUpperCase()} ${path} ${status}`;
        const nextRes = dig(nextOp, "responses", status);
        if (!isObj(nextRes)) {
          out.push(`${where}: response removed`);
          continue;
        }
        for (const [mime, body] of entries(dig(res, "content"))) {
          const schema = dig(body, "schema");
          if (schema === undefined) continue;
          const nextSchema = dig(nextRes, "content", mime, "schema");
          compareSchema(schema, nextSchema, `${where} ${mime}`, out);
        }
      }
    }
  }
  return out;
}
