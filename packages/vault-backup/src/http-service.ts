import type { AeadProvider } from "@herpages/vault-native/crypto";
import { bytesToHex } from "@herpages/vault-native/crypto";
import { type PhoneKeys, signRequest } from "./phone.js";
import { type BackupService, ServiceRefusal } from "./service.js";

export interface HttpServiceOptions {
  baseUrl: string;
  fetch: typeof globalThis.fetch;
  accessToken: () => Promise<string>;
  keys: PhoneKeys;
  /** Null until this phone is registered. */
  deviceId: () => string | null;
  aead: AeadProvider;
  now: () => Date;
  wait: (milliseconds: number) => Promise<void>;
  /** Tries in total. Fewer where somebody is looking at the screen. */
  attempts?: number;
}

/** Worth another try. Anything else is an answer. */
const PASSING = new Set([429, 502, 503, 504]);

/**
 * Sends signed requests. A repeat keeps its idempotency key, so a command whose answer was
 * lost happens once, and gets a new signature, because each signature works once.
 */
export function httpService(options: HttpServiceOptions): BackupService {
  const { baseUrl, aead, now, wait, attempts = 4 } = options;

  async function attempt(send: () => Promise<Response>): Promise<Response> {
    for (let i = 1; ; i++) {
      let response: Response | null = null;
      let failure: unknown;
      try {
        response = await send();
      } catch (error) {
        // Her sign-in has ended, for example. Trying again changes nothing.
        if (error instanceof ServiceRefusal) throw error;
        failure = error;
      }
      if (response && !PASSING.has(response.status)) return response;
      if (i === attempts) {
        if (response) return response;
        throw new ServiceRefusal("OFFLINE", failure instanceof Error ? failure.message : "The service could not be reached");
      }
      const asked = Number(response?.headers.get("retry-after"));
      await wait(asked > 0 ? Math.min(asked, 60) * 1000 : 500 * 2 ** i);
    }
  }

  return {
    async call<T>({ method, path, body, signed = true, key }: Parameters<BackupService["call"]>[0]): Promise<T> {
      const url = `${baseUrl}${path}`;
      const idempotencyKey = key ?? bytesToHex(await aead.randomBytes(16));
      const response = await attempt(async () => {
        const accessToken = await options.accessToken();
        const deviceId = options.deviceId();
        return options.fetch(url, {
          method,
          headers: {
            authorization: `Bearer ${accessToken}`,
            ...(method === "POST" ? { "idempotency-key": idempotencyKey } : {}),
            ...(body ? { "content-type": "application/json" } : {}),
            ...(signed ? { DPoP: await signRequest(options.keys, aead, { method, url, accessToken, now: now() }) } : {}),
            ...(signed && deviceId ? { "x-device-id": deviceId } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      });
      if (response.status === 204) return undefined as T;
      const answer = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
      if (!response.ok || answer === null) {
        throw new ServiceRefusal(answer?.code ?? "DEPENDENCY_UNAVAILABLE", answer?.message ?? `The service answered ${response.status}`);
      }
      return answer as T;
    },
    // These links are the permission themselves, so no sign-in goes with them.
    async put(url, bytes) {
      const response = await attempt(() => options.fetch(url, { method: "PUT", body: bytes as Uint8Array<ArrayBuffer> }));
      if (!response.ok) throw new ServiceRefusal("DEPENDENCY_UNAVAILABLE", `Storage answered ${response.status}`);
    },
    async get(url) {
      const response = await attempt(() => options.fetch(url));
      if (!response.ok) throw new ServiceRefusal("DEPENDENCY_UNAVAILABLE", `Storage answered ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}
