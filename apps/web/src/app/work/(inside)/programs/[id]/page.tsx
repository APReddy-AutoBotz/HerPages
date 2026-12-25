import Link from "next/link";
import { notFound } from "next/navigation";
import { load, loadIfAllowed } from "@/server/api";
import type { Organization, Program } from "@/server/types";
import { ActionForm } from "@/ui/form";
import { Back, CommandKey, Status, toneOf } from "@/ui/kit";
import { ages, APPLICATION, day, FIELD } from "@/ui/words";
import { setProgramState } from "../../actions";

interface Application { id: string; state: string; submitted_at: string; retention_until: string }

export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [programs, organizations] = await Promise.all([load<{ items: Program[] }>("/v1/programs"), load<{ items: Organization[] }>("/v1/organizations")]);
  const program = programs.items.find((p) => p.id === id);
  const role = organizations.items.find((o) => o.id === program?.org_id)?.your_role;
  if (!program || !role) notFound();
  const [applications, report] = await Promise.all([
    role === "author" ? null : load<{ items: Application[] }>(`/v1/programs/${id}/applications`),
    loadIfAllowed<Record<string, unknown>>(`/v1/programs/${id}/report`),
  ]);
  return (
    <div className="reading">
      <Back href={`/work/organizations/${program.org_id}`}>Back to the organization</Back>
      <h1>{program.title}</h1>
      <p><Status tone={toneOf(program.state)}>{{ draft: "Not open yet", open: "Open", closed: "Closed" }[program.state]}</Status>. {ages({ ...program, description: "" })}. Applications are erased after {program.retention_days} days.</p>
      <p>Asks for: {program.allowed_fields.map((f) => FIELD[f]).join(", ")}.</p>
      {role === "owner" ? (
        <ActionForm action={setProgramState.bind(null, id)}>
          <CommandKey />
          {program.state === "open"
            ? <button className="button danger" name="state" value="closed">Close to new applications</button>
            : <button className="button" name="state" value="open">Open for applications</button>}
        </ActionForm>
      ) : null}
      {applications ? (
        <section>
          <h2>Applications</h2>
          {applications.items.length === 0 ? <p>None yet.</p> : (
            <ul className="listings">
              {applications.items.map((a, i) => (
                <li key={a.id}>
                  <h3><Link href={`/work/applications/${a.id}?program=${id}`}>Application {i + 1}, {day(a.submitted_at)}</Link></h3>
                  <p><Status tone={toneOf(a.state)}>{APPLICATION[a.state]}</Status>. Erased on {day(a.retention_until)}.</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
      {report ? (
        <section>
          <h2>Numbers</h2>
          <p className="hint">Rounded, and hidden while small, so that nobody can be singled out.</p>
          <Report report={report} />
        </section>
      ) : null}
    </div>
  );
}

function Report({ report }: { report: Record<string, unknown> }) {
  const rows = Object.entries(report).flatMap(([name, value]) =>
    value !== null && typeof value === "object" ? Object.entries(value).map(([inner, v]) => [APPLICATION[inner] ?? inner, v] as const) : [[name, value] as const]);
  return (
    <dl className="facts">
      {rows.map(([name, value]) => <div key={name}><dt>{name.replaceAll("_", " ")}</dt><dd>{value === null ? "Too few to show" : String(value)}</dd></div>)}
    </dl>
  );
}
