import Link from "next/link";
import { load } from "@/server/api";
import type { Me, Organization } from "@/server/types";
import { Status, toneOf } from "@/ui/kit";

const ROLE = { owner: "You are an owner", author: "You write listings", reviewer: "You read applications" };
const CHECK = { pending: "Waiting to be verified", verified: "Verified", suspended: "Suspended" };

export default async function Workspace() {
  const [me, organizations] = await Promise.all([load<Me>("/v1/me"), load<{ items: Organization[] }>("/v1/organizations")]);
  const mine = organizations.items.filter((o) => o.your_role);
  const roles = new Set(me.staff_roles.map((r) => r.role));
  return (
    <div className="reading">
      <h1>Workspace</h1>
      {roles.has("editor") || roles.has("org_verifier") ? (
        <section>
          <h2>Editing</h2>
          <p>{roles.has("editor") ? "Check listings before people see them." : "Verify organizations."}</p>
          <p><Link className="button" href="/work/editorial">Open the editors&apos; desk</Link></p>
        </section>
      ) : null}
      {roles.has("moderator") ? (
        <section>
          <h2>Moderating</h2>
          <p>Look at reports from circles and mentoring.</p>
          <p><Link className="button" href="/work/moderation">Open the moderators&apos; desk</Link></p>
        </section>
      ) : null}
      {roles.has("operations") ? (
        <section>
          <h2>Operations</h2>
          <p>See how the service is doing and stop a feature that causes harm.</p>
          <p><Link className="button" href="/work/operations">Open operations</Link></p>
        </section>
      ) : null}
      <section>
        <h2>Your organizations</h2>
        {mine.length === 0 ? <p>You are not part of an organization here yet.</p> : (
          <ul className="listings">
            {mine.map((o) => (
              <li key={o.id}>
                <h3><Link href={`/work/organizations/${o.id}`}>{o.name}</Link></h3>
                <p>{ROLE[o.your_role!]}. <Status tone={toneOf(o.verification_state)}>{CHECK[o.verification_state]}</Status></p>
              </li>
            ))}
          </ul>
        )}
        <p><Link className="button second" href="/work/organizations/new">Register an organization</Link></p>
      </section>
      <section>
        <h2>Your account code</h2>
        <p>An organization&apos;s owner needs this to add you. It is not a password and opens nothing by itself.</p>
        <p className="code">{me.id}</p>
      </section>
    </div>
  );
}
