import { useRouter } from "expo-router";
import { useState } from "react";
import { copy } from "@/copy";
import { Button, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { RuledSheet } from "@/ui/page-sheet";
import { useVault } from "@/vault/vault-provider";

export default function Unlock() {
  const router = useRouter();
  const { unlock } = useVault();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const tryUnlock = async () => {
    setState("busy");
    if (!(await unlock())) setState("failed");
  };
  return (
    <Screen>
      <RuledSheet lines={3}>
        <Txt variant="title" style={{ paddingRight: 48 }}>{copy.unlock.title}</Txt>
      </RuledSheet>
      {state === "failed" ? <Notice tone="info">{copy.unlock.failed}</Notice> : null}
      <Button label={copy.unlock.action} icon="lock" busy={state === "busy"} onPress={() => void tryUnlock()} />
      <RowLink icon="phone" label={copy.welcome.help} onPress={() => router.push("/help-now")} />
    </Screen>
  );
}
