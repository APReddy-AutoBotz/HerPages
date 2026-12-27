import { useRouter } from "expo-router";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { copy } from "@/copy";
import { Button, Card, Group, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { FirstPlant, useFirstStanding } from "@/ui/plant";
import { useVault } from "@/vault/vault-provider";

export default function Unlock() {
  const router = useRouter();
  const { unlock, opensForAnyone } = useVault();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const tryUnlock = async () => {
    setState("busy");
    if (!(await unlock())) setState("failed");
  };
  const { width, height } = useWindowDimensions();
  const room = { width: Math.min(340, width - 40), height: Math.round(Math.max(220, Math.min(400, height * 0.44))) };
  return (
    <Screen plant={<FirstPlant {...room} />} stand={useFirstStanding(room.width, room.height)}>
      <Card style={{ gap: 16 }}>
        <Txt variant="hersTitle">{opensForAnyone ? copy.unlock.closedTitle : copy.unlock.title}</Txt>
        {/* Without a screen lock nothing is locked. The screen says what is true and how to change it. */}
        {opensForAnyone ? <Notice tone="warning">{copy.unlock.noPhoneLock}</Notice> : null}
        {state === "failed" ? <Notice tone="info">{copy.unlock.failed}</Notice> : null}
        <Button label={opensForAnyone ? copy.unlock.open : copy.unlock.action} icon={opensForAnyone ? undefined : "lock"} busy={state === "busy"} onPress={() => void tryUnlock()} />
      </Card>
      <Group><RowLink icon="phone" label={copy.welcome.help} onPress={() => router.push("/help-now")} /></Group>
    </Screen>
  );
}
