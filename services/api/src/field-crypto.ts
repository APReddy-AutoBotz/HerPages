import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { ApiError } from "./errors.js";

/**
 * Service-side encryption for answers a person sends to a program. This is not the
 * private Pages encryption: the service can read these, because the organization must.
 * It keeps answers out of database backups and database staff tools.
 *
 * Layout: version (1) | key id (1) | nonce (12) | ciphertext | tag (16).
 */
/** The whole seal, said out loud: Node would otherwise also accept a shortened one. */
const TAG = { authTagLength: 16 } as const;

export class FieldCrypto {
  readonly #keys: ReadonlyMap<number, Buffer>;
  readonly #current: number;

  /** `keys` maps a key id (1 to 255) to 32 bytes. The highest id encrypts new values. */
  constructor(keys: ReadonlyMap<number, Buffer>) {
    for (const [id, key] of keys) {
      if (!Number.isInteger(id) || id < 1 || id > 255 || key.length !== 32) {
        throw new Error("Field keys need an id from 1 to 255 and exactly 32 bytes.");
      }
    }
    if (keys.size === 0) throw new Error("At least one field key is needed.");
    this.#keys = keys;
    this.#current = Math.max(...keys.keys());
  }

  /** `context` ties the value to its place, so it cannot be moved to another person's record. */
  seal(value: string, context: readonly string[]): Buffer {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.#keys.get(this.#current)!, nonce, TAG);
    cipher.setAAD(Buffer.from(JSON.stringify(context)));
    const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return Buffer.concat([Buffer.from([1, this.#current]), nonce, body, cipher.getAuthTag()]);
  }

  open(sealed: Buffer, context: readonly string[]): string {
    const key = this.#keys.get(sealed[1] ?? 0);
    if (sealed[0] !== 1 || !key || sealed.length < 30) throw new ApiError("INTEGRITY_FAILURE");
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(2, 14), TAG);
      decipher.setAAD(Buffer.from(JSON.stringify(context)));
      decipher.setAuthTag(sealed.subarray(-16));
      return Buffer.concat([decipher.update(sealed.subarray(14, -16)), decipher.final()]).toString("utf8");
    } catch {
      throw new ApiError("INTEGRITY_FAILURE");
    }
  }
}
