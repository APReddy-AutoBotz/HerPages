import type { Goal, GoalInput } from "@herpages/vault-core";
import { useState } from "react";
import { copy } from "@/copy";
import { Button, DateField, Field, Notice, readDate } from "@/ui/kit";

export function GoalForm({ goal, onSave }: { goal: Goal | null; onSave: (input: GoalInput) => Promise<unknown> }) {
  const t = copy.goals;
  const [title, setTitle] = useState(goal?.title ?? "");
  const [reason, setReason] = useState(goal?.reason ?? "");
  const [date, setDate] = useState(goal?.targetDate ?? "");
  const [errors, setErrors] = useState<{ title?: string; date?: string; form?: string }>({});
  const submit = () => {
    const targetDate = readDate(date);
    if (!title.trim()) return setErrors({ title: t.needName });
    if (targetDate === undefined) return setErrors({ date: t.badDate });
    onSave({ title, reason, targetDate }).catch(() => setErrors({ form: copy.common.somethingFailed }));
  };
  return (
    <>
      <Field label={t.name} value={title} onChangeText={setTitle} error={errors.title} maxLength={200} />
      <Field label={t.reason} optional value={reason} onChangeText={setReason} multiline minHeight={96} maxLength={2000} />
      <DateField label={t.target} hint={t.targetHint} optional value={date} onChange={setDate} error={errors.date} />
      {errors.form ? <Notice tone="danger">{errors.form}</Notice> : null}
      <Button label={t.save} onPress={submit} />
    </>
  );
}
