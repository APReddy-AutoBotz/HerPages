import { type Account, type BackupService, createPairing, type KnownPhone, type Pairing, pairingToCode, receiveVaultKey } from "@herpages/vault-backup";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { copy, type Copy } from "@/copy";
import { Button, Loading, Notice, Txt } from "@/ui/kit";
import { usePrivateScreen } from "@/ui/private-screen";
import { QrCode } from "@/ui/qr-code";
import { deps } from "@/vault/vault-provider";
import { accountProblem } from "./account";

const LASTS_MS = 5 * 60_000, LOOK_EVERY_MS = 3000;

type Wait = (service: BackupService, deviceId: string, open: () => Promise<Uint8Array>) => Promise<Uint8Array | null>;

/** Her own other phone approves this one first. A connection that is gone for a moment is not worth a message while she waits. */
const untilApproved: Wait = async (service, deviceId, open) => {
  const phones = await service.call<{ items: KnownPhone[] }>({ method: "GET", path: "/v1/devices", signed: false }).catch(() => null);
  return phones?.items.find((phone) => phone.device_id === deviceId)?.state === "active" ? open() : null;
};
/** For a handover this phone is trusted already. A key sealed for a code that is too old is as good as none. */
export const untilHandedOver: Wait = (_, __, open) => open().catch(() => null);

interface PairingCodeProps { account: Account; vaultId: string; words?: Copy["openBackup"]["code"]; wait?: Wait; onKey: (rootKey: Uint8Array) => Promise<void> }

/** On the new phone: shows the code and waits until the trusted phone has passed the key on. */
export function PairingCode({ account, vaultId, words: t = copy.openBackup.code, wait = untilApproved, onKey }: PairingCodeProps) {
  usePrivateScreen();
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [state, setState] = useState<"waiting" | "opening" | "old">("waiting");
  const [problem, setProblem] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const done = useRef(onKey);
  done.current = onKey;

  useEffect(() => {
    let over = false, timer: ReturnType<typeof setTimeout> | undefined;
    const started = deps.now().getTime();
    const fail = (error: unknown) => {
      if (!over) setProblem(accountProblem(error).message);
    };
    setPairing(null);
    setProblem(null);
    setState("waiting");
    void (async () => {
      const deviceId = await account.registerPhone();
      const keys = (await account.record())!.phone!.keys;
      const mine = await createPairing(deviceId, keys, deps.aead);
      if (over) return;
      setPairing(mine);
      const look = async () => {
        if (over) return;
        if (deps.now().getTime() - started > LASTS_MS) return setState("old");
        const service = await account.service({ attempts: 1 });
        const rootKey = await wait(service, deviceId, () => receiveVaultKey(vaultId, mine, keys, service));
        if (over) return void rootKey?.fill(0);
        if (!rootKey) {
          timer = setTimeout(() => void look().catch(fail), LOOK_EVERY_MS);
          return;
        }
        setState("opening");
        try {
          await done.current(rootKey);
        } finally {
          rootKey.fill(0);
        }
      };
      await look();
    })().catch(fail);
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [account, vaultId, wait, round]);

  const again = <Button kind="secondary" label={t.again} onPress={() => setRound((n) => n + 1)} />;
  if (problem) return <Notice tone="danger" action={again}>{problem}</Notice>;
  if (state === "old") return <Notice tone="warning" action={again}>{t.old}</Notice>;
  if (!pairing) return <Loading />;
  if (state === "opening") return <><Txt live>{t.opening}</Txt><Loading /></>;
  return (
    <>
      <View style={{ gap: 8 }}>{t.steps.map((step, i) => <Txt key={step}>{`${i + 1}. ${step}`}</Txt>)}</View>
      <QrCode text={pairingToCode(pairing)} label={t.label} size={280} />
      <Txt live variant="strong">{t.waiting}</Txt>
      <Notice tone="info">{t.keep}</Notice>
    </>
  );
}
