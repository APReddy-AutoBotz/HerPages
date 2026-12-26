import { browseListings, suggestActivities, type Listing, type Match } from "@herpages/catalog";
import { useRouter } from "expo-router";
import { useState } from "react";
import { canHaveAccount } from "@/account/settings";
import { copy, dayAndShortMonth, dayOf, deadlineText } from "@/copy";
import { StateLabel, whyShown } from "@/features/listing-state";
import { ActivityRow } from "@/features/activity-row";
import { useActivities } from "@/online/activities";
import { useListings } from "@/online/listings";
import { Button, Chip, DateTile, Disc, Empty, Field, FilterRow, Group, Loading, Notice, RowButton, RowLink, Screen, Switcher, Txt } from "@/ui/kit";
import { useVault, useVaultData } from "@/vault/vault-provider";

const VIEWS = ["opportunities", "activities", "saved"] as const;
type View_ = (typeof VIEWS)[number];
const CATEGORIES = Object.keys(copy.discover.categories) as Listing["category"][];

function ListingRow({ match, onPress }: { match: Match; onPress: () => void }) {
  const { listing, state } = match;
  const reasons = whyShown(match);
  const open = listing.deadline && state !== "expired";
  // The last day in the listing's own country, not in this phone's.
  const last = listing.deadline ? dayAndShortMonth(new Intl.DateTimeFormat("en-CA", { timeZone: listing.timezone }).format(new Date(listing.deadline))) : null;
  return (
    <RowButton onPress={onPress} lead={open && last ? <DateTile {...last} /> : <Disc icon="discover" />}>
      <Txt variant="strong" level={2}>{listing.title}</Txt>
      <Txt variant="small" tone="mutedText">{listing.summary || `${listing.organizer}. ${listing.eligibility.description}`}</Txt>
      <StateLabel state={state} />
      {open && listing.deadline ? <Txt variant="small">{`${copy.opportunity.deadline}: ${deadlineText(listing.deadline, listing.timezone)}`}</Txt> : null}
      {reasons.length > 0 ? <Txt variant="small" tone="mutedText">{reasons.join(". ")}</Txt> : null}
    </RowButton>
  );
}

export default function Discover() {
  const t = copy.discover;
  const router = useRouter();
  const { age, persona } = useVault();
  const { listings, from, state, at } = useListings();
  const { activities: offered } = useActivities();
  const [view, setView] = useState<View_>("opportunities");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Listing["category"] | null>(null);
  const [remoteOnly, setRemote] = useState(false);
  const [freeOnly, setFree] = useState(false);
  const [now] = useState(() => new Date());
  const data = useVaultData(
    async (store) => ({ interests: await store.getInterests(), saved: new Set((await store.listSavedOpportunities()).map((s) => s.opportunityId)), choices: await store.getActivityChoices() }),
    "discover",
  );
  const head = (
    <>
      <Txt variant="display">{t.title}</Txt>
      <Switcher label={t.title} value={view} onChange={setView} options={VIEWS.map((id) => ({ id, label: t[id] }))} />
    </>
  );
  if (!data || !listings || !offered) return <Screen tab head={head}><Loading /></Screen>;

  const prefs = { interests: data.interests, age };
  const filters = view === "saved" ? {} : { query, remoteOnly, freeOnly, ...(category ? { category } : {}) };
  const matches = browseListings(listings, prefs, filters, now).filter((m) => view !== "saved" || data.saved.has(m.listing.id));
  const filtering = Boolean(query || category || remoteOnly || freeOnly);
  const activities = suggestActivities(offered, prefs, data.choices);

  return (
    <Screen tab head={head}>
      {data.interests.length === 0 ? <Notice tone="info" action={<Button kind="secondary" label={t.choose} onPress={() => router.push("/interests")} />}>{t.chooseBody}</Notice> : null}

      {view !== "activities" && state === "offline" ? <Notice tone="warning">{at ? copy.online.list.offline(dayOf(at)) : copy.online.list.offlineEmpty}</Notice> : null}

      {view === "opportunities" ? (
        <>
          {canHaveAccount(persona !== null, age) ? <Group><RowLink icon="discover" label={copy.online.programs.link} detail={copy.online.programs.linkHint} onPress={() => router.push("/online/programs")} /></Group> : null}
          <Field search label={t.search} value={query} onChangeText={setQuery} inputMode="search" />
          <FilterRow label={t.opportunities}>
            <Chip label={t.remote} selected={remoteOnly} onPress={() => setRemote(!remoteOnly)} />
            <Chip label={t.free} selected={freeOnly} onPress={() => setFree(!freeOnly)} />
            {CATEGORIES.map((c) => <Chip key={c} label={t.categories[c]} selected={category === c} onPress={() => setCategory(category === c ? null : c)} />)}
          </FilterRow>
          {filtering ? <Button kind="secondary" label={t.clear} onPress={() => { setQuery(""); setCategory(null); setRemote(false); setFree(false); }} /> : null}
        </>
      ) : null}

      {view === "activities" ? (
        <Group>
          {activities.length === 0 ? <Txt tone="mutedText" style={{ paddingVertical: 12 }}>{copy.today.activityNone}</Txt> : null}
          {activities.map(({ activity, shared }) => (
            <ActivityRow key={activity.id} activity={activity} shared={shared} purpose onPress={() => router.push(`/activity/${activity.id}`)} />
          ))}
        </Group>
      ) : matches.length === 0 ? (
        view === "saved" ? <Empty title={t.noneSaved} body={t.noneSavedBody} />
          : state === "closed" ? <Txt tone="mutedText">{copy.online.list.closed}</Txt>
          : state === "loading" ? <Txt tone="mutedText" live>{copy.online.list.loading}</Txt>
          : listings.length === 0 ? (state === "ready" ? <Txt tone="mutedText">{copy.online.list.empty}</Txt> : null) : <Empty title={t.none} body={t.noneBody} />
      ) : (
        <Group>
          {matches.map((m) => <ListingRow key={m.listing.id} match={m} onPress={() => router.push(`/opportunity/${m.listing.id}`)} />)}
        </Group>
      )}
      <Txt variant="small" tone="mutedText">{from === "service" ? copy.online.list.note : t.localNote}</Txt>
    </Screen>
  );
}
