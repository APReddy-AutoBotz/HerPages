import type { Account } from "@herpages/vault-backup";
import { ageOn, civilDateOf } from "@herpages/domain";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { accountFor } from "@/account/account";
import { copy } from "@/copy";
import { type ChildHere, readChildren, subjectOf, useFamily } from "@/family/family";
import { post, Trouble, useCommand } from "@/online/requests";
import { Button, Card, Group, Loading, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

const t = copy.family;

/** The children on this phone come first, because they need no connection. */
export default function Family() {
  const router = useRouter();
  const { accountAllowed } = useVault();
  const { store } = useStore();
  const data = useVaultData(async (own) => ({ children: await readChildren(own), signedIn: Boolean((await accountFor(own).record())?.tokens) }), "family");
  if (!accountAllowed) return <Screen back title={t.title}><Txt>{t.notHere}</Txt></Screen>;
  if (!store || !data) return <Screen back title={t.title}><Loading /></Screen>;
  const stateOf = (child: ChildHere) => {
    if (child.grown) return t.states.grown;
    return t.ageAndState(ageOn(child.birthDate, civilDateOf(new Date())) ?? 0, child.closed ? t.states.closed : child.here ? t.states.here : t.states.away);
  };
  return (
    <Screen back title={t.title}>
      <Txt>{t.intro}</Txt>
      {data.children.length > 0 ? (
        <Group>{data.children.map((child) => <RowLink key={child.id} icon="heart" label={child.name} detail={stateOf(child)} onPress={() => router.push(`/family/${child.id}`)} />)}</Group>
      ) : null}
      {data.signedIn ? <Requests account={accountFor(store)} known={data.children.map((child) => child.id)} /> : (
        <Card>
          <Txt>{t.needsAccount}</Txt>
          <Button kind="secondary" label={t.toAccount} onPress={() => router.push("/account")} />
        </Card>
      )}
    </Screen>
  );
}

function Requests({ account, known }: { account: Account; known: string[] }) {
  const router = useRouter();
  const { data, problem, reload } = useFamily(account);
  const { act, busy, problem: failed, done } = useCommand(reload);
  const trouble = <Trouble problem={failed ?? problem} onSignIn={() => router.push("/account")} onRetry={failed ? undefined : () => void reload()} />;
  if (!data) return problem ? trouble : <Loading />;
  if (!data.adult) return <Txt>{copy.online.needsAdult}</Txt>;
  const waiting = data.children.find((c) => c.state === "assurance_pending" || c.state === "proposed");
  const ready = data.children.filter((c) => c.state === "active" && !known.includes(subjectOf(c)));
  return (
    <View style={{ gap: 16 }}>
      {trouble}
      {done ? <Notice tone="success">{done}</Notice> : null}
      {ready.length > 0 ? (
        <Group>{ready.map((c) => <RowLink key={c.relationshipId} icon="check" label={t.confirmed} detail={t.confirmedHint} onPress={() => router.push(`/family/${subjectOf(c)}`)} />)}</Group>
      ) : null}
      {waiting ? (
        <Card>
          <Txt>{t.waiting}</Txt>
          <Button kind="secondary" label={t.takeBack} busy={busy === "back"} onPress={() => void act("back", async () => {
            await post(account, `/v1/relationships/${waiting.relationshipId}/suspend`, { permanently: true });
            return t.tookBack;
          })} />
        </Card>
      ) : data.open ? (
        <Card>
          <Txt>{t.askBody}</Txt>
          <Button label={t.ask} busy={busy === "ask"} onPress={() => void act("ask", async () => { await post(account, "/v1/relationships"); })} />
        </Card>
      ) : <Txt>{t.closed}</Txt>}
    </View>
  );
}
