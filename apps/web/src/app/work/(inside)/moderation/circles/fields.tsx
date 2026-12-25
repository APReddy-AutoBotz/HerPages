import type { Circle } from "@/server/types";
import { Field } from "@/ui/kit";

export function CircleFields({ circle }: { circle?: Circle }) {
  return (
    <>
      <Field label="Name" name="name" defaultValue={circle?.name} minLength={2} maxLength={80} required />
      <Field label="What it is about" name="about">
        <textarea id="about" name="about" rows={2} minLength={2} maxLength={500} required defaultValue={circle?.about} />
      </Field>
      <Field label="Rules" name="rules" hint="Everyone reads these before joining. Moderators decide by them.">
        <textarea id="rules" name="rules" rows={6} minLength={10} maxLength={4000} required defaultValue={circle?.rules} aria-describedby="rules-hint" />
      </Field>
    </>
  );
}
