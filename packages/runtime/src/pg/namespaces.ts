/**
 * Namespaces (wren designs/2026-11-30-shared-job-runtime.md, Option 2 C): `rt.services` says which
 * namespace each service is in; the operator sets it. A door token names a grant; the grant names
 * what it may touch. A service with no row is in no namespace: every grant is refused.
 */
import type postgres from "postgres";

type Sql = postgres.Sql | postgres.TransactionSql;

export interface Grant {
  /** Namespaces whose services it may call, send to, read and resolve awakeables of. */
  namespaces: readonly string[];
  /** Services it may register and claim over `/rt/*`: a name, or `namespace:<ns>` for all of one. */
  pulls: readonly string[];
  /** `GET /rt/events`: every namespace's run events. */
  events?: boolean;
}

/** Service → namespace. */
export async function serviceNamespaces(sql: Sql): Promise<Map<string, string>> {
  const rows = await sql<{ service: string; namespace: string }[]>`
    SELECT service, namespace FROM rt.services`;
  return new Map(rows.map((r) => [r.service, r.namespace]));
}

export interface ServiceRow {
  service: string;
  namespace: string;
  set_by: string;
  at: string;
}

/** Every service with its namespace. */
export async function listServices(sql: Sql): Promise<ServiceRow[]> {
  return sql<ServiceRow[]>`
    SELECT service, namespace, set_by, at::text FROM rt.services ORDER BY namespace, service`;
}

/**
 * Operator only: put a service in a namespace. A service already in another one throws unless
 * `move`. Returns the row.
 */
export async function putService(
  sql: Sql,
  p: { service: string; namespace: string; by: string; move?: boolean },
): Promise<ServiceRow> {
  const [row] = await sql<ServiceRow[]>`
    INSERT INTO rt.services (service, namespace, set_by) VALUES (${p.service}, ${p.namespace}, ${p.by})
    ON CONFLICT (service) DO UPDATE SET namespace = excluded.namespace, set_by = excluded.set_by, at = now()
      WHERE rt.services.namespace = excluded.namespace OR ${p.move === true}
    RETURNING service, namespace, set_by, at::text`;
  if (row) return row;
  const [had] = await sql<{ namespace: string }[]>`
    SELECT namespace FROM rt.services WHERE service = ${p.service}`;
  throw new Error(`${p.service} is in namespace ${had?.namespace}; --move to change it`);
}

/** May this grant call (or read a run of) this service? */
export const mayCall = (g: Grant, ns: ReadonlyMap<string, string>, service: string) => {
  const n = ns.get(service);
  return n !== undefined && g.namespaces.includes(n);
};

/** May this grant register and claim this service? It needs a namespace row too. */
export const mayPull = (g: Grant, ns: ReadonlyMap<string, string>, service: string) => {
  const n = ns.get(service);
  return n !== undefined && (g.pulls.includes(service) || g.pulls.includes(`namespace:${n}`));
};
