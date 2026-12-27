import { type Href, useRouter } from "expo-router";
import { View } from "react-native";
import { copy, dayOf } from "@/copy";
import { type Allowed, Permission } from "@/online/permission";
import { get, Trouble, useRemote } from "@/online/requests";
import { Button, Card, Loading, Screen, Txt } from "@/ui/kit";

const t = copy.online.agreements;

interface Receipt { receipt_id: string; subject_id: string; purpose: string; notice_version: string; granted_at: string; withdrawn_at: string | null; state: string }
interface Erasing { request_id: string; scope: string; state: string; requested_at: string }

/** Ending one often has consequences of its own, so it happens where those are explained. */
const WHERE: Record<string, Href> = {
  encrypted_backup: "/account", program_application: "/online/programs", adult_community: "/online/circles", adult_ai_selected: "/online/helper", adult_safety_session: "/online/check-ins",
};

export default function Agreements() {
  return <Permission title={t.title} purpose="service_account" capability={null} notice={[]}>{(allowed) => <Loaded {...allowed} />}</Permission>;
}

function Loaded({ account, standing, signInAgain }: Allowed) {
  const router = useRouter();
  const { data, problem, reload } = useRemote(async () => {
    const [receipts, erasing] = await Promise.all([get<{ items: Receipt[] }>(account, "/v1/consents"), get<{ items: Erasing[] }>(account, "/v1/privacy/deletions")]);
    return { running: receipts.items.filter((r) => r.state === "active"), past: receipts.items.filter((r) => r.state !== "active"), erasing: erasing.items };
  });
  return (
    <Screen back title={t.title}>
      <Txt>{t.intro}</Txt>
      <Trouble problem={problem} onSignIn={signInAgain} onRetry={() => void reload()} />
      {!data ? (problem ? null : <Loading />) : (
        <>
          {data.running.length === 0 ? <Txt tone="mutedText">{t.none}</Txt> : null}
          {data.running.map((r) => {
            const forChild = r.subject_id !== standing.me.subject_id;
            const where = forChild ? "/family" : WHERE[r.purpose];
            const purpose = forChild ? t.forChild(t.purposes[r.purpose] ?? r.purpose) : t.purposes[r.purpose] ?? r.purpose;
            return (
              <Card key={r.receipt_id}>
                <Txt variant="strong">{purpose}</Txt>
                <Txt variant="small" tone="mutedText">{t.since(dayOf(r.granted_at), r.notice_version)}</Txt>
                {where ? <Button kind="secondary" label={t.where} accessibilityLabel={`${t.where}: ${purpose}`} onPress={() => router.push(where)} /> : null}
              </Card>
            );
          })}
          <Lines title={t.erasing} none={t.noErasing} lines={data.erasing.map((e) => [e.request_id, t.scopes[e.scope] ?? e.scope, t.asked(t.erasingStates[e.state] ?? e.state, dayOf(e.requested_at))])} />
          {data.past.length > 0 ? <Lines title={t.past} lines={data.past.map((r) => [r.receipt_id, t.purposes[r.purpose] ?? r.purpose, t.ended(dayOf(r.granted_at), dayOf(r.withdrawn_at ?? r.granted_at))])} /> : null}
        </>
      )}
    </Screen>
  );
}

function Lines({ title, none, lines }: { title: string; none?: string; lines: [id: string, what: string, detail: string][] }) {
  return (
    <View style={{ gap: 12 }}>
      <Txt variant="heading">{title}</Txt>
      {lines.length === 0 && none ? <Txt tone="mutedText">{none}</Txt> : null}
      {lines.map(([id, what, detail]) => (
        <View key={id}>
          <Txt variant="strong">{what}</Txt>
          <Txt variant="small" tone="mutedText">{detail}</Txt>
        </View>
      ))}
    </View>
  );
}
