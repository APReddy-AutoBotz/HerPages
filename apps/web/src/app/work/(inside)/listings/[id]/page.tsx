import { notFound } from "next/navigation";
import { load } from "@/server/api";
import type { History, Listing, Me, Organization, WorkListing } from "@/server/types";
import { ActionForm } from "@/ui/form";
import { Back, CommandKey, DemoMark, ListingFacts, Status, toneOf } from "@/ui/kit";
import { ages, CATEGORY, COST, countries, deadline, DECISION, MODE, moment, REPORT, STATUS } from "@/ui/words";
import { changeListing, decideListing, submitListing } from "../../actions";
import { ListingFields } from "../../listing-fields";

type Item = WorkListing & { from: "editor" | "organization" };

async function find(id: string): Promise<{ item: Item; writes: boolean; edits: boolean }> {
  const [me, organizations] = await Promise.all([load<Me>("/v1/me"), load<{ items: Organization[] }>("/v1/organizations")]);
  const edits = me.staff_roles.some((r) => r.role === "editor");
  const item = await load<WorkListing>(`/v1/opportunities/${encodeURIComponent(id)}`);
  const role = organizations.items.find((o) => o.id === item.org_id)?.your_role;
  return { item: { ...item, from: item.org_id ? "organization" : "editor" }, edits,
    writes: item.org_id ? role === "owner" || role === "author" : edits };
}

const FACTS: [string, (l: Listing) => string][] = [
  ["Title", (l) => l.title], ["Who runs it", (l) => l.organizer], ["Official page", (l) => l.source_url], ["Application page", (l) => l.application_url],
  ["Kind", (l) => CATEGORY[l.category] ?? ""], ["Where", (l) => `${MODE[l.mode]}, ${countries(l.countries)}`], ["Cost", (l) => COST[l.cost_status] ?? ""],
  ["Ages", (l) => ages(l.eligibility)], ["Who can apply", (l) => l.eligibility.description], ["Deadline", deadline],
];

/** What is different from the last version an editor approved. */
function Changes({ before, now }: { before: Listing; now: Listing }) {
  const changed = FACTS.filter(([, read]) => read(before) !== read(now));
  if (changed.length === 0) return <p>Nothing differs from the version that was approved before.</p>;
  return (
    <div className="scroll">
      <table className="compare">
        <thead><tr><th scope="col">What</th><th scope="col">Approved before</th><th scope="col">Now</th></tr></thead>
        <tbody>{changed.map(([name, read]) => <tr key={name}><th scope="row">{name}</th><td>{read(before)}</td><td className="changed">{read(now)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { item, writes, edits } = await find(id);
  const history = await load<History>(`/v1/opportunities/${id}/history`);
  const approved = history.decisions.findLast((d) => d.decision === "published" && d.revision < item.revision);
  const before = approved && history.revisions.find((r) => r.revision === approved.revision)?.content;
  const reports = Object.entries(item.reports ?? {});
  const canDecide = edits && ["under_review", "published", "suspended"].includes(item.status);
  return (
    <div className="reading">
      <Back href={item.org_id && !edits ? `/work/organizations/${item.org_id}` : "/work/editorial"}>{item.org_id && !edits ? "Back to the organization" : "Editors’ desk"}</Back>
      {item.is_demo ? <DemoMark /> : null}
      <h1>{item.title}</h1>
      <p><Status tone={toneOf(item.status)}>{STATUS[item.status]}</Status>. {item.organizer}. Changed {moment(item.updated_at)}.</p>
      {reports.length > 0 ? (
        <div className="notice danger">
          <p>Readers reported this listing:</p>
          <ul>{reports.map(([reason, count]) => <li key={reason}>{REPORT[reason]} ({count})</li>)}</ul>
        </div>
      ) : null}
      <ListingFacts listing={item} />
      <p className="buttons">
        <a className="button second" href={item.source_url} rel="noopener noreferrer" target="_blank">Open the official page (new tab)</a>
        <a className="button second" href={item.application_url} rel="noopener noreferrer" target="_blank">Open the application page (new tab)</a>
      </p>
      {before ? <section><h2>What changed since it was approved</h2><Changes before={before as Listing} now={item} /></section> : null}

      {canDecide ? (
        <section>
          <h2>Your decision</h2>
          <ActionForm action={decideListing.bind(null, id, item.revision)}>
            <CommandKey />
            {item.status === "suspended" ? null : (
              <fieldset className="choices">
                <legend>I looked at the official page and</legend>
                <label><input type="checkbox" name="check_source" value="yes" /> it belongs to the organizer named here</label>
                <label><input type="checkbox" name="check_organizer" value="yes" /> the organizer is real and I found it independently</label>
                <label><input type="checkbox" name="check_destination" value="yes" /> the application page asks for nothing unusual</label>
                <label><input type="checkbox" name="check_facts" value="yes" /> ages, cost and deadline match, or say &quot;not stated&quot;</label>
              </fieldset>
            )}
            <div className="field">
              <label htmlFor="reason">What you found</label>
              <p className="hint" id="reason-hint">Kept in the history. The organization can read it.</p>
              <textarea id="reason" name="reason" required minLength={3} maxLength={1000} aria-describedby="reason-hint" />
            </div>
            <p className="buttons">
              {item.status === "under_review" ? <button className="button" name="decision" value="published">Publish</button> : null}
              {item.status === "under_review" ? <button className="button second" name="decision" value="changes_requested">Send back</button> : null}
              {item.status === "published" ? <button className="button" name="decision" value="recheck">Still right</button> : null}
              {item.status === "suspended" ? <button className="button second" name="decision" value="archived">Archive</button>
                : <button className="button danger" name="decision" value="suspended">Take down</button>}
            </p>
          </ActionForm>
        </section>
      ) : null}

      {writes && item.status !== "archived" ? (
        <section>
          {item.status === "draft" ? (
            <>
              <h2>Ready?</h2>
              <ActionForm action={submitListing.bind(null, id, item.revision)}><CommandKey /><button className="button">Send to an editor</button></ActionForm>
            </>
          ) : null}
            <ActionForm summary="Change this listing" action={changeListing.bind(null, id, item.revision)}>
              {item.status === "published" ? <p className="notice warning">Saving a change takes the listing out of the public list until an editor has looked at it again.</p> : null}
              <ListingFields listing={item} />
              <button className="button">Save</button>
            </ActionForm>
        </section>
      ) : null}

      <section>
        <h2>History</h2>
        <ul className="listings">
          {history.decisions.toReversed().map((d) => (
            <li key={`${d.decided_at}${d.decision}`}><p><strong>{DECISION[d.decision]}</strong>, version {d.revision}, {moment(d.decided_at)}</p><p>{d.reason}</p></li>
          ))}
          <li><p>Written in {history.revisions.length === 1 ? "one version" : `${history.revisions.length} versions`}, first on {moment(history.revisions[0]!.created_at)}</p></li>
        </ul>
      </section>
    </div>
  );
}
