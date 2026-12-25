import { copy } from "@/copy";
import { CopyForm } from "@/ui/copy-form";
import { Notice, Screen, Txt } from "@/ui/kit";
import { useVault } from "@/vault/vault-provider";

export default function OpenCopy() {
  const t = copy.openCopy;
  const { restore, storageKind } = useVault();
  return (
    <Screen back title={t.title}>
      <Txt>{t.body}</Txt>
      {storageKind === "demo_memory" ? <Notice tone="warning">{copy.setup.storageDemo}</Notice> : null}
      <CopyForm action={t.open} busyLabel={t.opening} onSubmit={async (lines, words) => void (await restore(lines, words))} />
    </Screen>
  );
}
