import { notFound } from "next/navigation";
import { load } from "@/server/api";
import type { MentorOffer, MentorProgram, Organization } from "@/server/types";
import { ActionForm } from "@/ui/form";
import { Back, CommandKey, Field, Status, toneOf } from "@/ui/kit";
import { day, MENTOR_CHECK } from "@/ui/words";
import { acceptMentor, createMentorProgram, endMentor, setMentorProgramState } from "../../../actions";

const STATE = { draft: "Not open yet", open: "Open", closed: "Closed" };

export default async function Mentoring({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [organizations, programs, offers] = await Promise.all([
    load<{ items: Organization[] }>("/v1/organizations"),
    load<{ items: MentorProgram[] }>("/v1/mentor-programs"),
    load<{ items: MentorOffer[] }>("/v1/mentors"),
  ]);
  const organization = organizations.items.find((o) => o.id === id);
  if (organization?.your_role !== "owner") notFound();
  const mine = programs.items.filter((p) => p.org_id === id);
  return (
    <div className="reading">
      <Back href={`/work/organizations/${id}`}>{organization.name}</Back>
      <h1>Mentoring</h1>
      <p>You see who offers to mentor and which checks you made. What a mentor and a member write to each other stays between them.</p>
      {mine.map((p) => (
        <section key={p.id}>
          <h2>{p.title}</h2>
          <p><Status tone={toneOf(p.state)}>{STATE[p.state]}</Status>. {p.weeks} weeks each. {p.scope}</p>
          {p.state === "closed" ? null : (
            <ActionForm action={setMentorProgramState.bind(null, id, p.id)}>
              <CommandKey />
              <p className="buttons">
                {p.state === "draft" ? <button className="button" name="state" value="open">Open {p.title}</button> : null}
                <button className="button danger" name="state" value="closed">Close {p.title}</button>
              </p>
            </ActionForm>
          )}
          <ul className="listings">
            {offers.items.filter((o) => o.program_id === p.id && o.state !== "ended").map((o) => (
              <li key={o.id}>
                <h3>{o.alias}</h3>
                <p>{o.offers} {o.places === 1 ? "1 place." : `${o.places} places.`}</p>
                {o.state === "active" ? (
                  <>
                    <p><Status tone="success">Accepted</Status>. {o.checks?.map((c) => `${MENTOR_CHECK[c.what]}, ${day(c.on)}`).join(". ")}.</p>
                    <ActionForm action={endMentor.bind(null, id, o.id)}><CommandKey /><button className="button danger">End mentoring by {o.alias}</button></ActionForm>
                  </>
                ) : o.yours ? <p>This is your own offer, so another owner has to check it.</p> : (
                  <ActionForm action={acceptMentor.bind(null, id, o.id)}>
                    <CommandKey />
                    <fieldset className="choices">
                      <legend>Checks you have finished</legend>
                      {Object.entries(MENTOR_CHECK).map(([value, words]) => (
                        <label key={value}><input type="checkbox" name="what" value={value} /> {words}</label>
                      ))}
                    </fieldset>
                    <Field label="Date of the last check" name="on" id={`on-${o.id}`} type="date" required />
                    <button className="button">Accept {o.alias}</button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section>
        <h2>Start a mentoring program</h2>
        <ActionForm action={createMentorProgram.bind(null, id)}>
          <CommandKey />
          <Field label="Title" name="title" minLength={2} maxLength={120} required />
          <Field label="What mentors help with" name="scope">
            <textarea id="scope" name="scope" rows={3} minLength={10} maxLength={1000} required />
          </Field>
          <Field label="What mentors never do" name="boundaries" hint="For example: no money, no medical or legal advice, no meeting alone.">
            <textarea id="boundaries" name="boundaries" rows={3} minLength={10} maxLength={4000} required aria-describedby="boundaries-hint" />
          </Field>
          <Field label="Weeks" name="weeks" type="number" min={1} max={26} defaultValue={8} required />
          <button className="button">Save</button>
        </ActionForm>
      </section>
    </div>
  );
}
