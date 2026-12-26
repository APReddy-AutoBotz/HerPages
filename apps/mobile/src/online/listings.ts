import { demoListings, type Listing, publishedListing } from "@herpages/catalog";
import { useMemo, useState } from "react";
import { usePublished } from "./published";

export interface Listings {
  /** Undefined until the notebook has answered. */
  listings: Listing[] | undefined;
  /** "demo" where the app has no service or shows a sample. */
  from: "demo" | "service";
  state: "ready" | "loading" | "offline" | "closed";
  /** When the list on this phone was fetched. */
  at: string | null;
}

/** Whether a listing is still open is worked out again on this phone every time, so an old copy cannot keep a closed one open. */
export function useListings(): Listings {
  const { live, kept, offline } = usePublished("opportunities");
  const [now] = useState(() => new Date());
  const listings = useMemo(
    () => (!live ? demoListings(now) : kept === undefined ? undefined : (kept?.items ?? []).flatMap((item) => publishedListing(item) ?? [])),
    [live, now, kept],
  );
  return { listings, from: live ? "service" : "demo", state: !live ? "ready" : offline ? "offline" : !kept ? "loading" : kept.open ? "ready" : "closed", at: kept?.at ?? null };
}
