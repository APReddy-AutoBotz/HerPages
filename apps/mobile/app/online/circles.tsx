import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy } from "@/copy";
import { type Circle, WithOthers } from "@/online/circles";
import { type Allowed, StopUsing } from "@/online/permission";
import { get, post, Trouble, useCommand, useRemote } from "@/online/requests";
import { Button, Card, Field, Loading, RowLink, Screen, Txt } from "@/ui/kit";

const t = copy.online.circles;

export default function Circles() {
  return <WithOthers title={t.title}>{(allowed) => <List {...allowed} />}</WithOthers>;
}

function List(allowed: Allowed) {
  const { account, signInAgain } = allowed;
  const router = useRouter();
  const { data, problem, reload } = useRemote(async () => (await get<{ items: Circle[] }>(account, "/v1/circles")).items.filter((c) => c.kind === "circle"));
  const mine = (data ?? []).filter((c) => c.your_name !== null);
  const others = (data ?? []).filter((c) => c.your_name === null && c.state === "open");
  return (
    <Screen back title={t.title}>
      <Trouble problem={problem} onSignIn={signInAgain} onRetry={() => void reload()} />
      {!data ? (problem ? null : <Loading />) : (
        <>
          {mine.length > 0 ? (
            <View style={{ gap: 4 }}>
              <Txt variant="heading">{t.yours}</Txt>
              {mine.map((c) => <RowLink key={c.id} label={c.name} detail={t.as(c.your_name!)} onPress={() => router.push(`/online/circle/${c.id}`)} />)}
            </View>
          ) : null}
          {others.length > 0 ? (
            <View style={{ gap: 12 }}>
              <Txt variant="heading">{t.others}</Txt>
              {others.map((c) => <Join key={c.id} circle={c} allowed={allowed} reload={reload} />)}
            </View>
          ) : mine.length === 0 ? <Txt tone="mutedText">{t.none}</Txt> : null}
        </>
      )}
      <RowLink label={t.safety} detail={t.safetyHint} onPress={() => router.push("/online/circle-safety")} />
      <StopUsing allowed={allowed} body={t.stopBody} />
    </Screen>
  );
}

function Join({ circle, allowed: { account, signInAgain }, reload }: { circle: Circle; allowed: Allowed; reload: () => Promise<void> }) {
  const router = useRouter();
  const { act, busy, problem } = useCommand(reload, { VALIDATION_ERROR: t.nameRefused, CONFLICT: t.nameTaken, FORBIDDEN: t.joinRefused });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [missing, setMissing] = useState<string | null>(null);
  const join = () => {
    const tidy = name.trim();
    setMissing(tidy.length < 2 ? t.needName : null);
    if (tidy.length >= 2) void act("join", async () => { await post(account, `/v1/circles/${circle.id}/join`, { name: tidy }); router.push(`/online/circle/${circle.id}`); });
  };
  return (
    <Card>
      <Txt variant="strong">{circle.name}</Txt>
      <Txt>{circle.about}</Txt>
      {open ? (
        <>
          <Txt variant="strong">{t.rules}</Txt>
          <Txt>{circle.rules}</Txt>
          <Field label={t.name} hint={t.nameHint} value={name} onChangeText={setName} error={missing} maxLength={40} />
          <Trouble problem={problem} onSignIn={signInAgain} />
          <Button label={t.joinAction} busy={busy !== null} onPress={join} />
          <Button kind="quiet" label={copy.common.cancel} onPress={() => setOpen(false)} />
        </>
      ) : <Button kind="secondary" label={t.join} accessibilityLabel={`${t.join}: ${circle.name}`} onPress={() => setOpen(true)} />}
    </Card>
  );
}
