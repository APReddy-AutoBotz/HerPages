"use server";
import { callApi, type FormState, Refusal } from "@/server/api";

export async function reportListing(id: string, _: FormState, form: FormData): Promise<FormState> {
  try {
    await callApi(`/v1/catalog/opportunities/${encodeURIComponent(id)}/reports`, { method: "POST", body: { reason: String(form.get("reason")) } });
    return { done: "Thank you. An editor will look at this listing." };
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return { problem: error.code === "FORBIDDEN" ? "This listing is no longer shown." : error.message };
  }
}
