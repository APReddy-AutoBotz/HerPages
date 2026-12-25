import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";

/** Private storage for ciphertext. Keys are random ids; nothing in a name says whose it is. */
export interface ObjectStore {
  uploadUrl(key: string, byteLength: number): Promise<string>;
  downloadUrl(key: string): Promise<string>;
  /** Reads and hashes what is really there, stopping early if it is larger than expected. */
  inspect(key: string, maxBytes: number): Promise<{ sha256: string; byteLength: number } | null>;
  remove(key: string): Promise<void>;
}

export const GRANT_SECONDS = 600;

export async function hashStream(body: ReadableStream<Uint8Array>, maxBytes: number) {
  const hash = createHash("sha256");
  let byteLength = 0;
  for await (const chunk of body) {
    byteLength += chunk.byteLength;
    if (byteLength > maxBytes) {
      return { sha256: "", byteLength };
    }
    hash.update(chunk);
  }
  return { sha256: hash.digest("hex"), byteLength };
}

/**
 * Works with any S3-compatible private bucket, including Supabase Storage. The access key
 * it needs opens storage only, so the API still has no key to the rest of the project.
 */
export function s3Store(options: {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}): ObjectStore {
  const aws = new AwsClient({ ...options, service: "s3", retries: 2 });
  const url = (key: string) => new URL(`${options.endpoint.replace(/\/$/, "")}/${options.bucket}/${key}`);

  async function presign(method: "PUT" | "GET", key: string, headers: Record<string, string> = {}) {
    const target = url(key);
    target.searchParams.set("X-Amz-Expires", String(GRANT_SECONDS));
    const signed = await aws.sign(target.toString(), { method, headers, aws: { signQuery: true, allHeaders: true } });
    return signed.url;
  }

  return {
    // The signed length stops a grant for a small object being used to store a large one.
    uploadUrl: (key, byteLength) => presign("PUT", key, { "content-length": String(byteLength) }),
    downloadUrl: (key) => presign("GET", key),
    async inspect(key, maxBytes) {
      const response = await aws.fetch(url(key).toString(), { signal: AbortSignal.timeout(20_000) });
      if (response.status === 404) return null;
      if (!response.ok || !response.body) throw new Error(`Storage answered ${response.status}`);
      return hashStream(response.body as ReadableStream<Uint8Array>, maxBytes);
    },
    async remove(key) {
      const response = await aws.fetch(url(key).toString(), { method: "DELETE", signal: AbortSignal.timeout(20_000) });
      if (!response.ok && response.status !== 404) throw new Error(`Storage answered ${response.status}`);
    },
  };
}
