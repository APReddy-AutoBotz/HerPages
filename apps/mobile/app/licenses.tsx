import { useState } from "react";
import { copy } from "@/copy";
import licenses from "@/features/licenses.json";
import { Group, RowLink, Screen, Txt } from "@/ui/kit";

/** Whose work is in this app. The texts are made by scripts/app-licenses.mjs and stay in the words of their authors. */
export default function Licenses() {
  const t = copy.licenses;
  const [open, setOpen] = useState<string | null>(null);
  if (open !== null) {
    return (
      <Screen key={open} title={open} onBack={() => setOpen(null)}>
        <Txt variant="small" selectable>{licenses.texts[licenses.parts.find(([name]) => name === open)![1] as number]}</Txt>
      </Screen>
    );
  }
  return (
    <Screen back title={t.title}>
      <Txt>{t.body}</Txt>
      <Group>{licenses.parts.map(([name]) => <RowLink key={name} label={String(name)} onPress={() => setOpen(String(name))} />)}</Group>
    </Screen>
  );
}
