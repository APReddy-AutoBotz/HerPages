import { demoListings, fetchPublished, type Listing, publishedListing } from "@herpages/catalog";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { serviceSettings } from "@/account/settings";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

const CACHE = "published_listings";
const FRESH_MS = 10 * 60_000;

interface Cached {
  at: string;
  open: boolean;
  items: unknown[];
}
export interface Listings {
  /** Undefined until the notebook has answered. */
  listings: Listing[] | undefined;
  /** "demo" where the app has no service or shows a sample. */
  from: "demo" | "service";
  state: "ready" | "loading" | "offline" | "closed";
  /** When the list on this phone was fetched. */
  at: string | null;
}

let fetching: Promise<Cached> | null = null;
/** Two screens at once ask once. */
function fetchOnce(apiUrl: string): Promise<Cached> {
  fetching ??= fetchPublished(apiUrl, (url) => fetch(url))
    .then(({ open, items }) => ({ at: new Date().toISOString(), open, items }))
    .finally(() => { fetching = null; });
  return fetching;
}

/**
 * The published list, kept in the notebook so that it can be read without a connection. The
 * request holds nothing about her. Whether a listing is still open is worked out again on
 * this phone every time, so an old copy cannot keep a closed one open.
 */
export function useListings(): Listings {
  const { persona } = useVault();
  const { store, run } = useStore();
  const [now] = useState(() => new Date());
  const [offline, setOffline] = useState(false);
  const live = serviceSettings !== null && persona === null;
  const kept = useVaultData(async (s) => ({ of: live ? await s.getMeta<Cached>(CACHE) : null }), `listings:${live}`);
  useFocusEffect(useCallback(() => {
    if (!live || !store || !serviceSettings) return;
    const { apiUrl } = serviceSettings;
    void (async () => {
      const known = await store.getMeta<Cached>(CACHE);
      if (known && Date.now() - Date.parse(known.at) < FRESH_MS) return;
      try {
        const next = await fetchOnce(apiUrl);
        await run((s) => s.setMeta(CACHE, next));
        setOffline(false);
      } catch {
        // Offline, or locked in the meantime. Either way the last list stays.
        setOffline(true);
      }
    })().catch(() => undefined);
  }, [live, store, run]));
  const cached = kept?.of ?? null;
  const listings = useMemo(
    () => (!live ? demoListings(now) : kept ? (cached?.items ?? []).flatMap((item) => publishedListing(item) ?? []) : undefined),
    [live, now, kept, cached],
  );
  return { listings, from: live ? "service" : "demo", state: !live ? "ready" : offline ? "offline" : !cached ? "loading" : cached.open ? "ready" : "closed", at: cached?.at ?? null };
}
