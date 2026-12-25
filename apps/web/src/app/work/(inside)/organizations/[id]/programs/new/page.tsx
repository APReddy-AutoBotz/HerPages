import { ActionForm } from "@/ui/form";
import { Back, CommandKey, Field } from "@/ui/kit";
import { FIELD } from "@/ui/words";
import { createProgram } from "../../../../actions";

export default async function NewProgram({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="reading">
      <Back href={`/work/organizations/${id}`}>Back to the organization</Back>
      <h1>Set up a program</h1>
      <p className="lead">People will see exactly which answers you ask for before they agree. You cannot ask for more after it opens.</p>
      <ActionForm action={createProgram.bind(null, id)}>
        <CommandKey />
        <Field label="Name of the program" name="title" required maxLength={180} />
        <fieldset className="choices">
          <legend>What you need from an applicant</legend>
          {Object.entries(FIELD).map(([value, label]) => <label key={value}><input type="checkbox" name="allowed_fields" value={value} /> {label}</label>)}
        </fieldset>
        <div className="pair">
          <Field label="Youngest age" hint="Leave empty for no limit" name="min_age" type="number" min={0} max={120} />
          <Field label="Oldest age" hint="Leave empty for no limit" name="max_age" type="number" min={0} max={120} />
          <Field label="Days to keep applications" hint="After this they are erased" name="retention_days" type="number" min={7} max={365} defaultValue={90} required />
        </div>
        <button className="button">Save</button>
      </ActionForm>
    </div>
  );
}
