import type { CapabilityName, ConsentPurpose } from "@herpages/contracts";
import type { Account, Standing } from "@herpages/vault-backup";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { accountFor, noticeFingerprint } from "@/account/account";
import { canHaveAccount } from "@/account/settings";
import { SignInForm } from "@/account/sign-in-form";
import { copy } from "@/copy";
import { Button, Dialog, Loading, Notice, Screen, Txt } from "@/ui/kit";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";
import { Trouble, useCommand, useRemote } from "./requests";

const t = copy.online;

export interface Allowed {
  account: Account;
  standing: Standing;
  /** The words on this screen are the ones the service has on file. */
  noticeOk: boolean;
  reload: () => Promise<void>;
  signInAgain: () => void;
}

interface PermissionProps {
  title: string;
  purpose: ConsentPurpose;
  /** Null where being a confirmed adult is all it takes. The service decides again on every request. */
  capability: CapabilityName | null;
  notice: readonly string[];
  /** What ends with her agreement. She can take it back even while the switch is off. */
  stopBody?: string;
  children: (allowed: Allowed) => ReactNode;
}

/** Everything that has to be true before a screen of the service may open: an account, a confirmed adult, a switch that is on. */
export function Permission(props: PermissionProps) {
  const { persona, age } = useVault();
  const { store, run } = useStore();
  const [askAgain, setAskAgain] = useState(false);
  const record = useVaultData(async (s) => ({ of: await accountFor(s).record() }), "online");
  if (!canHaveAccount(persona !== null, age)) return <Screen back title={props.title}><Txt>{t.notHere}</Txt></Screen>;
  if (!store || !record) return <Screen back title={props.title}><Loading /></Screen>;
  const account = accountFor(store);
  if (record.of?.tokens && !askAgain) return <Checked {...props} account={account} signInAgain={() => setAskAgain(true)} />;
  return (
    <Screen title={props.title} {...(askAgain ? { onBack: () => setAskAgain(false) } : { back: true })}>
      <Txt>{t.signInWhy}</Txt>
      <SignInForm account={account} known={record.of?.email} onDone={() => { setAskAgain(false); void run(async () => undefined); }} />
    </Screen>
  );
}

function Checked({ title, purpose, capability, notice, stopBody, children, account, signInAgain }: PermissionProps & { account: Account; signInAgain: () => void }) {
  const { data, problem, reload } = useRemote(async () => {
    const standing = await account.standing(purpose);
    return { standing, noticeOk: standing.notice?.text_sha256 === (await noticeFingerprint(notice)) };
  });
  if (!data) return <Screen back title={title}>{problem ? <Trouble problem={problem} onSignIn={signInAgain} onRetry={() => void reload()} /> : <Loading />}</Screen>;
  const { standing, noticeOk } = data;
  if (standing.me.assurance_status !== "adult") return <Screen back title={title}><Txt>{t.needsAdult}</Txt></Screen>;
  const allowed = { account, standing, noticeOk, reload, signInAgain };
  if (capability && !standing.capabilities.includes(capability)) {
    return <Screen back title={title}><Txt>{t.notOpen}</Txt>{stopBody ? <StopUsing allowed={allowed} body={stopBody} /> : null}</Screen>;
  }
  return <>{children(allowed)}</>;
}

/** The words she agrees to, shown in full where she agrees. */
export function NoticeText({ notice }: { notice: readonly string[] }) {
  return (
    <>
      <Txt variant="heading">{t.before}</Txt>
      {notice.map((line) => <Txt key={line}>{line}</Txt>)}
      <Txt variant="small" tone="mutedText">{t.draftNotice}</Txt>
    </>
  );
}

export function AgreeFirst({ allowed, purpose, notice }: { allowed: Allowed; purpose: PermissionProps["purpose"]; notice: readonly string[] }) {
  const { act, busy, problem } = useCommand(allowed.reload);
  return (
    <View style={{ gap: 12 }}>
      <NoticeText notice={notice} />
      <Trouble problem={problem} onSignIn={allowed.signInAgain} />
      {allowed.noticeOk ? (
        <Button label={t.agree} busy={busy !== null} onPress={() => void act("agree", () => allowed.account.agree(purpose, allowed.standing))} />
      ) : <Notice tone="warning">{t.updateFirst}</Notice>}
    </View>
  );
}

/** Taking an agreement back is as near as giving it. */
export function StopUsing({ allowed, body }: { allowed: Allowed; body: string }) {
  const { act, busy, problem } = useCommand(allowed.reload);
  const [asking, setAsking] = useState(false);
  const { consentId } = allowed.standing;
  if (!consentId) return null;
  return (
    <View style={{ gap: 12 }}>
      <Trouble problem={problem} onSignIn={allowed.signInAgain} />
      <Button kind="danger" label={t.stop} busy={busy !== null} onPress={() => setAsking(true)} />
      <Dialog open={asking} danger title={t.stopTitle} body={body} confirm={t.stop} onClose={() => setAsking(false)}
        onConfirm={() => { setAsking(false); void act("stop", () => allowed.account.withdraw(consentId)); }} />
    </View>
  );
}
