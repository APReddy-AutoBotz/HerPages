import { storageLabels } from "@herpages/domain";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy, longDate } from "@/copy";
import { PagePhotos } from "@/features/page-photos";
import { Button, Dialog, Empty, Loading, Notice, Screen, Txt } from "@/ui/kit";
import { Flower } from "@/ui/plant";
import { StorageChip } from "@/ui/page-sheet";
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
    <Screen back paper>
      {failed ? <Notice tone="danger">{copy.common.somethingFailed}</Notice> : null}
      <View style={{ gap: 14 }}>
        <Txt variant="small" tone="mutedText">{longDate(page.occurredOn)}</Txt>
        <Txt variant="hersTitle">{page.title || copy.pages.untitled}</Txt>
        {page.body ? <Txt selectable variant="hersBody">{page.body}</Txt> : null}
      </View>
      <PagePhotos pageId={page.id} />
      <View style={{ gap: 8, marginTop: 8 }}>
        {page.isMilestone ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Flower size={34} />
            <Txt variant="strong">{copy.pages.milestone}</Txt>
          </View>
        ) : null}
        {page.tags.length > 0 ? <Txt variant="small">{`${copy.editor.tags}: ${page.tags.join(", ")}`}</Txt> : null}
        <Txt variant="small" tone="mutedText">{`${t.edited} ${longDate(page.updatedAt)}`}</Txt>
        {storageLabels({ save: "saved", backup: "off" }).map((label) => <StorageChip key={label} label={label} />)}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Button style={{ flexGrow: 1 }} icon="pen" label={copy.common.edit} onPress={() => router.push(`/page/edit/${page.id}`)} />
        <Button style={{ flexGrow: 1 }} kind="danger" label={copy.common.delete} onPress={() => setAsking(true)} />
      </View>
      <Dialog open={asking} danger title={t.deleteTitle} body={t.deleteBody} confirm={copy.common.delete} onClose={() => setAsking(false)} onConfirm={() => void remove()} />
    </Screen>
  );
}
