import { approvePhone, type Pairing, pairingFromCode } from "@herpages/vault-backup";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Platform, View } from "react-native";
import { accountFor, accountProblem } from "@/account/account";
import { Scanner } from "@/account/scanner";
import { canHaveAccount } from "@/account/settings";
import { copy } from "@/copy";
import { Button, Dialog, Notice, Screen, Txt } from "@/ui/kit";
import { useStore, useVault } from "@/vault/vault-provider";

const t = copy.addPhone;

/** On a phone that is already trusted: reads the code on the new one and passes the key on. */
export default function AddPhone() {
  const router = useRouter();
  const { persona, age } = useVault();
  const { store, run } = useStore();
  const [looking, setLooking] = useState(false);
  const [found, setFound] = useState<Pairing | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "warning" | "danger"; text: string; settings?: boolean } | null>(null);

  const onCode = useCallback((text: string) => {
    const pairing = pairingFromCode(text);
    if (!pairing) return setNotice({ tone: "warning", text: t.notOurs });
    setNotice(null);
    setLooking(false);
    setFound(pairing);
  }, []);
  const onProblem = useCallback((problem: "denied" | "none") => {
    setLooking(false);
    setNotice({ tone: "warning", text: problem === "denied" ? t.denied : t.noCamera, settings: problem === "denied" });
  }, []);
  const approve = async () => {
    if (!found || !store) return;
    setBusy(true);
    try {
      await run(async (s) => approvePhone(s, found, await accountFor(s).service()));
      setNotice({ tone: "success", text: t.done });
    } catch (error) {
      const { code, message } = accountProblem(error);
      setNotice({ tone: "danger", text: code === "FORBIDDEN" || code === "VALIDATION_ERROR" ? t.refused : message });
    }
    setBusy(false);
    setFound(null);
  };

  if (!canHaveAccount(persona !== null, age)) return <Screen back title={t.title}><Txt>{copy.privacy.backupOff}</Txt></Screen>;
  return (
    <Screen back title={t.title}>
      {notice ? (
        <Notice tone={notice.tone} action={notice.settings && Platform.OS !== "web" ? <Button kind="secondary" label={t.settings} onPress={() => void Linking.openSettings()} /> : undefined}>{notice.text}</Notice>
      ) : null}
      {looking ? (
        <>
          <Txt live>{t.looking}</Txt>
          <Scanner label={t.camera} onCode={onCode} onProblem={onProblem} />
          <Button kind="quiet" label={copy.common.cancel} onPress={() => { setLooking(false); setNotice(null); }} />
        </>
      ) : notice?.tone === "success" ? (
        <Button label={copy.common.done} onPress={() => router.back()} />
      ) : (
        <>
          <View style={{ gap: 8 }}>{t.steps.map((step, i) => <Txt key={step}>{`${i + 1}. ${step}`}</Txt>)}</View>
          <Txt tone="mutedText">{t.why}</Txt>
          <Button label={notice ? t.again : t.start} onPress={() => { setNotice(null); setLooking(true); }} />
        </>
      )}
      <Dialog open={found !== null} title={t.askTitle} body={t.ask} confirm={t.approve} busy={busy} onClose={() => setFound(null)} onConfirm={() => void approve()} />
    </Screen>
  );
}
