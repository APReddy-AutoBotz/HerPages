import { browseListings, DEMO_ACTIVITIES, suggestActivities, type Listing, type Match } from "@herpages/catalog";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { canHaveAccount } from "@/account/settings";
import { copy, dayAndShortMonth, dayOf, deadlineText } from "@/copy";
import { StateLabel } from "@/features/listing-state";
import { ActivityRow } from "@/features/activity-row";
import { useListings } from "@/online/listings";
import { useTheme } from "@/theme/theme";
import { Button, Chip, Empty, Field, FilterRow, Loading, MarginRow, Notice, RowLink, Screen, styles, Switcher, Txt, useFocusRing } from "@/ui/kit";
import { useVault, useVaultData } from "@/vault/vault-provider";

const VIEWS = ["opportunities", "activities", "saved"] as const;
type View_ = (typeof VIEWS)[number];
const CATEGORIES = Object.keys(copy.discover.categories) as Listing["category"][];

function ListingCard({ match, onPress }: { match: Match; onPress: () => void }) {
  const { line } = useTheme();
  const { ring, handlers } = useFocusRing();
  const { listing, state, reasons } = match;
  const open = listing.deadline && state !== "expired";
  // The last day in the listing's own country, not in this phone's.
  const last = listing.deadline ? dayAndShortMonth(new Intl.DateTimeFormat("en-CA", { timeZone: listing.timezone }).format(new Date(listing.deadline))) : null;
  return (
    <Pressable role="link" onPress={onPress} {...handlers} style={({ pressed }) => [styles.margin, { borderColor: line, opacity: pressed ? 0.75 : 1 }, ring]}>
      <MarginRow big={open && last ? last.day : ""} small={open && last ? last.month : undefined}>
        <Txt variant="heading">{listing.title}</Txt>
        <Txt tone="mutedText">{listing.summary || `${listing.organizer}. ${listing.eligibility.description}`}</Txt>
        <StateLabel state={state} />
        {open && listing.deadline ? <Txt variant="small">{`${copy.opportunity.deadline}: ${deadlineText(listing.deadline, listing.timezone)}`}</Txt> : null}
        {reasons.length > 0 ? <Txt variant="small" tone="mutedText">{reasons.join(". ")}</Txt> : null}
      </MarginRow>
    </Pressable>
  );
}

export default function Discover() {
  const t = copy.discover;
  const router = useRouter();
  const { age, persona } = useVault();
  const { listings, from, state, at } = useListings();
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
  const cover = (
    <>
      <Txt variant="display" tone="onCover">{t.title}</Txt>
      <Switcher label={t.title} value={view} onChange={setView} options={VIEWS.map((id) => ({ id, label: t[id] }))} />
    </>
  );
  if (!data || !listings) return <Screen tab marble={{ space: 70 }} cover={cover}><Loading /></Screen>;

  const prefs = { interests: data.interests, age };
  const filters = view === "saved" ? {} : { query, remoteOnly, freeOnly, ...(category ? { category } : {}) };
  const matches = browseListings(listings, prefs, filters, now).filter((m) => view !== "saved" || data.saved.has(m.listing.id));
  const filtering = Boolean(query || category || remoteOnly || freeOnly);
  const activities = suggestActivities(DEMO_ACTIVITIES, prefs, data.choices);

  return (
    <Screen tab marble={{ space: 70 }} cover={cover}>
      {data.interests.length === 0 ? <Notice tone="info" action={<Button kind="secondary" label={t.choose} onPress={() => router.push("/interests")} />}>{t.chooseBody}</Notice> : null}

      {view !== "activities" && state === "offline" ? <Notice tone="warning">{at ? copy.online.list.offline(dayOf(at)) : copy.online.list.offlineEmpty}</Notice> : null}

      {view === "opportunities" ? (
        <>
          {canHaveAccount(persona !== null, age) ? <RowLink label={copy.online.programs.link} detail={copy.online.programs.linkHint} onPress={() => router.push("/online/programs")} /> : null}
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
        <View>
          {activities.length === 0 ? <Txt tone="mutedText">{copy.today.activityNone}</Txt> : null}
          {activities.map(({ activity, reason }) => (
            <ActivityRow key={activity.id} activity={activity} reason={reason} purpose onPress={() => router.push(`/activity/${activity.id}`)} />
          ))}
        </View>
      ) : matches.length === 0 ? (
        view === "saved" ? <Empty title={t.noneSaved} body={t.noneSavedBody} />
          : state === "closed" ? <Txt tone="mutedText">{copy.online.list.closed}</Txt>
          : state === "loading" ? <Txt tone="mutedText" live>{copy.online.list.loading}</Txt>
          : listings.length === 0 ? (state === "ready" ? <Txt tone="mutedText">{copy.online.list.empty}</Txt> : null) : <Empty title={t.none} body={t.noneBody} />
      ) : (
        <View style={{ marginTop: -14 }}>
          {matches.map((m) => <ListingCard key={m.listing.id} match={m} onPress={() => router.push(`/opportunity/${m.listing.id}`)} />)}
        </View>
      )}
      <Txt variant="small" tone="mutedText">{from === "service" ? copy.online.list.note : t.localNote}</Txt>
    </Screen>
  );
}
