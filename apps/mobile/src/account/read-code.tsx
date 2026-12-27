import { type Pairing, pairingFromCode } from "@herpages/vault-backup";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Platform, View } from "react-native";
import { copy, type Copy } from "@/copy";
import { Button, Dialog, Notice, Screen, Txt } from "@/ui/kit";
import { accountProblem } from "./account";
import { Scanner } from "./scanner";

/** Reads the code on another phone, asks once more, and then passes a vault key on to it. */
export function ReadCode({ words: t, onRead }: { words: Copy["addPhone"]; onRead: (pairing: Pairing) => Promise<void> }) {
  const router = useRouter();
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
  }, [t]);
  const onProblem = useCallback((problem: "denied" | "none") => {
    setLooking(false);
    setNotice({ tone: "warning", text: problem === "denied" ? t.denied : t.noCamera, settings: problem === "denied" });
  }, [t]);
  const approve = async () => {
    if (!found) return;
    setBusy(true);
    try {
      await onRead(found);
      setNotice({ tone: "success", text: t.done });
    } catch (error) {
      const { code, message } = accountProblem(error);
      setNotice({ tone: "danger", text: code === "FORBIDDEN" || code === "VALIDATION_ERROR" ? t.refused : message });
    }
    setBusy(false);
    setFound(null);
  };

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
