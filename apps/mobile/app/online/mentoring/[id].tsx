import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy, longDate } from "@/copy";
import { WithOthers } from "@/online/circles";
import type { Mentor, MentorProgram, Offer } from "@/online/mentoring";
import type { Allowed } from "@/online/permission";
import { get, post, Trouble, useCommand, useRemote } from "@/online/requests";
import { Button, Card, Chip, ChipRow, Dialog, Empty, Field, Loading, Notice, Screen, Txt } from "@/ui/kit";

const t = copy.online.mentoring;
const c = copy.online.circles;

export default function MentorProgramScreen() {
  return <WithOthers mentoring title={t.title}>{(allowed) => <Loaded {...allowed} />}</WithOthers>;
}

function Loaded({ account, signInAgain }: Allowed) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, problem, reload } = useRemote(async () => {
    const program = (await get<{ items: MentorProgram[] }>(account, "/v1/mentor-programs")).items.find((p) => p.id === id && p.state === "open") ?? null;
    if (!program) return { program, mentors: [], offer: null };
    const [mentors, offers] = await Promise.all([get<{ items: Mentor[] }>(account, `/v1/mentor-programs/${id}/mentors`), get<{ items: Offer[] }>(account, "/v1/mentors")]);
    const offer = offers.items.find((o) => o.program_id === id && o.yours) ?? null;
    return { program, mentors: mentors.items.filter((m) => m.id !== offer?.id), offer };
  });
  const { act, busy, problem: failed, done } = useCommand(reload);
  const [asked, setAsked] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [missing, setMissing] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  if (!data) return <Screen back title={t.title}>{problem ? <Trouble problem={problem} onSignIn={signInAgain} onRetry={() => void reload()} /> : <Loading />}</Screen>;
  const { program, mentors, offer } = data;
  if (!program) return <Screen back><Empty title={copy.online.programs.missing} body="" /></Screen>;

  const ask = (mentor: Mentor) => {
    const tidy = name.trim();
    setMissing(tidy.length < 2 ? c.needName : null);
    if (tidy.length < 2) return;
    void act("ask", async () => {
      await post(account, `/v1/mentors/${mentor.id}/requests`, { name: tidy });
      setAsked(null);
      return t.askDone;
    }, { VALIDATION_ERROR: c.nameRefused, CONFLICT: t.askRefused });
  };
  return (
    <Screen back title={program.title}>
      <Txt tone="mutedText">{`${copy.online.programs.by(program.organizer)}. ${t.weeks(program.weeks)}.`}</Txt>
      <Trouble problem={failed ?? problem} onSignIn={signInAgain} onRetry={failed ? undefined : () => void reload()} />
      {done ? <Notice tone="success">{done}</Notice> : null}
      <View style={{ gap: 6 }}><Txt variant="heading">{t.about}</Txt><Txt>{program.scope}</Txt></View>
      <View style={{ gap: 6 }}><Txt variant="heading">{t.boundaries}</Txt><Txt>{program.boundaries}</Txt></View>
      <View style={{ gap: 12 }}>
        <Txt variant="heading">{t.mentors}</Txt>
        {mentors.length === 0 ? <Txt tone="mutedText">{t.noMentors}</Txt> : null}
        {mentors.map((m) => (
          <Card key={m.id}>
            <Txt variant="strong">{m.alias}</Txt>
            <Txt>{m.offers}</Txt>
            <Txt variant="small" tone="mutedText">{t.checked(m.checked_by, (m.checks ?? []).map((check) => t.checkOn(t.checks[check.what] ?? check.what, longDate(check.on))).join(", "))}</Txt>
            {m.places_left < 1 ? <Txt tone="mutedText">{t.full}</Txt> : asked === m.id ? (
              <>
                <Field label={t.askName} hint={c.nameHint} value={name} onChangeText={setName} error={missing} maxLength={40} />
                <Button label={t.askSend} busy={busy === "ask"} onPress={() => ask(m)} />
                <Button kind="quiet" label={copy.common.cancel} onPress={() => setAsked(null)} />
              </>
            ) : <Button kind="secondary" label={t.ask(m.alias)} onPress={() => { setAsked(m.id); setMissing(null); }} />}
          </Card>
        ))}
      </View>
      {offer ? (
        <Card>
          <Txt variant="strong">{t.offerState[offer.state]}</Txt>
          <Txt>{`${offer.alias}. ${offer.offers}`}</Txt>
          {offer.state === "ended" ? null : <Button kind="danger" label={t.stopOffer} busy={busy === "stop"} onPress={() => setStopping(true)} />}
          <Dialog open={stopping} danger title={t.stopOfferTitle} body={t.stopOfferBody} confirm={t.stopOffer} onClose={() => setStopping(false)}
            onConfirm={() => { setStopping(false); void act("stop", () => post(account, `/v1/mentors/${offer.id}/end`)); }} />
        </Card>
      ) : (
        <OfferForm busy={busy === "offer"} onSend={(body) => void act("offer", async () => {
          await post(account, `/v1/mentor-programs/${id}/mentors`, body);
          return t.offerDone;
        }, { VALIDATION_ERROR: c.nameRefused, CONFLICT: t.offerRefused })} />
      )}
    </Screen>
  );
}

function OfferForm({ busy, onSend }: { busy: boolean; onSend: (offer: { name: string; offers: string; places: number }) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [offers, setOffers] = useState("");
  const [places, setPlaces] = useState(1);
  const [errors, setErrors] = useState<{ name?: string; offers?: string }>({});
  if (!open) return <Button kind="secondary" label={t.offer} onPress={() => setOpen(true)} />;
  const send = () => {
    const wrong = { ...(name.trim().length < 2 ? { name: c.needName } : {}), ...(offers.trim().length < 2 ? { offers: t.needOffer } : {}) };
    setErrors(wrong);
    if (Object.keys(wrong).length === 0) onSend({ name: name.trim(), offers: offers.trim(), places });
  };
  return (
    <Card>
      <Txt variant="heading">{t.offer}</Txt>
      <Field label={t.offerName} hint={c.nameHint} value={name} onChangeText={setName} error={errors.name ?? null} maxLength={40} />
      <Field label={t.offerText} hint={t.offerHint} value={offers} onChangeText={setOffers} error={errors.offers ?? null} multiline minHeight={96} maxLength={500} />
      <Txt variant="strong">{t.places}</Txt>
      <ChipRow radio label={t.places}>{[1, 2, 3, 5].map((n) => <Chip key={n} radio label={String(n)} selected={places === n} onPress={() => setPlaces(n)} />)}</ChipRow>
      <Button label={t.offerSend} busy={busy} onPress={send} />
      <Button kind="quiet" label={copy.common.cancel} onPress={() => setOpen(false)} />
    </Card>
  );
}
