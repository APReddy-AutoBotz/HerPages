import { DEMO_ACTIVITIES } from "@herpages/catalog";
import Link from "next/link";
import { load } from "@/server/api";
import type { WorkActivity } from "@/server/types";
import { Back, Status, toneOf } from "@/ui/kit";
import { activityAges, ACTIVITY_STATUS, day } from "@/ui/words";

export default async function Activities() {
  const { items } = await load<{ items: WorkActivity[] }>("/v1/editorial/activities");
  const titles = new Set(items.map((a) => a.title));
  const unused = DEMO_ACTIVITIES.filter((a) => !titles.has(a.title));
  const groups = [
    { title: "Waiting for a check", status: "under_review", empty: "Nothing is waiting." },
    { title: "On people's phones", status: "published", empty: "Nothing is published. Until then the app shows the activities it came with, marked as unreviewed." },
    { title: "Drafts", status: "draft", empty: null },
    { title: "Taken down", status: "suspended", empty: null },
  ];
  return (
    <div className="reading">
      <Back href="/work/editorial">Editors&apos; desk</Back>
      <h1>Activities</h1>
      <p className="lead">Small things to do, shown in the app to everybody they fit. Somebody other than the writer has to approve each one.</p>
      <p><Link className="button second" href="/work/editorial/activities/new">Write an activity</Link></p>
      {groups.map(({ title, status, empty }) => {
        const these = items.filter((a) => a.status === status);
        return these.length === 0 && empty === null ? null : (
          <section key={status}>
            <h2>{title}</h2>
            {these.length === 0 ? <p>{empty}</p> : (
              <ul className="listings">
                {these.map((a) => (
                  <li key={a.id}>
                    <h3><Link href={`/work/editorial/activities/${a.id}`}>{a.title}</Link></h3>
                    <p><Status tone={toneOf(a.status)}>{ACTIVITY_STATUS[a.status]}</Status>. {activityAges(a)}. {a.minutes} minutes.</p>
                    {a.next_review_at ? <p className="quiet">Check again by {day(a.next_review_at)}.</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {unused.length > 0 ? (
        <section>
          <h2>Start from one the app came with</h2>
          <p>These were written for the demo and nobody has reviewed them.</p>
          <ul>{unused.map((a) => <li key={a.id}><Link href={`/work/editorial/activities/new?from=${a.id}`}>{a.title}</Link></li>)}</ul>
        </section>
      ) : null}
    </div>
  );
}
