"use server";
import { redirect } from "next/navigation";
import { callApi, Refusal, visitorAddress } from "@/server/api";
import { Brake } from "@/server/brake";
import { askProvider, saveSession, SignInProblem, type Tokens } from "@/server/session";

export interface SignInState { step: "email" | "code"; email?: string; problem?: string }

// An office behind one address can still sign in together.
const emails = new Brake(10, 10 * 60_000), codes = new Brake(30, 10 * 60_000);

export async function signIn(_: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const step = form.get("step");
  if (step === "restart") return { step: "email", email };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { step: "email", email, problem: "Enter an email address, like name@example.com." };
  // Without a host in front there is no address, as on a developer's computer. Then all count as one.
  if (!(step === "code" ? codes : emails).passes((await visitorAddress()) ?? "nobody")) {
    return { step: step === "code" ? "code" : "email", email, problem: "Too many tries. Wait ten minutes, then ask for a new code." };
  }
  try {
    if (step !== "code") {
      await askProvider("/otp", { body: { email, create_user: true }, refused: "A code could not be sent to that address. Check the address and try again." });
      return { step: "code", email };
    }
    const code = String(form.get("code") ?? "").replaceAll(" ", "");
    const tokens = await askProvider<Tokens>("/verify", { body: { type: "email", email, token: code } });
    // Opens the account the first time and does nothing after that.
    await callApi("/v1/me", { method: "POST", token: tokens.access_token });
    await saveSession(tokens);
  } catch (error) {
    if (error instanceof SignInProblem) return { step: step === "code" ? "code" : "email", email, problem: error.message };
    if (error instanceof Refusal) return { step: "email", email, problem: error.code === "FEATURE_DISABLED" ? "Accounts are not open yet." : error.message };
    throw error;
  }
  redirect("/work");
}
