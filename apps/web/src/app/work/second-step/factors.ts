import { askProvider, SignInProblem } from "@/server/session";

export interface Factor { id: string; status: "verified" | "unverified"; factor_type: string }

/** Null when the sign-in is no longer accepted. */
export async function readFactors(token: string): Promise<Factor[] | null> {
  try {
    const user = await askProvider<{ factors?: Factor[] }>("/user", { method: "GET", token });
    return (user.factors ?? []).filter((factor) => factor.factor_type === "totp");
  } catch (error) {
    if (error instanceof SignInProblem) return null;
    throw error;
  }
}
