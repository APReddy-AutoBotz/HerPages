import { useRouter } from "expo-router";
import { useDeferredValue, useState } from "react";
import { View } from "react-native";
import type { Page } from "@herpages/vault-core";
import { copy, monthAndYear } from "@/copy";
import { Button, Chip, ChipRow, Empty, Field, Loading, Screen, Txt } from "@/ui/kit";
import { PageEdges } from "@/ui/book";
import { PageEntry } from "@/ui/page-sheet";
import { useVaultData } from "@/vault/vault-provider";

const PAGE_SIZE = 30;
const BOOK_LIMIT = 200;

function byMonth(pages: Page[]): [string, Page[]][] {
  const groups = new Map<string, Page[]>();
  for (const page of pages) {
    const month = page.occurredOn.slice(0, 7);
    groups.set(month, [...(groups.get(month) ?? []), page]);
  }
  return [...groups];
}

export default function MyPages() {
  const t = copy.pages;
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const query = useDeferredValue(typed);
  const [milestonesOnly, setMilestonesOnly] = useState(false);
  const [tag, setTag] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const filter = { query, milestonesOnly, ...(tag ? { tag } : {}) };
  const data = useVaultData(
    async (store) => ({ pages: await store.listPages({ ...filter, limit }), book: await store.listPages({ limit: BOOK_LIMIT }), total: await store.countPages(filter), everything: await store.countPages(), tags: await store.listTags() }),
    JSON.stringify([filter, limit]),
  );
  // Keep the last results on screen while the next search runs, so typing doesn't flicker.
  const [shown, setShown] = useState(data);
  if (data && data !== shown) setShown(data);
  const filtering = Boolean(typed.trim() || milestonesOnly || tag);
  const clear = () => {
    setTyped("");
    setMilestonesOnly(false);
    setTag(null);
  };

  return (
    <Screen
      tab
      marble={{ space: 70 }}
      cover={
        <>
          <Txt variant="display" tone="onCover">{t.title}</Txt>
          <Txt tone="onCover" live>{shown && shown.everything > 0 ? t.count(shown.total) : " "}</Txt>
        </>
      }
      underCover={shown ? <PageEdges pages={[...shown.book].reverse()} total={shown.everything} onOpen={(id) => router.push(`/page/${id}`)} /> : undefined}
      footer={shown && shown.everything > 0 ? <Button icon="pen" label={t.add} onPress={() => router.push("/page/new")} /> : undefined}
    >
      {!shown ? <Loading /> : shown.everything === 0 ? (
        <Empty title={t.empty} body={t.emptyBody}><Button icon="pen" label={t.add} onPress={() => router.push("/page/new")} style={{ alignSelf: "flex-start" }} /></Empty>
      ) : (
        <>
          <Field search label={t.search} value={typed} onChangeText={setTyped} inputMode="search" />
          <ChipRow label={t.title}>
            <Chip label={t.milestones} selected={milestonesOnly} onPress={() => setMilestonesOnly(!milestonesOnly)} />
            {shown.tags.slice(0, 8).map((item) => <Chip key={item.tag} label={item.tag} selected={tag === item.tag} onPress={() => setTag(tag === item.tag ? null : item.tag)} />)}
          </ChipRow>
          {shown.total === 0 ? <Empty title={t.noMatch} body={t.noMatchBody} /> : null}
          {filtering ? <Button kind="secondary" label={t.clear} onPress={clear} /> : null}
          {byMonth(shown.pages).map(([month, pages]) => (
            <View key={month} style={{ marginTop: 8 }}>
              <Txt variant="heading">{monthAndYear(month)}</Txt>
              {pages.map((page) => <PageEntry key={page.id} page={page} onPress={() => router.push(`/page/${page.id}`)} />)}
            </View>
          ))}
          {shown.total > shown.pages.length ? <Button kind="secondary" label={t.more} onPress={() => setLimit(limit + PAGE_SIZE)} /> : null}
        </>
      )}
    </Screen>
  );
}
