import { useRouter } from "expo-router";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { copy } from "@/copy";
import { Button, Card, Group, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { FirstPlant } from "@/ui/plant";
import { useVault } from "@/vault/vault-provider";

export default function Unlock() {
  const router = useRouter();
  const { unlock } = useVault();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const tryUnlock = async () => {
    setState("busy");
    if (!(await unlock())) setState("failed");
  };
  const { width, height } = useWindowDimensions();
  return (
    <Screen rooted head={<View style={{ alignItems: "center" }}><FirstPlant width={Math.min(320, width - 40)} height={Math.max(200, Math.min(380, height * 0.42))} /></View>}>
      <Card style={{ gap: 16 }}>
        <Txt variant="hersTitle">{copy.unlock.title}</Txt>
        {state === "failed" ? <Notice tone="info">{copy.unlock.failed}</Notice> : null}
        <Button label={copy.unlock.action} icon="lock" busy={state === "busy"} onPress={() => void tryUnlock()} />
      </Card>
      <Group><RowLink icon="phone" label={copy.welcome.help} onPress={() => router.push("/help-now")} /></Group>
    </Screen>
  );
}
