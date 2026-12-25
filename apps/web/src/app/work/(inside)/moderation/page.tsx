import Link from "next/link";
import { notFound } from "next/navigation";
import { load, loadIfAllowed } from "@/server/api";
import type { CaseLine, Circle, Me } from "@/server/types";
import { Status, toneOf } from "@/ui/kit";
import { CIRCLE, CONCERN, moment } from "@/ui/words";

export default async function Moderation() {
  const me = await load<Me>("/v1/me");
  if (!me.staff_roles.some((r) => r.role === "moderator")) notFound();
  const [cases, circles] = await Promise.all([
    load<{ staffed: boolean; items: CaseLine[] }>("/v1/moderation/cases"),
    loadIfAllowed<{ items: Circle[] }>("/v1/circles"),
  ]);
  const appeal = (c: CaseLine) => c.state === "appealed" || c.state === "appeal_investigating";
  const groups = [
    { title: "With you", items: cases.items.filter((c) => c.yours), empty: null },
    { title: "Waiting", items: cases.items.filter((c) => !c.yours && !appeal(c)), empty: "Nothing is waiting." },
    { title: "Asked for a second look", items: cases.items.filter((c) => !c.yours && appeal(c)), empty: null },
  ];
  return (
    <div className="reading">
      <h1>Moderators&apos; desk</h1>
      {cases.staffed ? null : (
        <p className="notice warning">Writing in every circle is stopped, because fewer than two moderators are on duty. People can still read, leave, block and report.</p>
      )}
      {groups.map(({ title, items, empty }) => items.length === 0 && empty === null ? null : (
        <section key={title}>
          <h2>{title}</h2>
          {items.length === 0 ? <p>{empty}</p> : (
            <ul className="listings">
              {items.map((c) => (
                <li key={c.id}>
                  <h3><Link href={`/work/moderation/${c.id}`}>{CONCERN[c.category] ?? c.category}</Link></h3>
                  <p>
                    {c.urgent ? <><Status tone="danger">Urgent</Status>. </> : null}
                    {c.escalated ? <><Status tone="warning">With the safeguarding lead</Status>. </> : null}
                    {c.reports === 1 ? "1 report" : `${c.reports} reports`} since {moment(c.opened_at)}.
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <section>
        <h2>Circles</h2>
        {circles === null ? <p>Circles are switched off.</p> : (
          <>
            <ul className="listings">
              {circles.items.filter((c) => c.kind === "circle").map((c) => (
                <li key={c.id}>
                  <h3><Link href={`/work/moderation/circles/${c.id}`}>{c.name}</Link></h3>
                  <p><Status tone={toneOf(c.state)}>{CIRCLE[c.state]}</Status></p>
                </li>
              ))}
            </ul>
            <p><Link className="button second" href="/work/moderation/circles/new">Start a circle</Link></p>
          </>
        )}
      </section>
    </div>
  );
}
