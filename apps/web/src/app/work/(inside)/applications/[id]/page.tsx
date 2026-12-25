import { load } from "@/server/api";
import { ActionForm } from "@/ui/form";
import { Back, CommandKey } from "@/ui/kit";
import { FIELD } from "@/ui/words";
import { decideApplication } from "../../actions";

export default async function ApplicationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ program?: string | string[] }> }) {
  const [{ id }, { program }] = [await params, await searchParams];
  const { answers } = await load<{ answers: Record<string, string> }>(`/v1/applications/${encodeURIComponent(id)}/answers`);
  return (
    <div className="reading">
      {typeof program === "string" && /^[0-9a-f-]{36}$/i.test(program) ? <Back href={`/work/programs/${program}`}>Back to the program</Back> : null}
      <h1>Application</h1>
      <p className="notice plain">Opening this was recorded. Use it only for this program. The applicant can take it back at any time, and then it disappears.</p>
      <dl className="facts">
        {Object.entries(answers).map(([name, value]) => <div key={name}><dt>{FIELD[name]}</dt><dd>{value}</dd></div>)}
      </dl>
      <h2>Your answer</h2>
      <ActionForm action={decideApplication.bind(null, id)}>
        <CommandKey />
        <p className="buttons">
          <button className="button" name="decision" value="accepted">Accept</button>
          <button className="button second" name="decision" value="in_review">Still reading</button>
          <button className="button danger" name="decision" value="declined">Decline</button>
        </p>
      </ActionForm>
    </div>
  );
}
