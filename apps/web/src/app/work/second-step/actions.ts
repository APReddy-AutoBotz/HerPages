"use server";
import { redirect } from "next/navigation";
import { askProvider, readSession, saveSession, SignInProblem, type Tokens } from "@/server/session";
import { readFactors } from "./factors";

export interface SecondStepState { factor?: string; picture?: string; secret?: string; problem?: string }

export async function secondStep(state: SecondStepState, form: FormData): Promise<SecondStepState> {
  const token = await readSession();
  if (!token) redirect("/work/sign-in");
  try {
    const factors = await readFactors(token);
    if (!factors) redirect("/work/sign-in");
    const ready = factors.find((factor) => factor.status === "verified");
    if (form.get("step") === "start") {
      if (ready) redirect("/work/second-step");
      // Leftovers from a set-up that was not finished.
      for (const factor of factors) await askProvider(`/factors/${factor.id}`, { method: "DELETE", token });
      const made = await askProvider<{ id: string; totp: { qr_code: string; secret: string } }>("/factors", { token, body: { factor_type: "totp", friendly_name: "HerPages workspace" } });
      const { qr_code, secret } = made.totp;
      return { factor: made.id, secret, picture: qr_code.startsWith("data:") ? qr_code : `data:image/svg+xml;utf-8,${encodeURIComponent(qr_code)}` };
    }
    // The id comes from the sign-in service, not from the page.
    const factor = ready ?? factors[0];
    if (!factor) return { problem: "Start the set-up again." };
    const { id } = await askProvider<{ id: string }>(`/factors/${factor.id}/challenge`, { token, body: {} });
    const code = String(form.get("code") ?? "").replaceAll(" ", "");
    await saveSession(await askProvider<Tokens>(`/factors/${factor.id}/verify`, { token, body: { challenge_id: id, code } }));
  } catch (error) {
    if (error instanceof SignInProblem) return { ...state, problem: error.message };
    throw error;
  }
  redirect("/work");
}
