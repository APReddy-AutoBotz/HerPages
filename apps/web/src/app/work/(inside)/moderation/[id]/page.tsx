import { notFound } from "next/navigation";
import { load, loadIfAllowed } from "@/server/api";
import type { CaseFile, CaseLine } from "@/server/types";
import { ActionForm } from "@/ui/form";
import { Back, CommandKey, Field, Status } from "@/ui/kit";
import { CONCERN, moment, OUTCOME } from "@/ui/words";
import { decideAppeal, decideCase, escalateCase, releaseCase, takeCase } from "../../actions";

export default async function Case({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const file = await loadIfAllowed<CaseFile>(`/v1/moderation/cases/${encodeURIComponent(id)}`);
  const back = <Back href="/work/moderation">Moderators&apos; desk</Back>;
  if (!file) {
    // Nobody reads what was written before taking responsibility for it.
    const line = (await load<{ items: CaseLine[] }>("/v1/moderation/cases")).items.find((c) => c.id === id);
    if (!line) notFound();
    return (
      <div className="reading">
        {back}
        <h1>{CONCERN[line.category] ?? line.category}</h1>
        <p>Waiting since {moment(line.opened_at)}. You will see what was written after you take this case, and nobody else can decide it while it is with you.</p>
        <ActionForm action={takeCase.bind(null, id)}><CommandKey /><button className="button">Take this case</button></ActionForm>
      </div>
    );
  }
  const appeal = file.state === "appeal_investigating";
  return (
    <div className="reading">
      {back}
      <h1>{CONCERN[file.category] ?? file.category}</h1>
      {file.urgent ? <p><Status tone="danger">Urgent</Status></p> : null}
      <section>
        <h2>What was written</h2>
        <blockquote className="evidence">{file.evidence ?? "The words have been erased."}</blockquote>
        <dl className="facts">
          <div><dt>Written by</dt><dd>{file.alias}, the name used in this circle</dd></div>
          <div><dt>Where</dt><dd>{file.circle_kind === "mentoring" ? "A mentoring conversation" : file.circle}</dd></div>
          <div><dt>Reported as</dt><dd>{Object.entries(file.reports).map(([what, n]) => `${CONCERN[what] ?? what} (${n})`).join(", ") || "Not reported"}</dd></div>
          <div><dt>Earlier decisions against this person</dt><dd>{file.earlier_actions}</dd></div>
        </dl>
        <details><summary>The circle&apos;s rules</summary><p className="kept-lines">{file.rules}</p></details>
      </section>
      {appeal ? (
        <section>
          <h2>Why they ask for another look</h2>
          <blockquote className="evidence">{file.appeal}</blockquote>
          <p>The first decision was: {OUTCOME[file.action ?? ""]}. The reason given: {file.reason}</p>
          <ActionForm action={decideAppeal.bind(null, id)}>
            <CommandKey />
            <Reason />
            <p className="buttons">
              <button className="button" name="overturn" value="yes">Undo the first decision</button>
              <button className="button second" name="overturn" value="no">Keep the first decision</button>
            </p>
          </ActionForm>
        </section>
      ) : (
        <section>
          <h2>Your decision</h2>
          <ActionForm action={decideCase.bind(null, id)}>
            <CommandKey />
            <fieldset className="choices">
              <legend>What should happen?</legend>
              {Object.entries(OUTCOME).map(([value, words]) => (
                <label key={value}><input type="radio" name="action" value={value} required /> {words}</label>
              ))}
            </fieldset>
            <Field label="Days of suspension" name="days" type="number" min={1} max={365} hint="Only when you suspend someone." />
            <Reason />
            <button className="button">Save my decision</button>
          </ActionForm>
        </section>
      )}
      <section>
        <h2>If someone may be in danger</h2>
        <p>Follow the safeguarding procedure now. HerPages contacts nobody by itself: not the police, not a family and not the person who wrote this.</p>
        {file.escalated ? <p><Status tone="warning">Marked for the safeguarding lead. What was written is kept.</Status></p> : (
          <ActionForm action={escalateCase.bind(null, id)}><CommandKey /><button className="button danger">Mark for the safeguarding lead</button></ActionForm>
        )}
      </section>
      <section>
        <h2>Not able to decide this?</h2>
        <ActionForm action={releaseCase.bind(null, id)}><CommandKey /><button className="button second">Give this case back</button></ActionForm>
      </section>
    </div>
  );
}

const Reason = () => (
  <Field label="Reason" name="reason" hint="The person it is about will read this. Do not say who reported it.">
    <textarea id="reason" name="reason" rows={3} minLength={3} maxLength={1000} required aria-describedby="reason-hint" />
  </Field>
);
