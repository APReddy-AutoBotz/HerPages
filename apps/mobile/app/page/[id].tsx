import { storageLabels } from "@herpages/domain";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy, longDate } from "@/copy";
import { PagePhotos } from "@/features/page-photos";
import { Button, Dialog, Empty, Loading, Notice, Screen, Txt } from "@/ui/kit";
import { RuledSheet, StorageChip } from "@/ui/page-sheet";
import { useStore, useVaultData } from "@/vault/vault-provider";

export default function PageView() {
  const t = copy.page;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { run } = useStore();
  const page = useVaultData((store) => store.getPage(id), id);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!page) return <Screen back>{page === undefined ? <Loading /> : <Empty title={t.missing} body="" />}</Screen>;

  const remove = async () => {
    try {
      await run((_, vault) => vault.photos.removePage(id));
      setAsking(false);
      if (router.canGoBack()) router.back();
      else router.replace("/pages");
    } catch {
      setAsking(false);
      setFailed(true);
    }
  };

  return (
    <Screen back>
      {failed ? <Notice tone="danger">{copy.common.somethingFailed}</Notice> : null}
      <RuledSheet lines={0} ribbon={page.isMilestone}>
        <Txt variant="small" tone="mutedText">{longDate(page.occurredOn)}</Txt>
        <Txt variant="title" style={{ paddingRight: page.isMilestone ? 44 : 0 }}>{page.title || copy.pages.untitled}</Txt>
        {page.body ? <Txt selectable>{page.body}</Txt> : null}
      </RuledSheet>
      <PagePhotos pageId={page.id} />
      <View style={{ gap: 8, marginTop: 8 }}>
        {page.isMilestone ? <Txt variant="small">{copy.pages.milestone}</Txt> : null}
        {page.tags.length > 0 ? <Txt variant="small">{`${copy.editor.tags}: ${page.tags.join(", ")}`}</Txt> : null}
        <Txt variant="small" tone="mutedText">{`${t.edited} ${longDate(page.updatedAt)}`}</Txt>
        {storageLabels({ save: "saved", backup: "off" }).map((label) => <StorageChip key={label} label={label} />)}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Button style={{ flexGrow: 1 }} label={copy.common.edit} onPress={() => router.push(`/page/edit/${page.id}`)} />
        <Button style={{ flexGrow: 1 }} kind="danger" label={copy.common.delete} onPress={() => setAsking(true)} />
      </View>
      <Dialog open={asking} danger title={t.deleteTitle} body={t.deleteBody} confirm={copy.common.delete} onClose={() => setAsking(false)} onConfirm={() => void remove()} />
    </Screen>
  );
}
