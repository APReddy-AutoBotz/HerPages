import { beginRecovery, confirmRecovery, getRecovery, writeArchive, type ArchiveSummary, type PendingRecovery } from "@herpages/vault-archive";
import { civilDateOf } from "@herpages/domain";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { copy, longDate } from "@/copy";
import { checkCopy } from "@/features/copy-words";
import { CopyForm } from "@/ui/copy-form";
import { Button, Field, Group, Loading, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { usePrivateScreen } from "@/ui/private-screen";
import { deliveryWays, startCopy, type OutgoingCopy } from "@/vault/archive-files";
import { deps, useStore, useVault, useVaultData } from "@/vault/vault-provider";

const t = copy.copies;
const LAST_COPY = "last_copy";
const dateOf = (iso: string) => longDate(civilDateOf(new Date(iso)));

type Step = "home" | "words" | "prove" | "check";

function ShowWords({ words, onDone, onBack }: { words: string[]; onDone: () => void; onBack: () => void }) {
  usePrivateScreen();
  return (
    <Screen title={t.wordsShown} onBack={onBack} footer={<Button label={t.written} onPress={onDone} />}>
      <Txt>{t.wordsPaper}</Txt>
      <View role="list" style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {words.map((word, i) => (
          <View key={i} role="listitem" style={{ flexGrow: 1, flexBasis: "45%", flexDirection: "row", gap: 10, paddingVertical: 6 }}>
            <Txt tone="mutedText" style={{ minWidth: 28, textAlign: "right" }}>{`${i + 1}`}</Txt>
            <Txt variant="strong" testID={`word-${i + 1}`}>{word}</Txt>
          </View>
        ))}
      </View>
    </Screen>
  );
}

function ProveWords({ pending, onProved, onBack }: { pending: PendingRecovery; onProved: () => void; onBack: () => void }) {
  usePrivateScreen();
  const { run } = useStore();
  const [answers, setAnswers] = useState<string[]>(pending.ask.map(() => ""));
  const [wrong, setWrong] = useState(false);
  const submit = async () => {
    if (await run((store) => confirmRecovery(store, pending, answers, new Date()))) onProved();
    else setWrong(true);
  };
  return (
    <Screen title={t.proveTitle} onBack={onBack}>
      {pending.ask.map((position, i) => (
        <Field key={position} label={t.word(position)} value={answers[i]} onChangeText={(text) => { setWrong(false); setAnswers(answers.map((old, n) => (n === i ? text : old))); }} autoCapitalize="none" autoCorrect={false} />
      ))}
      {wrong ? <Notice tone="danger">{t.proveWrong}</Notice> : null}
      <Button label={t.prove} onPress={() => void submit()} />
      <Button kind="secondary" label={t.showAgain} onPress={onBack} />
    </Screen>
  );
}

function CheckCopy({ onBack }: { onBack: () => void }) {
  const [result, setResult] = useState<ArchiveSummary | null>(null);
  return (
    <Screen title={t.check} onBack={onBack}>
      <Txt>{t.checkBody}</Txt>
      {result ? <Notice tone="success">{t.checked(dateOf(result.createdAt), copy.pages.count(result.pages), t.photosCount(result.photos))}</Notice> : null}
      <CopyForm action={t.check} busyLabel={copy.openCopy.opening} onSubmit={async (lines, words) => { setResult(null); setResult(await checkCopy(lines, words)); }} />
    </Screen>
  );
}

export default function EncryptedCopy() {
  const { store, run } = useStore();
  const { withPicker, storageKind } = useVault();
  const data = useVaultData(async (s) => ({ recovery: await getRecovery(s), last: await s.getMeta<{ at: string }>(LAST_COPY) }), "copies");
  const [step, setStep] = useState<Step>("home");
  const [pending, setPending] = useState<PendingRecovery | null>(null);
  const [made, setMade] = useState<{ file: OutgoingCopy; summary: ArchiveSummary } | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed" | "saved">("idle");
  const file = useRef<OutgoingCopy | null>(null);
  useEffect(() => () => file.current?.discard(), []);

  const home = () => {
    setPending(null);
    setStep("home");
  };
  const showWords = async () => {
    if (!store) return;
    setPending(await beginRecovery(store, deps.aead, deps.newId));
    setStep("words");
  };
  const make = async () => {
    setState("busy");
    file.current?.discard();
    const next = startCopy(`herpages-${civilDateOf(new Date())}.herpages`);
    file.current = next;
    try {
      const summary = await run((s, { photoFiles }) => writeArchive(s, photoFiles, deps, (line) => next.write(line)));
      setMade({ file: next, summary });
      setState("idle");
    } catch {
      next.discard();
      setState("failed");
    }
  };
  const deliver = async (how: "save" | "share") => {
    if (!made) return;
    try {
      if (!(await withPicker(() => made.file.deliver(how)))) return;
      await run((s) => s.setMeta(LAST_COPY, { at: new Date().toISOString() }));
      setState("saved");
    } catch {
      setState("failed");
    }
  };

  if (pending && step === "words") return <ShowWords words={pending.words} onDone={() => setStep("prove")} onBack={home} />;
  if (pending && step === "prove") return <ProveWords pending={pending} onProved={home} onBack={() => setStep("words")} />;
  if (step === "check") return <CheckCopy onBack={home} />;
  if (!data) return <Screen back title={t.title}><Loading /></Screen>;

  return (
    <Screen back title={t.title}>
      <Txt>{t.intro}</Txt>
      {storageKind === "demo_memory" ? <Notice tone="warning">{t.demo}</Notice> : null}
      {data.recovery ? (
        <>
          <Txt tone="mutedText">{`${t.ready(dateOf(data.recovery.provedAt))} ${data.last ? t.lastMade(dateOf(data.last.at)) : t.neverMade}`}</Txt>
          {state === "failed" ? <Notice tone="danger">{t.failed}</Notice> : null}
          {made ? (
            <>
              <Notice tone="success">{state === "saved" ? t.saved : t.made(copy.pages.count(made.summary.pages), t.photosCount(made.summary.photos))}</Notice>
              {deliveryWays.map((how, i) => (
                <Button key={how} kind={i === 0 ? "primary" : "secondary"} label={storageKind === "demo_memory" ? t.download : t[how]} onPress={() => void deliver(how)} />
              ))}
            </>
          ) : (
            <Button label={state === "busy" ? t.making : t.make} busy={state === "busy"} onPress={() => void make()} />
          )}
        </>
      ) : (
        <View style={{ gap: 10 }}>
          <Txt variant="heading">{t.wordsTitle}</Txt>
          <Txt>{t.wordsBody}</Txt>
          <Button label={t.makeWords} onPress={() => void showWords()} />
        </View>
      )}
      <Group>
        <RowLink label={t.check} detail={t.checkBody} onPress={() => setStep("check")} />
        {data.recovery ? <RowLink label={t.replace} detail={t.replaceBody} onPress={() => void showWords()} /> : null}
      </Group>
    </Screen>
  );
}
