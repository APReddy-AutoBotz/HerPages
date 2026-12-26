import Link from "next/link";
import { notFound } from "next/navigation";
import { load, loadIfAllowed } from "@/server/api";
import type { Me, Organization, WorkListing } from "@/server/types";
import { ActionForm } from "@/ui/form";
import { CommandKey, Status, toneOf } from "@/ui/kit";
import { day, deadline, REPORT, STATUS } from "@/ui/words";
import { decideOrganization } from "../actions";

export default async function Editorial() {
  const me = await load<Me>("/v1/me");
  const roles = new Set(me.staff_roles.map((r) => r.role));
  if (!roles.has("editor") && !roles.has("org_verifier")) notFound();
  const [queue, organizations] = await Promise.all([
    roles.has("editor") ? loadIfAllowed<{ items: WorkListing[] }>("/v1/editorial/queue") : null,
    roles.has("org_verifier") ? load<{ items: Organization[] }>("/v1/organizations") : null,
  ]);
  const reported = queue?.items.filter((i) => Object.keys(i.reports ?? {}).length > 0) ?? [];
  const rest = queue?.items.filter((i) => !reported.includes(i)) ?? [];
  const groups = [
    { title: "Reported by readers", items: reported, empty: null },
    { title: "Waiting for a check", items: rest.filter((i) => i.status === "under_review"), empty: "Nothing is waiting." },
    { title: "Published", items: rest.filter((i) => i.status === "published"), empty: "Nothing is published." },
    { title: "Taken down", items: rest.filter((i) => i.status === "suspended"), empty: null },
  ];
  return (
    <div className="reading">
      <h1>Editors&apos; desk</h1>
      {queue ? (
        <>
          <p className="buttons"><Link className="button second" href="/work/editorial/new">Add a listing you found</Link> <Link className="button second" href="/work/editorial/activities">Activities</Link></p>
          {groups.map(({ title, items, empty }) => items.length === 0 && empty === null ? null : (
            <section key={title}>
              <h2>{title}</h2>
              {items.length === 0 ? <p>{empty}</p> : (
                <ul className="listings">
                  {items.map((item) => (
                    <li key={item.id}>
                      <h3><Link href={`/work/listings/${item.id}`}>{item.title}</Link></h3>
                      <p>{item.organizer}. <Status tone={toneOf(item.status)}>{STATUS[item.status]}</Status>. {deadline(item)}</p>
                      {item.next_review_at ? <p className="quiet">Check again by {day(item.next_review_at)}.</p> : null}
                      {Object.entries(item.reports ?? {}).map(([reason, count]) => <p key={reason}><Status tone="danger">{REPORT[reason]} ({count})</Status></p>)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </>
      ) : null}
      {organizations ? (
        <section>
          <h2>Organizations</h2>
          <p>Verify only after you reached the organization through contact details you found yourself, and it confirmed that this account speaks for it.</p>
          <ul className="listings">
            {organizations.items.map((o) => (
              <li key={o.id}>
                <h3>{o.name}</h3>
                <p><Status tone={toneOf(o.verification_state)}>{{ pending: "Waiting to be verified", verified: "Verified", suspended: "Suspended" }[o.verification_state]}</Status></p>
                {o.your_role ? <p>You belong to this organization, so someone else has to decide.</p> : (
                  <ActionForm action={decideOrganization.bind(null, o.id)}>
                    <CommandKey />
                    <p className="buttons">
                      {o.verification_state === "verified" ? null : <button className="button" name="decision" value="verified">Verify {o.name}</button>}
                      {o.verification_state === "suspended" ? null : <button className="button danger" name="decision" value="suspended">Suspend {o.name}</button>}
                    </p>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
