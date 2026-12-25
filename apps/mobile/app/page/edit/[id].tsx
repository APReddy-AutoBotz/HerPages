import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { copy } from "@/copy";
import { PageEditor } from "@/features/page-editor";
import { Empty, Loading, Screen } from "@/ui/kit";
import type { Page } from "@herpages/vault-core";
import { useVaultData } from "@/vault/vault-provider";

export default function EditPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const loaded = useVaultData((store) => store.getPage(id), id);
  // The version first opened is the one being edited, so a later change is noticed on save.
  const [page, setPage] = useState<Page | null>(null);
  if (loaded && !page) setPage(loaded);
  if (page) return <PageEditor key={page.id} page={page} />;
  return <Screen back>{loaded === undefined ? <Loading /> : <Empty title={copy.page.missing} body="" />}</Screen>;
}
