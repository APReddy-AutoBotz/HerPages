import { useState } from "react";
import { View } from "react-native";
import { copy } from "@/copy";
import { Button, Card, Dialog, Field, Txt } from "@/ui/kit";
import { useStore, useVaultData } from "@/vault/vault-provider";

/**
 * Other people are known to the service by a code only. What she calls them stays in her
 * notebook, so nobody else learns whom she means.
 */
const t = copy.online.people;
const CODE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** `list` names the kind of people, for example those who hear about a missed check-in. */
export function useNames(list: string) {
  const { run } = useStore();
  const names = useVaultData(async (store) => (await store.getMeta<Record<string, string>>(list)) ?? {}, list);
  const rename = (id: string, name: string) => run(async (store) => store.setMeta(list, { ...(await store.getMeta<Record<string, string>>(list)), [id]: name.trim() }));
  return { names, rename };
}

export const readCode = (typed: string) => {
  const code = typed.replace(/\s/g, "").toLowerCase();
  return CODE.test(code) ? code : null;
};

export function CodeField({ value, onChange, error }: { value: string; onChange: (code: string) => void; error?: string | undefined }) {
  return <Field label={t.code} value={value} onChangeText={onChange} error={error ?? null} autoCapitalize="none" autoCorrect={false} maxLength={60} />;
}
export function NameField({ value, onChange, error }: { value: string; onChange: (name: string) => void; error?: string | null | undefined }) {
  return <Field label={t.name} hint={t.nameHint} value={value} onChangeText={onChange} error={error ?? null} maxLength={40} />;
}

/** Somebody asked. She names them before she accepts, because the service doesn't say who it is. */
export function Request({ children, busy, onAnswer }: { children: string; busy: boolean; onAnswer: (accept: boolean, name: string) => void }) {
  const [name, setName] = useState("");
  const [missing, setMissing] = useState<string | null>(null);
  return (
    <Card>
      <Txt>{children}</Txt>
      <NameField value={name} onChange={setName} error={missing} />
      <Button label={t.accept} busy={busy} onPress={() => (name.trim() ? onAnswer(true, name) : setMissing(t.needName))} />
      <Button kind="secondary" label={t.decline} disabled={busy} onPress={() => onAnswer(false, "")} />
    </Card>
  );
}

export function Person({ name, detail, action, title, body, onConfirm }: { name: string; detail: string; action: string; title: string; body: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Txt variant="strong">{name}</Txt>
        <Txt variant="small" tone="mutedText">{detail}</Txt>
      </View>
      <Button kind="quiet" label={action} accessibilityLabel={`${action}: ${name}`} onPress={() => setAsking(true)} />
      <Dialog open={asking} danger title={title} body={body} confirm={action} onClose={() => setAsking(false)} onConfirm={() => { setAsking(false); onConfirm(); }} />
    </View>
  );
}

export function YourCode({ id }: { id: string }) {
  return (
    <Card>
      <Txt variant="strong">{t.yourCode}</Txt>
      <Txt selectable testID="your-code">{id}</Txt>
      <Txt variant="small" tone="mutedText">{t.yourCodeBody}</Txt>
    </Card>
  );
}
