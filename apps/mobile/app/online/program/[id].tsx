import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy } from "@/copy";
import { type Allowed, NoticeText, Permission } from "@/online/permission";
import { ageText, answersOf, type Application, askable, type Program } from "@/online/programs";
import { get, post, Trouble, useCommand, useRemote } from "@/online/requests";
import { Button, Card, Empty, Field, Loading, Notice, Screen, Txt } from "@/ui/kit";

const t = copy.online.programs;
const LONG = ["statement", "support_needed"];

export default function ProgramScreen() {
  return <Permission title={t.title} purpose="program_application" capability={null} notice={t.notice}>{(allowed) => <Apply {...allowed} />}</Permission>;
}

function Apply({ account, standing, noticeOk, signInAgain }: Allowed) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, problem, reload } = useRemote(async () => {
    const [programs, applications] = await Promise.all([get<{ items: Program[] }>(account, "/v1/programs"), get<{ items: Application[] }>(account, "/v1/applications")]);
    return { program: programs.items.find((p) => p.id === id && p.state === "open") ?? null, applied: applications.items.some((a) => a.program_id === id && a.state !== "withdrawn") };
  });
  const { act, busy, problem: failed, done } = useCommand(reload);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<{ form?: string; email?: string }>({});
  const [checking, setChecking] = useState(false);

  if (!data) return <Screen back title={t.title}>{problem ? <Trouble problem={problem} onSignIn={signInAgain} onRetry={() => void reload()} /> : <Loading />}</Screen>;
  const { program, applied } = data;
  if (done) return <Screen key="done" back title={program?.title ?? t.title}><Notice tone="success">{done}</Notice><Button label={t.yours} onPress={() => router.dismissTo("/online/programs")} /></Screen>;
  if (!program) return <Screen back><Empty title={t.missing} body="" /></Screen>;
  if (applied) return <Screen back title={program.title}><Txt>{t.already}</Txt></Screen>;

  const answers = answersOf(program, typed);
  const review = () => {
    const email = answers.contact_email;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErrors({ email: t.badEmail });
    if (Object.keys(answers).length === 0) return setErrors({ form: t.needOne });
    setErrors({});
    setChecking(true);
  };

  if (checking) {
    return (
      <Screen key="review" title={t.reviewTitle} onBack={() => setChecking(false)}>
        <Txt>{t.goesTo(program.organizer)}</Txt>
        <Card>
          {Object.entries(answers).map(([name, text]) => (
            <View key={name} style={{ gap: 2 }}>
              <Txt variant="small" tone="mutedText">{t.fields[name]}</Txt>
              <Txt>{text}</Txt>
            </View>
          ))}
        </Card>
        <Txt>{t.keeps(program.retention_days)}</Txt>
        <NoticeText notice={t.notice} />
        <Trouble problem={failed} onSignIn={signInAgain} />
        {noticeOk ? (
          <Button label={t.send} busy={busy !== null} onPress={() => void act("send", async () => {
            await account.agree("program_application", standing, program.id);
            await post(account, `/v1/programs/${program.id}/applications`, { applicant_id: standing.me.subject_id, answers });
            return t.done;
          })} />
        ) : <Notice tone="warning">{copy.online.updateFirst}</Notice>}
        <Button kind="secondary" label={t.change} onPress={() => setChecking(false)} />
      </Screen>
    );
  }

  const questions = askable(program);
  return (
    <Screen back title={program.title}>
      <Txt>{`${t.by(program.organizer)}. ${ageText(program)}. ${t.keeps(program.retention_days)}`}</Txt>
      {questions.length === 0 ? <Notice tone="warning">{t.noQuestions}</Notice> : (
        <>
          <View style={{ gap: 4 }}>
            <Txt variant="heading">{t.form}</Txt>
            <Txt tone="mutedText">{t.formHint}</Txt>
          </View>
          {questions.map((name) => (
            <Field key={name} label={t.fields[name]!} optional value={typed[name] ?? ""} onChangeText={(text) => setTyped((now) => ({ ...now, [name]: text }))} maxLength={LONG.includes(name) ? 4000 : 200}
              {...(LONG.includes(name) ? { multiline: true, minHeight: 130 } : {})}
              {...(name === "contact_email" ? { keyboardType: "email-address", autoCapitalize: "none", autoCorrect: false, error: errors.email ?? null } : {})} />
          ))}
          {errors.form ? <Notice tone="danger">{errors.form}</Notice> : null}
          <Button label={t.review} onPress={review} />
        </>
      )}
    </Screen>
  );
}
