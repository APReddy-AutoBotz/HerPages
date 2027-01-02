import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { ServiceDatabase } from "@herpages/service-db";
import { allowOwner, asRole, openAsOwner } from "./database.js";
import { FOLDER, ownerSettings, PleaseFix, readValues, type OwnerSettings } from "./settings.js";
import { supabase } from "./supabase.js";

export const ROLES = ["editor", "org_verifier", "moderator", "privacy", "operations"] as const;
export const HOW = `pnpm project:person <email> --adult [--role ${ROLES.join("|")}]`;

/** Makes a sign-in for a colleague or a made-up person, and gives them a staff role if asked. */
export async function person(args: string[], say: (line: string) => void, folder = FOLDER, owner: OwnerSettings = ownerSettings(folder)) {
  const { values, positionals: [email] } = parseArgs({
    args, allowPositionals: true, options: { adult: { type: "boolean" }, role: { type: "string", multiple: true } },
  });
  if (!email?.includes("@")) throw new PleaseFix(`Which address? ${HOW}`);
  const wanted = values.role ?? [];
  const wrong = wanted.filter((role) => !ROLES.includes(role as never));
  if (wrong.length > 0) throw new PleaseFix(`There is no role ${wrong.join(", ")}. ${HOW}`);
  if (wanted.length > 0 && !values.adult) throw new PleaseFix(`Staff are adults. Add --adult if you know that this person is one. ${HOW}`);
  const api = readValues("api.env", folder);
  if (!api.DATABASE_URL) throw new PleaseFix("Run \"pnpm project:setup\" first.");

  const { id: authId, code } = await supabase(owner).signIn(email);
  const db = new ServiceDatabase({ connectionString: api.DATABASE_URL, maxConnections: 1, ...(owner.ca ? { ca: owner.ca } : {}) });
  const client = await openAsOwner(owner);
  try {
    const { id } = await db.asPublic((q) => q.one<{ id: string }>("select hp.open_account($1) as id", [authId]));
    if (values.adult) {
      const { rows: [subject] } = await client.query("select id, assurance_status from hp.policy_subjects where principal_id = $1", [id]);
      if (subject.assurance_status !== "adult") {
        await allowOwner(client, "hp_assurance");
        await asRole(client, "hp_assurance", "select hp.record_age_assurance($1, 'adult', $2)", [subject.id, `owner-said-so-${randomUUID()}`]);
      }
    }
    const { rows: has } = await client.query("select role from hp.staff_roles where principal_id = $1 and revoked_at is null and expires_at > now()", [id]);
    const missing = wanted.filter((role) => !has.some((row) => row.role === role));
    for (const role of missing) await asRole(client, "hp_operator", "select hp.grant_staff_role($1, $2, 90)", [id, role]);
    say(`${email} can sign in${values.adult ? " and counts as an adult" : ""}${wanted.length > 0 ? `, with the role ${wanted.join(" and ")} for 90 days` : ""}.`);
    if (missing.length > 0) say("Staff pages also ask for an authenticator app at the first visit.");
    say(`A code to sign in with now, once, without waiting for an email: ${code}`);
    return { id, authId, code };
  } finally {
    await client.end();
    await db.close();
  }
}
