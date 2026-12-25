import { calculateJwkThumbprint, EmbeddedJWK, importJWK, jwtVerify, type JWK } from "jose";
import { createHash } from "node:crypto";
import { z } from "zod";
import { ApiError } from "./errors.js";

/**
 * Proof that the request comes from one particular phone, in the format of RFC 9449
 * (DPoP) with Ed25519: a short signed statement naming the method, the address, the
 * time and the sign-in token it accompanies. A stolen token is useless without it.
 */
const MAX_AGE_SECONDS = 120;

const ProofClaims = z.object({
  jti: z.string().min(16).max(200),
  htm: z.string(),
  htu: z.string(),
  iat: z.number(),
  ath: z.string(),
});

export interface ProofContext {
  method: string;
  /** Path only. The host differs behind a proxy and is already covered by TLS. */
  path: string;
  accessToken: string;
}

const sameContext = (claims: z.infer<typeof ProofClaims>, context: ProofContext) =>
  claims.htm === context.method &&
  pathOf(claims.htu) === context.path &&
  claims.ath === createHash("sha256").update(context.accessToken).digest("base64url");

function pathOf(url: string): string | null {
  try {
    return new URL(url).pathname;
  } catch {
    return null;
  }
}

/** Checks the proof against a key the service already knows. Returns its one-time id. */
export async function verifyDeviceProof(proof: string, signingKey: string, context: ProofContext): Promise<string> {
  try {
    const key = await importJWK({ kty: "OKP", crv: "Ed25519", x: signingKey }, "EdDSA");
    const { payload } = await jwtVerify(proof, key, {
      typ: "dpop+jwt", algorithms: ["EdDSA"], maxTokenAge: MAX_AGE_SECONDS, clockTolerance: 30 });
    const claims = ProofClaims.parse(payload);
    if (!sameContext(claims, context)) throw new Error("Proof made for something else");
    return claims.jti;
  } catch {
    throw new ApiError("FORBIDDEN");
  }
}

/** A new phone has no key on file yet, so its proof carries the key it is registering. */
export async function verifyNewDeviceProof(proof: string, signingKey: string, context: ProofContext): Promise<string> {
  let embedded: JWK | undefined;
  try {
    const { protectedHeader } = await jwtVerify(proof, EmbeddedJWK, {
      typ: "dpop+jwt", algorithms: ["EdDSA"], maxTokenAge: MAX_AGE_SECONDS, clockTolerance: 30 });
    embedded = protectedHeader.jwk;
    const claimed = await calculateJwkThumbprint({ kty: "OKP", crv: "Ed25519", x: signingKey });
    if (!embedded || (await calculateJwkThumbprint(embedded)) !== claimed) throw new Error("Another key");
  } catch {
    throw new ApiError("FORBIDDEN");
  }
  return verifyDeviceProof(proof, signingKey, context);
}

/** Signature by the key derived from the recovery words, naming the phone and vault it is for. */
export async function verifyRecoveryProof(
  proof: string, recoveryKey: string, expected: { vaultId: string; deviceId: string },
): Promise<string> {
  try {
    const key = await importJWK({ kty: "OKP", crv: "Ed25519", x: recoveryKey }, "EdDSA");
    const { payload } = await jwtVerify(proof, key, {
      typ: "hp-recovery+jwt", algorithms: ["EdDSA"], maxTokenAge: MAX_AGE_SECONDS, clockTolerance: 30,
      audience: expected.vaultId, subject: expected.deviceId });
    return z.string().min(16).max(200).parse(payload.jti);
  } catch {
    throw new ApiError("FORBIDDEN");
  }
}
