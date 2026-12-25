import { browseListings, DEMO_ACTIVITIES, suggestActivities, type Listing, type Match } from "@herpages/catalog";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { canHaveAccount } from "@/account/settings";
import { copy, dayOf, deadlineText } from "@/copy";
import { StateLabel } from "@/features/listing-state";
import { useListings } from "@/online/listings";
import { useTheme } from "@/theme/theme";
import { Button, Chip, ChipRow, Empty, Field, Loading, Notice, RowLink, Screen, styles, Txt } from "@/ui/kit";
import { useVault, useVaultData } from "@/vault/vault-provider";

type View_ = "opportunities" | "activities" | "saved";
const CATEGORIES = Object.keys(copy.discover.categories) as Listing["category"][];

function ListingCard({ match, onPress }: { match: Match; onPress: () => void }) {
  const { colors, line } = useTheme();
  const { listing, state, reasons } = match;
  return (
    <Pressable role="link" onPress={onPress} style={({ pressed }) => [styles.card, { backgroundColor: colors.surface, borderColor: line, opacity: pressed ? 0.75 : 1 }]}>
      <Txt variant="strong">{listing.title}</Txt>
      <Txt tone="mutedText">{listing.summary || `${listing.organizer}. ${listing.eligibility.description}`}</Txt>
      <StateLabel state={state} />
      {listing.deadline && state !== "expired" ? <Txt variant="small">{`${copy.opportunity.deadline}: ${deadlineText(listing.deadline, listing.timezone)}`}</Txt> : null}
      {reasons.length > 0 ? <Txt variant="small" tone="mutedText">{reasons.join(". ")}</Txt> : null}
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
  if (!data || !listings) return <Screen tab title={t.title}><Loading /></Screen>;

  const prefs = { interests: data.interests, age };
  const filters = view === "saved" ? {} : { query, remoteOnly, freeOnly, ...(category ? { category } : {}) };
  const matches = browseListings(listings, prefs, filters, now).filter((m) => view !== "saved" || data.saved.has(m.listing.id));
  const filtering = Boolean(query || category || remoteOnly || freeOnly);
  const activities = suggestActivities(DEMO_ACTIVITIES, prefs, data.choices);

  return (
    <Screen tab title={t.title}>
      <ChipRow radio label={t.title}>
        {(["opportunities", "activities", "saved"] as const).map((v) => <Chip key={v} radio label={t[v]} selected={view === v} onPress={() => setView(v)} />)}
      </ChipRow>
      {data.interests.length === 0 ? <Notice tone="info" action={<Button kind="secondary" label={t.choose} onPress={() => router.push("/interests")} />}>{t.chooseBody}</Notice> : null}

      {view !== "activities" && state === "offline" ? <Notice tone="warning">{at ? copy.online.list.offline(dayOf(at)) : copy.online.list.offlineEmpty}</Notice> : null}

      {view === "opportunities" ? (
        <>
          {canHaveAccount(persona !== null, age) ? <RowLink label={copy.online.programs.link} detail={copy.online.programs.linkHint} onPress={() => router.push("/online/programs")} /> : null}
          <Field label={t.search} value={query} onChangeText={setQuery} inputMode="search" />
          <ChipRow label={t.opportunities}>
            <Chip label={t.remote} selected={remoteOnly} onPress={() => setRemote(!remoteOnly)} />
            <Chip label={t.free} selected={freeOnly} onPress={() => setFree(!freeOnly)} />
            {CATEGORIES.map((c) => <Chip key={c} label={t.categories[c]} selected={category === c} onPress={() => setCategory(category === c ? null : c)} />)}
          </ChipRow>
          {filtering ? <Button kind="secondary" label={t.clear} onPress={() => { setQuery(""); setCategory(null); setRemote(false); setFree(false); }} /> : null}
        </>
      ) : null}

      {view === "activities" ? (
        <View>
          {activities.length === 0 ? <Txt tone="mutedText">{copy.today.activityNone}</Txt> : null}
          {activities.map(({ activity, reason }) => (
            <RowLink key={activity.id} label={activity.title} detail={[activity.purpose, copy.activity.minutes(activity.minutes), reason].filter(Boolean).join(" ")} onPress={() => router.push(`/activity/${activity.id}`)} />
          ))}
        </View>
      ) : matches.length === 0 ? (
        view === "saved" ? <Empty title={t.noneSaved} body={t.noneSavedBody} />
          : state === "closed" ? <Txt tone="mutedText">{copy.online.list.closed}</Txt>
          : state === "loading" ? <Txt tone="mutedText" live>{copy.online.list.loading}</Txt>
          : listings.length === 0 ? (state === "ready" ? <Txt tone="mutedText">{copy.online.list.empty}</Txt> : null) : <Empty title={t.none} body={t.noneBody} />
      ) : (
        <View style={{ gap: 12 }}>
          {matches.map((m) => <ListingCard key={m.listing.id} match={m} onPress={() => router.push(`/opportunity/${m.listing.id}`)} />)}
        </View>
      )}
      <Txt variant="small" tone="mutedText">{from === "service" ? copy.online.list.note : t.localNote}</Txt>
    </Screen>
  );
}
