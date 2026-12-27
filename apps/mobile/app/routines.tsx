import { civilDateOf, isValidTime, type QuietHours } from "@herpages/domain";
import type { Routine } from "@herpages/vault-core";
import { useState } from "react";
import { Linking, View } from "react-native";
import { copy } from "@/copy";
import { NO_QUIET_HOURS } from "@/features/quiet-hours";
import { phoneReminders } from "@/features/reminders";
import { Button, Card, Chip, ChipRow, Dialog, Empty, Field, Loading, Notice, Screen, Toggle, Txt } from "@/ui/kit";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

const t = copy.routines;
/** `7:30` is what people type; `07:30` is what is stored. */
const tidyTime = (value: string) => (/^\d:/.test(value.trim()) ? `0${value.trim()}` : value.trim());

function RoutineForm({ routine, onDone }: { routine: Routine | null; onDone: () => void }) {
  const { run } = useStore();
  const [title, setTitle] = useState(routine?.title ?? "");
  const [weekdays, setWeekdays] = useState<number[]>(routine?.rule.weekdays ?? []);
  const [time, setTime] = useState(routine?.rule.time ?? "");
  const [errors, setErrors] = useState<{ title?: string; days?: string; time?: string; form?: string }>({});
  const submit = async () => {
    const found = {
      ...(title.trim() ? {} : { title: t.needName }),
      ...(weekdays.length ? {} : { days: t.needDays }),
      ...(isValidTime(tidyTime(time)) ? {} : { time: t.badTime }),
    };
    setErrors(found);
    if (Object.keys(found).length) return;
    const input = { title, rule: { weekdays, time: tidyTime(time) } };
    try {
      await run((s): Promise<unknown> => (routine ? s.updateRoutine(routine.id, input) : s.createRoutine(input)));
      onDone();
    } catch {
      setErrors({ form: copy.common.somethingFailed });
    }
  };
  return (
    <Screen title={routine ? copy.common.edit : t.add} onBack={onDone}>
      <Field label={t.name} value={title} onChangeText={setTitle} error={errors.title} maxLength={200} />
      <View style={{ gap: 8 }}>
        <Txt variant="strong">{t.days}</Txt>
        <ChipRow label={t.days}>
          {[1, 2, 3, 4, 5, 6, 0].map((day) => (
            <Chip key={day} label={t.weekdays[day] ?? ""} selected={weekdays.includes(day)} onPress={() => setWeekdays(weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day].sort())} />
          ))}
        </ChipRow>
        {errors.days ? <Notice tone="danger">{errors.days}</Notice> : null}
      </View>
      <Field label={t.time} hint={t.timeHint} value={time} onChangeText={setTime} error={errors.time} maxLength={5} />
      {errors.form ? <Notice tone="danger">{errors.form}</Notice> : null}
      <Button label={t.save} onPress={() => void submit()} />
    </Screen>
  );
}

function QuietHoursCard({ saved }: { saved: QuietHours }) {
  const { run } = useStore();
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const change = (part: Partial<QuietHours>) => {
    const next = { ...draft, ...part };
    setDraft(next);
    const tidy = { ...next, from: tidyTime(next.from), to: tidyTime(next.to) };
    if (!isValidTime(tidy.from) || !isValidTime(tidy.to)) return setError(t.badTime);
    setError(null);
    void run((s) => s.setSetting("quiet_hours", tidy));
  };
  return (
    <Card>
      <Toggle label={t.quiet} body={t.quietBody} value={draft.enabled} onChange={(enabled) => change({ enabled })} />
      {draft.enabled ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}><Field label={t.from} value={draft.from} onChangeText={(from) => change({ from })} maxLength={5} /></View>
          <View style={{ flex: 1 }}><Field label={t.to} value={draft.to} onChangeText={(to) => change({ to })} maxLength={5} /></View>
        </View>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </Card>
  );
}

function RemindersCard({ on }: { on: boolean }) {
  const { run } = useStore();
  const { withPicker } = useVault();
  const [refused, setRefused] = useState(false);
  const change = async (next: boolean) => {
    // The phone asks her in a sheet of its own, and the app stands behind it.
    const allowed = !next || (await withPicker(() => phoneReminders.ask()).catch(() => false));
    setRefused(!allowed);
    await run((s) => s.setSetting("reminders", next && allowed));
  };
  return (
    <Card>
      <Toggle label={t.remind} body={t.remindBody} value={on} onChange={(next) => void change(next)} />
      {refused ? (
        <>
          <Notice tone="warning">{t.remindBlocked}</Notice>
          <Button kind="secondary" label={t.phoneSettings} onPress={() => void Linking.openSettings()} />
        </>
      ) : null}
    </Card>
  );
}

export default function Routines() {
  const { run } = useStore();
  const { persona, child } = useVault();
  // Reminders are planned from the notebook of the person whose phone this is.
  const canRemind = phoneReminders.available && !persona && !child;
  const data = useVaultData(async (s) => ({ reminders: canRemind && (await s.getSetting<boolean>("reminders")) === true && (await phoneReminders.allowed()), routines: await s.listRoutines(civilDateOf(new Date())), quiet: (await s.getSetting<QuietHours>("quiet_hours")) ?? NO_QUIET_HOURS }), "routines");
  const [editing, setEditing] = useState<Routine | "new" | null>(null);
  const [deleting, setDeleting] = useState<Routine | null>(null);
  if (editing) return <RoutineForm routine={editing === "new" ? null : editing} onDone={() => setEditing(null)} />;
  if (!data) return <Screen back title={t.title}><Loading /></Screen>;
  const add = <Button icon="plus" label={t.add} onPress={() => setEditing("new")} />;
  return (
    <Screen back title={t.title}>
      {data.routines.length === 0 ? <Empty title={t.empty} body={t.emptyBody}>{add}</Empty> : (
        <>
          {data.routines.map((routine) => (
            <Card key={routine.id}>
              <Toggle label={routine.title} body={`${[1, 2, 3, 4, 5, 6, 0].filter((d) => routine.rule.weekdays.includes(d)).map((d) => t.weekdays[d]).join(", ")}, ${routine.rule.time}`} value={routine.enabled} onChange={(on) => void run((s) => s.setRoutineEnabled(routine.id, on))} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Button kind="secondary" label={copy.common.edit} accessibilityLabel={`${copy.common.edit}: ${routine.title}`} onPress={() => setEditing(routine)} />
                <Button kind="quiet" label={copy.common.delete} accessibilityLabel={`${copy.common.delete}: ${routine.title}`} onPress={() => setDeleting(routine)} />
              </View>
            </Card>
          ))}
          {add}
        </>
      )}
      {canRemind ? <RemindersCard on={data.reminders} /> : null}
      <QuietHoursCard saved={data.quiet} />
      <Txt variant="small" tone="mutedText">{canRemind ? t.note : t.noteDemo}</Txt>
      <Dialog open={deleting !== null} danger title={t.deleteTitle} body={t.deleteBody} confirm={copy.common.delete} onClose={() => setDeleting(null)}
        onConfirm={() => { const id = deleting?.id; setDeleting(null); if (id) void run((s) => s.deleteRoutine(id)); }} />
    </Screen>
  );
}
