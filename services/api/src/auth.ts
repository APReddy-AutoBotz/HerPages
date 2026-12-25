import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { ApiError } from "./errors.js";

/** What a verified sign-in token proves. Nothing in it says what a person may do. */
export interface VerifiedSignIn {
  authUserId: string;
  /** When the person last proved who they are. A silently refreshed token keeps the old time. */
  signedInAt: Date;
  /** Signed in with a second step, such as an authenticator app. */
  twoSteps: boolean;
}

export type TokenVerifier = (token: string) => Promise<VerifiedSignIn>;

const NOT_A_SIGN_IN = new Set(["token_refresh", "anonymous"]);

const Claims = z.object({
  sub: z.uuid(),
  role: z.literal("authenticated"),
  is_anonymous: z.literal(false).optional(),
  aal: z.string().optional(),
  amr: z.array(z.object({ method: z.string(), timestamp: z.number().int().positive() })).optional(),
});

/**
 * Checks signature, issuer, audience and expiry against the sign-in provider's public
 * keys. `user_metadata` and `app_metadata` are never read: a person can edit the first.
 */
export function createTokenVerifier(options: {
  issuer: string;
  audience: string;
  keys: JWTVerifyGetKey;
}): TokenVerifier {
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, options.keys, {
        issuer: options.issuer,
        audience: options.audience,
        algorithms: ["ES256", "RS256", "EdDSA"],
        requiredClaims: ["sub", "iat", "exp"],
        clockTolerance: 5,
      });
      const claims = Claims.parse(payload);
      const signIns = (claims.amr ?? [])
        .filter((entry) => !NOT_A_SIGN_IN.has(entry.method))
        .map((entry) => entry.timestamp);
      // Without a sign-in time the token still works, but counts as very old.
      return { authUserId: claims.sub, signedInAt: new Date(Math.max(0, ...signIns) * 1000), twoSteps: claims.aal === "aal2" };
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "ERR_JWKS_TIMEOUT" || error instanceof TypeError) {
        throw new ApiError("DEPENDENCY_UNAVAILABLE");
      }
      throw new ApiError("UNAUTHENTICATED");
    }
  };
}

export function supabaseVerifier(projectUrl: string): TokenVerifier {
  const issuer = `${projectUrl.replace(/\/$/, "")}/auth/v1`;
  return createTokenVerifier({
    issuer,
    audience: "authenticated",
    keys: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)),
  });
}
