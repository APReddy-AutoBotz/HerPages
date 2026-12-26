import type { ActivityContent } from "@herpages/contracts";
import { INTERESTS } from "@herpages/catalog";
import { CommandKey, Field } from "@/ui/kit";

export function ActivityFields({ activity: a }: { activity?: ActivityContent | undefined }) {
  const text = (name: string, value: string | undefined, max: number, required = true) => (
    <textarea id={name} name={name} required={required} maxLength={max} aria-describedby={`${name}-hint`} defaultValue={value} />
  );
  return (
    <>
      <CommandKey />
      <Field label="Title" name="title" required maxLength={120} defaultValue={a?.title} />
      <Field label="What it is good for" hint="One sentence. Not what kind of person it suits." name="purpose" required maxLength={300} defaultValue={a?.purpose} aria-describedby="purpose-hint" />
      <fieldset className="choices">
        <legend>What it is about. Choose one to four.</legend>
        {INTERESTS.map(({ id, label }) => <label key={id}><input type="checkbox" name="themes" value={id} defaultChecked={a?.themes.includes(id)} /> {label}</label>)}
      </fieldset>
      <div className="pair">
        <Field label="Youngest age" name="min_age" type="number" min={0} max={120} required defaultValue={a?.min_age ?? ""} />
        <Field label="Oldest age" hint="Leave empty for no limit" name="max_age" type="number" min={0} max={120} defaultValue={a?.max_age ?? ""} />
        <Field label="Minutes it takes" name="minutes" type="number" min={1} max={600} required defaultValue={a?.minutes ?? ""} />
      </div>
      <Field label="What is needed" hint="Prefer things a home already has." name="materials">{text("materials", a?.materials, 500)}</Field>
      <Field label="Steps" hint="One on each line, up to eight. Short sentences." name="steps">{text("steps", a?.steps.join("\n"), 2400)}</Field>
      <Field label="Another way to do it" hint="For somebody who can't see, hear, stand or go out as the steps expect." name="adaptations">{text("adaptations", a?.adaptations, 500)}</Field>
      <Field label="What needs care" hint="Heat, blades, water, roads, strangers, heavy memories. Leave empty only if nothing does." name="safety">{text("safety", a?.safety ?? "", 500, false)}</Field>
      <Field label="Where it comes from" hint="Who wrote it, or the page or book it is based on." name="source" required maxLength={500} defaultValue={a?.source} />
    </>
  );
}
