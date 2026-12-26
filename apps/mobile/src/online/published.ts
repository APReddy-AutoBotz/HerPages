import { fetchPublished } from "@herpages/catalog";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { serviceSettings } from "@/account/settings";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

const FRESH_MS = 10 * 60_000;

type List = Parameters<typeof fetchPublished>[1];
interface Cached { at: string; open: boolean; items: unknown[] }
/** Undefined until the notebook has answered, null where nothing was ever fetched. */
export interface Published { live: boolean; kept: Cached | null | undefined; offline: boolean }

const fetching = new Map<List, Promise<Cached>>();
/** Two screens at once ask once. */
function fetchOnce(apiUrl: string, list: List): Promise<Cached> {
  const running = fetching.get(list) ?? fetchPublished(apiUrl, list, (url) => fetch(url))
    .then(({ open, items }) => ({ at: new Date().toISOString(), open, items }))
    .finally(() => fetching.delete(list));
  fetching.set(list, running);
  return running;
}

/** A public list, kept in the notebook so that it can be read without a connection. The request holds nothing about her. */
export function usePublished(list: List): Published {
  const { persona } = useVault();
  const { store, run } = useStore();
  const [offline, setOffline] = useState(false);
  const cache = `published_${list === "opportunities" ? "listings" : list}`;
  const live = serviceSettings !== null && persona === null;
  const kept = useVaultData(async (s) => ({ of: live ? await s.getMeta<Cached>(cache) : null }), `${cache}:${live}`);
  useFocusEffect(useCallback(() => {
    if (!live || !store || !serviceSettings) return;
    const { apiUrl } = serviceSettings;
    void (async () => {
      const known = await store.getMeta<Cached>(cache);
      if (known && Date.now() - Date.parse(known.at) < FRESH_MS) return;
      try {
        const next = await fetchOnce(apiUrl, list);
        await run((s) => s.setMeta(cache, next));
        setOffline(false);
      } catch {
        // Offline, or locked in the meantime. Either way the last list stays.
        setOffline(true);
      }
    })().catch(() => undefined);
  }, [live, store, run, cache, list]));
  return { live, kept: kept && (kept.of ?? null), offline };
}
