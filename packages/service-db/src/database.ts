import pg from "pg";

export type ServiceErrorCode =
  | "FORBIDDEN"
  | "ASSURANCE_REQUIRED"
  | "CONSENT_REQUIRED"
  | "CONFLICT"
  | "VALIDATION_ERROR"
  | "INTEGRITY_FAILURE"
  | "RATE_LIMITED"
  | "DEPENDENCY_UNAVAILABLE";

/** A refusal the database decided on. Carries a code and nothing from the data. */
export class ServiceError extends Error {
  readonly code: ServiceErrorCode;
  constructor(code: ServiceErrorCode) {
    super(code);
    this.name = "ServiceError";
    this.code = code;
  }
}

const REFUSALS: Readonly<Record<string, ServiceErrorCode>> = {
  HP403: "FORBIDDEN",
  HP428: "ASSURANCE_REQUIRED",
  HP451: "CONSENT_REQUIRED",
  HP409: "CONFLICT",
  HP422: "VALIDATION_ERROR",
  HP460: "INTEGRITY_FAILURE",
  HP429: "RATE_LIMITED",
  HP503: "DEPENDENCY_UNAVAILABLE",
  // insufficient_privilege: a grant or policy said no.
  "42501": "FORBIDDEN",
  // Two commands collided and one was rolled back.
  "40001": "CONFLICT",
  "40P01": "CONFLICT",
  "23505": "CONFLICT",
};

function translate(error: unknown): unknown {
  if (error instanceof ServiceError) return error;
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code !== "string") return error;
  const refusal = REFUSALS[code];
  if (refusal) return new ServiceError(refusal);
  // 08: connection lost, 53: out of resources, 57: server going away or a timeout.
  if (/^(08|53|57)/.test(code) || code === "ECONNREFUSED" || code === "ECONNRESET") {
    return new ServiceError("DEPENDENCY_UNAVAILABLE");
  }
  // 22: a value the database cannot hold, such as a letter cut in half or a number that is too long.
  // Trying again with the same value would never work, so it is not "unavailable". 22012 divides by zero: our mistake.
  if (code.startsWith("22") && code !== "22012") return new ServiceError("VALIDATION_ERROR");
  return error;
}

export interface Query {
  /** All rows. Values are always sent separately from the statement. */
  rows<T extends object>(sql: string, values?: readonly unknown[]): Promise<T[]>;
  /** Exactly one row, otherwise a FORBIDDEN refusal: absent and not yours look the same. */
  one<T extends object>(sql: string, values?: readonly unknown[]): Promise<T>;
}

type Role = "hp_public" | "hp_user" | "hp_worker" | "hp_assurance" | "hp_operator" | "hp_billing";

/**
 * How to reach a database. Across a network the server has to prove who it is with a certificate
 * we know; without one, passwords and records could be read on the way, so it is refused.
 */
export function connection(url: string, ca?: string): pg.ClientConfig {
  if (ca) return { connectionString: url, ssl: { ca, rejectUnauthorized: true } };
  const { hostname } = new URL(url);
  if (["127.0.0.1", "localhost", "[::1]"].includes(hostname)) return { connectionString: url };
  throw new Error("DATABASE_CA is needed for a database on another computer. See supabase/README.md.");
}

/**
 * Every piece of work runs in one transaction, as one narrow database role. The login
 * itself can do nothing: it owns no tables and has to choose a role each time.
 */
export class ServiceDatabase {
  readonly #pool: pg.Pool;

  constructor(options: { connectionString: string; maxConnections?: number; ca?: string }) {
    this.#pool = new pg.Pool({
      ...connection(options.connectionString, options.ca),
      max: options.maxConnections ?? 10,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
    });
    // An idle connection dropping is normal; the next query opens a new one.
    this.#pool.on("error", () => undefined);
  }

  asPublic<T>(work: (q: Query) => Promise<T>): Promise<T> {
    return this.#run("hp_public", null, work);
  }

  /**
   * `principalId` must come from a verified token and `deviceId` from a verified device
   * signature, never from a request body.
   */
  asUser<T>(principalId: string, work: (q: Query) => Promise<T>, deviceId?: string): Promise<T> {
    return this.#run("hp_user", principalId, work, deviceId);
  }

  asWorker<T>(work: (q: Query) => Promise<T>): Promise<T> {
    return this.#run("hp_worker", null, work);
  }

  asAssuranceAdapter<T>(work: (q: Query) => Promise<T>): Promise<T> {
    return this.#run("hp_assurance", null, work);
  }

  asOperator<T>(work: (q: Query) => Promise<T>): Promise<T> {
    return this.#run("hp_operator", null, work);
  }

  /** For an approved store or payment adapter. The API's login cannot use it. */
  asBilling<T>(work: (q: Query) => Promise<T>): Promise<T> {
    return this.#run("hp_billing", null, work);
  }

  /** Closing twice is the same as closing once. */
  async close(): Promise<void> {
    if (!this.#pool.ending) await this.#pool.end();
  }

  async #run<T>(role: Role, principalId: string | null, work: (q: Query) => Promise<T>, deviceId?: string): Promise<T> {
    let client: pg.PoolClient;
    try {
      client = await this.#pool.connect();
    } catch {
      throw new ServiceError("DEPENDENCY_UNAVAILABLE");
    }
    let broken = false;
    try {
      await client.query("begin");
      await client.query(`set local role ${role}`);
      await client.query(
        `select set_config('hp.principal_id', $1, true), set_config('hp.device_id', $2, true),
           set_config('statement_timeout', '10000', true)`,
        [principalId ?? "", deviceId ?? ""],
      );
      const rows = async <R extends object>(sql: string, values: readonly unknown[] = []) =>
        (await client.query<R>(sql, [...values])).rows;
      const result = await work({
        rows,
        async one<R extends object>(sql: string, values: readonly unknown[] = []) {
          const [first, ...more] = await rows<R>(sql, values);
          if (first === undefined || more.length > 0) throw new ServiceError("FORBIDDEN");
          return first;
        },
      });
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => {
        broken = true;
      });
      throw translate(error);
    } finally {
      client.release(broken);
    }
  }
}
