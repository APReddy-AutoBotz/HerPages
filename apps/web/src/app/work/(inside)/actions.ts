"use server";
import { instantOf } from "@herpages/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, send } from "@/server/api";
import { askProvider, forgetSession, readSession } from "@/server/session";
import type { WorkListing } from "@/server/types";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const number = (form: FormData, name: string) => (text(form, name) === "" ? null : Number(text(form, name)));
const at = (id: string) => encodeURIComponent(id);

export async function signOut() {
  const token = await readSession();
  // The sign-in is forgotten here even if the sign-in service cannot be reached.
  if (token) await askProvider("/logout?scope=local", { token }).catch(() => undefined);
  await forgetSession();
  redirect("/work/sign-in");
}

export async function registerOrganization(_: FormState, form: FormData): Promise<FormState> {
  const result = await send<{ id: string }>("/v1/organizations", form, { name: text(form, "name") });
  if ("refused" in result) return result.refused;
  redirect(`/work/organizations/${result.answer.id}`);
}

export async function setMember(org: string, _: FormState, form: FormData): Promise<FormState> {
  const member = text(form, "member");
  if (!/^[0-9a-f-]{36}$/i.test(member)) return { problem: "That is not an account code. Ask your colleague to copy theirs from their workspace." };
  const result = await send(`/v1/organizations/${at(org)}/members/${at(member)}`, form, { role: text(form, "role") }, "PUT");
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/organizations/${org}`);
  return { done: "Added." };
}

export async function removeMember(org: string, member: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/organizations/${at(org)}/members/${at(member)}/revoke`, form);
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/organizations/${org}`);
  return { done: "Removed. Their access has ended." };
}

export async function decideOrganization(org: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/organizations/${at(org)}/decide`, form, { decision: text(form, "decision") });
  if ("refused" in result) return result.refused;
  revalidatePath("/work/editorial");
  return { done: "Saved." };
}

// ---------------------------------------------------------------- listings
function readListing(form: FormData): { listing: object } | { refused: FormState } {
  const timezone = text(form, "timezone");
  let deadline: string | null = null;
  if (form.get("has_deadline") === "yes") {
    const instant = instantOf(text(form, "deadline"), timezone);
    if (!instant) return { refused: { problem: "The deadline is not a real date and time.", fields: ["deadline"] } };
    deadline = instant.toISOString();
  }
  const countries = text(form, "countries").toUpperCase().split(/[\s,]+/).filter(Boolean);
  return {
    listing: {
      title: text(form, "title"), organizer: text(form, "organizer"), source_url: text(form, "source_url"),
      application_url: text(form, "application_url"), category: text(form, "category"), countries, mode: text(form, "mode"),
      eligibility: { min_age: number(form, "min_age"), max_age: number(form, "max_age"), description: text(form, "eligibility") },
      cost_status: text(form, "cost_status"), deadline, timezone, is_demo: form.get("is_demo") === "yes",
    },
  };
}

export async function createListing(org: string | null, _: FormState, form: FormData): Promise<FormState> {
  const read = readListing(form);
  if ("refused" in read) return read.refused;
  const result = await send<{ id: string }>(org ? `/v1/organizations/${at(org)}/opportunities` : "/v1/editorial/opportunities", form, read.listing);
  if ("refused" in result) return result.refused;
  redirect(`/work/listings/${result.answer.id}`);
}

export async function changeListing(id: string, revision: number, _: FormState, form: FormData): Promise<FormState> {
  const read = readListing(form);
  if ("refused" in read) return read.refused;
  const result = await send<WorkListing>(`/v1/opportunities/${at(id)}`, form, { expected_revision: revision, listing: read.listing }, "PUT");
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/listings/${id}`);
  return { done: result.answer.status === "under_review" ? "Saved. It is out of the public list until an editor has looked again." : "Saved." };
}

export async function submitListing(id: string, revision: number, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/opportunities/${at(id)}/submit`, form, { expected_revision: revision });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/listings/${id}`);
  return { done: "Sent. An editor will compare it with your website." };
}

const CHECKS = ["source", "organizer", "destination", "facts"];

export async function decideListing(id: string, revision: number, _: FormState, form: FormData): Promise<FormState> {
  const decision = text(form, "decision");
  const approving = decision === "published" || decision === "recheck";
  if (approving && CHECKS.some((check) => form.get(`check_${check}`) !== "yes")) {
    return { problem: "Tick every check first. If one of them fails, send the listing back." };
  }
  const reason = text(form, "reason");
  const common = { expected_revision: revision, reason };
  const result = decision === "published" ? await send(`/v1/opportunities/${at(id)}/publish`, form, common)
    : decision === "recheck" ? await send(`/v1/opportunities/${at(id)}/recheck`, form, common)
    : await send(`/v1/opportunities/${at(id)}/decide`, form, { ...common, decision });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/listings/${id}`);
  revalidatePath("/opportunities");
  return { done: "Your decision is saved." };
}

// ---------------------------------------------------------------- programs
export async function createProgram(org: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send<{ id: string }>(`/v1/organizations/${at(org)}/programs`, form, {
    title: text(form, "title"), min_age: number(form, "min_age"), max_age: number(form, "max_age"),
    allowed_fields: form.getAll("allowed_fields").map(String), retention_days: Number(text(form, "retention_days")),
  });
  if ("refused" in result) return result.refused;
  redirect(`/work/programs/${result.answer.id}`);
}

export async function setProgramState(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/programs/${at(id)}/state`, form, { state: text(form, "state") });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/programs/${id}`);
  return { done: "Saved." };
}

export async function decideApplication(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/applications/${at(id)}/decide`, form, { decision: text(form, "decision") });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/applications/${id}`);
  return { done: "Saved." };
}
