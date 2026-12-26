import type { ActivityContent } from "@herpages/contracts";
import { interestLabel } from "@herpages/catalog";
import { notFound } from "next/navigation";
import { load } from "@/server/api";
import type { ActivityFile } from "@/server/types";
import { ActionForm } from "@/ui/form";
import { Back, CommandKey, Status, toneOf } from "@/ui/kit";
import { activityAges, ACTIVITY_STATUS, DECISION, moment } from "@/ui/words";
import { changeActivity, decideActivity, submitActivity } from "../../../actions";
import { ActivityFields } from "../../../activity-fields";

const FACTS: [string, (a: ActivityContent) => string][] = [
  ["Title", (a) => a.title], ["What it is good for", (a) => a.purpose], ["About", (a) => a.themes.map(interestLabel).join(", ")], ["Ages", activityAges], ["Takes", (a) => `${a.minutes} minutes`],
  ["What is needed", (a) => a.materials], ["Steps", (a) => a.steps.map((step, i) => `${i + 1}. ${step}`).join("\n")], ["Another way to do it", (a) => a.adaptations],
  ["What needs care", (a) => a.safety ?? "Nothing, says the writer"], ["Where it comes from", (a) => a.source],
];

export default async function ActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { activity: a, yours, revisions, decisions } = await load<ActivityFile>(`/v1/editorial/activities/${id}`);
  const approved = decisions.findLast((d) => d.decision === "published" && d.revision < a.revision);
  const before = approved && revisions.find((r) => r.revision === approved.revision)?.content;
  const changed = before ? FACTS.filter(([, read]) => read(before) !== read(a)) : [];
  const deciding = a.status === "under_review" || a.status === "published" || a.status === "suspended";
  const mayApprove = !yours && a.status !== "suspended";
  return (
    <div className="reading">
      <Back href="/work/editorial/activities">Activities</Back>
      <h1>{a.title}</h1>
      <p><Status tone={toneOf(a.status)}>{ACTIVITY_STATUS[a.status]}</Status>. Changed {moment(a.updated_at)}.</p>
      <dl className="facts">{FACTS.slice(1).map(([name, read]) => <div key={name}><dt>{name}</dt><dd style={{ whiteSpace: "pre-line" }}>{read(a)}</dd></div>)}</dl>
      {before ? (
        <section>
          <h2>What changed since it was approved</h2>
          {changed.length === 0 ? <p>Nothing differs from the version that was approved before.</p> : (
            <div className="scroll">
              <table className="compare">
                <thead><tr><th scope="col">What</th><th scope="col">Approved before</th><th scope="col">Now</th></tr></thead>
                <tbody>{changed.map(([name, read]) => <tr key={name}><th scope="row">{name}</th><td>{read(before)}</td><td className="changed">{read(a)}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {deciding ? (
        <section>
          <h2>Your decision</h2>
          {yours && a.status !== "suspended" ? <p>You wrote a version of this, so somebody else has to approve it. You can still take it down.</p> : null}
          <ActionForm action={decideActivity.bind(null, id, a.revision)}>
            <CommandKey />
            {mayApprove ? (
              <fieldset className="choices">
                <legend>I went through it and</legend>
                <label><input type="checkbox" name="check_steps" value="yes" /> the steps work as written</label>
                <label><input type="checkbox" name="check_safe" value="yes" /> it is safe for the youngest age, and what needs care is named</label>
                <label><input type="checkbox" name="check_adapt" value="yes" /> the other way to do it is a real one</label>
                <label><input type="checkbox" name="check_words" value="yes" /> it judges nobody and gives no medical, legal or money advice</label>
              </fieldset>
            ) : null}
            <div className="field">
              <label htmlFor="reason">What you found</label>
              <p className="hint" id="reason-hint">Kept in the history. Other editors can read it.</p>
              <textarea id="reason" name="reason" required minLength={3} maxLength={1000} aria-describedby="reason-hint" />
            </div>
            <p className="buttons">
              {mayApprove && a.status === "under_review" ? <button className="button" name="decision" value="published">Publish</button> : null}
              {mayApprove && a.status === "published" ? <button className="button" name="decision" value="rechecked">Still right</button> : null}
              {a.status === "under_review" ? <button className="button second" name="decision" value="changes_requested">Send back</button> : null}
              {a.status === "suspended" ? <button className="button second" name="decision" value="archived">Archive</button>
                : <button className="button danger" name="decision" value="suspended">Take down</button>}
            </p>
          </ActionForm>
        </section>
      ) : null}

      {a.status === "archived" ? null : (
        <section>
          {a.status === "draft" ? (
            <>
              <h2>Ready?</h2>
              <ActionForm action={submitActivity.bind(null, id, a.revision)}><CommandKey /><button className="button">Send to another editor</button></ActionForm>
            </>
          ) : null}
          <ActionForm summary="Change this activity" action={changeActivity.bind(null, id, a.revision)}>
            {a.status === "published" ? <p className="notice warning">Saving a change takes it off people&apos;s phones until another editor has looked at it again.</p> : null}
            <ActivityFields activity={a} />
            <button className="button">Save</button>
          </ActionForm>
        </section>
      )}

      <section>
        <h2>History</h2>
        <ul className="listings">
          {decisions.toReversed().map((d) => (
            <li key={`${d.decided_at}${d.decision}`}><p><strong>{DECISION[d.decision]}</strong>, version {d.revision}, {moment(d.decided_at)}</p><p>{d.reason}</p></li>
          ))}
          <li><p>Written in {revisions.length === 1 ? "one version" : `${revisions.length} versions`}, first on {moment(revisions[0]!.created_at)}</p></li>
        </ul>
      </section>
    </div>
  );
}
