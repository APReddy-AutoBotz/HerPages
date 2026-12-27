import { createHmac, randomBytes } from "node:crypto";

/**
 * The sign-in provider sees everybody who signs in here as one address and stops them all together.
 * So one visitor may only ask so often before it gets that far. Counted in this server's memory,
 * under a name that changes with every restart: no address is kept.
 */
export class Brake {
  readonly #pepper = randomBytes(32);
  readonly #seen = new Map<string, number[]>();
  constructor(private readonly allowed: number, private readonly forMs: number, private readonly most = 10_000) {}

  /** True when this visitor may go on. */
  passes(visitor: string, now = Date.now()): boolean {
    const name = createHmac("sha256", this.#pepper).update(visitor).digest("base64url");
    const recent = (this.#seen.get(name) ?? []).filter((at) => at > now - this.forMs);
    // Taken out and put back, so that the first ones in the list are the ones not seen for longest.
    this.#seen.delete(name);
    const passes = recent.length < this.allowed;
    if (passes) recent.push(now);
    this.#seen.set(name, recent);
    if (this.#seen.size > this.most) this.#seen.delete(this.#seen.keys().next().value!);
    return passes;
  }
}
