import { useState } from "react";
import { View } from "react-native";
import { copy, dayOf } from "@/copy";
import { CodeField, readCode, YourCode } from "@/online/people";
import { type Allowed, Permission } from "@/online/permission";
import { get, post, Trouble, useCommand, useRemote } from "@/online/requests";
import { Button, Card, Dialog, Loading, Notice, Screen, Txt } from "@/ui/kit";

const t = copy.online.plan;
const GIGABYTE = 1024 ** 3;

interface Seat { id: string; plan: string; in_use: boolean; offered: boolean; paid_until: string }
interface Plan {
  plan: string; backup_bytes: number; assistance_per_month: number; assistance_used: number; paid_until: string | null; grace_until: string | null;
  seat_id: string | null; always_included: string[]; offers: { id: string; plan: string }[]; paid_by_you: Seat[];
}

/** Paying changes limits only. Nothing here can show the payer anything about the person who uses the place. */
export default function PlanScreen() {
  return <Permission title={t.title} purpose="service_account" capability={null} notice={[]}>{(allowed) => <Loaded {...allowed} />}</Permission>;
}

function Loaded({ account, standing, signInAgain }: Allowed) {
  const { data: plan, problem, reload } = useRemote(() => get<Plan>(account, "/v1/plan"));
  const { act, busy, problem: failed, done } = useCommand(reload);
  const [leaving, setLeaving] = useState(false);
  if (!plan) return <Screen back title={t.title}>{problem ? <Trouble problem={problem} onSignIn={signInAgain} onRetry={() => void reload()} /> : <Loading />}</Screen>;

  const answer = (id: string, accept: boolean, said: string) => void act(id, async () => {
    await post(account, `/v1/plan/seats/${id}/answer`, { accept });
    return said;
  }, { CONFLICT: t.already, FORBIDDEN: t.taken });
  const seats = plan.paid_by_you.filter((seat) => seat.plan === "family_seat");
  return (
    <Screen back title={t.title}>
      <Trouble problem={failed ?? problem} onSignIn={signInAgain} onRetry={failed ? undefined : () => void reload()} />
      {done ? <Notice tone="success">{done}</Notice> : null}
      {plan.offers.map((offer) => (
        <Card key={offer.id} title={t.offers}>
          <Txt>{t.offer}</Txt>
          <Button label={t.accept} busy={busy === offer.id} onPress={() => answer(offer.id, true, t.accepted)} />
          <Button kind="secondary" label={t.decline} disabled={busy === offer.id} onPress={() => answer(offer.id, false, t.declined)} />
        </Card>
      ))}
      <Card title={t.names[plan.plan] ?? plan.plan}>
        <Txt>{t.room(Math.round(plan.backup_bytes / GIGABYTE))}</Txt>
        <Txt>{t.helper(plan.assistance_used, plan.assistance_per_month)}</Txt>
        {plan.grace_until ? <Notice tone="warning">{t.grace(dayOf(plan.grace_until))}</Notice> : plan.paid_until ? <Txt tone="mutedText">{t.paidUntil(dayOf(plan.paid_until))}</Txt> : null}
        {plan.seat_id ? <Button kind="danger" label={t.leave} busy={busy === plan.seat_id} onPress={() => setLeaving(true)} /> : null}
      </Card>
      <View style={{ gap: 6 }}>
        <Txt variant="heading">{t.always}</Txt>
        {plan.always_included.map((item) => <Txt key={item}>{t.included[item] ?? item}</Txt>)}
      </View>
      <Txt tone="mutedText">{t.buying}</Txt>
      {seats.length > 0 ? (
        <View style={{ gap: 12 }}>
          <Txt variant="heading">{t.paying}</Txt>
          {seats.map((seat) => (
            <SeatCard key={seat.id} seat={seat} busy={busy === seat.id} onOffer={(person) => act(seat.id, async () => {
              await post(account, `/v1/plan/seats/${seat.id}/offer`, { account_id: person });
              return t.sent;
            }, { VALIDATION_ERROR: copy.online.people.refused, FORBIDDEN: t.taken })} />
          ))}
        </View>
      ) : null}
      <YourCode id={standing.me.id} />
      <Dialog open={leaving} danger title={t.leaveTitle} body={t.leaveBody} confirm={t.leave} onClose={() => setLeaving(false)}
        onConfirm={() => { setLeaving(false); answer(plan.seat_id!, false, t.left); }} />
    </Screen>
  );
}

function SeatCard({ seat, busy, onOffer }: { seat: Seat; busy: boolean; onOffer: (person: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const offer = async () => {
    const person = readCode(code);
    setError(person ? undefined : copy.online.people.badCode);
    if (!person || !(await onOffer(person))) return;
    setCode("");
    setOpen(false);
  };
  return (
    <Card>
      <Txt variant="strong">{seat.in_use ? t.inUse : seat.offered ? t.offered : t.free}</Txt>
      <Txt variant="small" tone="mutedText">{t.paidUntil(dayOf(seat.paid_until))}</Txt>
      {seat.in_use ? null : open ? (
        <>
          <Txt>{t.codeBody}</Txt>
          <CodeField value={code} onChange={setCode} error={error} />
          <Button label={t.send} busy={busy} onPress={() => void offer()} />
          <Button kind="quiet" label={copy.common.cancel} onPress={() => setOpen(false)} />
        </>
      ) : <Button kind="secondary" label={seat.offered ? t.offerSomebodyElse : t.offerIt} onPress={() => setOpen(true)} />}
    </Card>
  );
}
