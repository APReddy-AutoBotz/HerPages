import { browseListings, demoListings, handoffFor, isActionable } from "@herpages/catalog";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Linking, View } from "react-native";
import { copy, deadlineText, longDate } from "@/copy";
import { StateLabel } from "@/features/listing-state";
import { Button, Dialog, Empty, Loading, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";

function Fact({ label, children }: { label: string; children: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Txt variant="small" tone="mutedText">{label}</Txt>
      <Txt>{children}</Txt>
    </View>
  );
}

export default function Opportunity() {
  const t = copy.opportunity;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { age } = useVault();
  const { run } = useStore();
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const data = useVaultData(async (store) => ({ interests: await store.getInterests(), saved: (await store.listSavedOpportunities()).some((s) => s.opportunityId === id) }), id);
  if (!data) return <Screen back><Loading /></Screen>;

  // Read the clock on every render: a deadline can pass while this screen is open.
  const now = new Date();
  const match = browseListings(demoListings(now), { interests: data.interests, age }, {}, now).find((m) => m.listing.id === id);
  if (!match) return <Screen back><Empty title={t.missing} body="" /></Screen>;
  const { listing, state, ageFit: fit, reasons } = match;
  const handoff = handoffFor(listing, now);
  const ageNote = { fits: null, outside: t.ageOutside, not_published: t.ageUnknown, age_not_given: t.ageNotGiven }[fit];

  return (
    <Screen back title={listing.title}>
      <Txt>{listing.summary}</Txt>
      <StateLabel state={state} />
      {state in t.stateBody ? <Notice tone={state === "suspended" ? "danger" : "warning"}>{t.stateBody[state as keyof typeof t.stateBody]}</Notice> : null}
      <Fact label={t.deadline}>{listing.deadline ? deadlineText(listing.deadline, listing.timezone) : t.noDeadline}</Fact>
      <View style={{ gap: 8 }}>
        <Fact label={t.eligibility}>{listing.eligibility.description}</Fact>
        {ageNote ? <Notice tone={fit === "outside" ? "warning" : "info"}>{ageNote}</Notice> : null}
        {fit === "age_not_given" ? <RowLink label={copy.profile.title} onPress={() => router.push("/profile")} /> : null}
      </View>
      <Fact label={t.cost}>{listing.cost_note ?? t.costUnknown}</Fact>
      <Fact label={t.where}>{t.modes[listing.mode]}</Fact>
      <Fact label={t.organizer}>{listing.organizer}</Fact>
      <Fact label={t.source}>{listing.source_url}</Fact>
      {listing.verified_at ? <Fact label={t.checked}>{longDate(listing.verified_at)}</Fact> : null}
      {reasons.length > 0 ? <Fact label={t.why}>{reasons.join(". ")}</Fact> : null}
      <Button kind="secondary" icon={data.saved ? "check" : "ribbon"} label={data.saved ? t.unsave : t.save} onPress={() => void run((s) => (data.saved ? s.unsaveOpportunity(id) : s.saveOpportunity(id)))} />
      {handoff.allowed ? (
        <Button label={t.apply} onPress={() => setLeaving(true)} />
      ) : isActionable(state) ? (
        <Notice tone={handoff.why === "demo" ? "info" : "danger"}>{handoff.why === "demo" ? t.demo : t.unsafe}</Notice>
      ) : null}
      {failed ? <Notice tone="danger">{copy.common.somethingFailed}</Notice> : null}
      {handoff.allowed ? (
        <Dialog
          open={leaving}
          title={t.leaveTitle}
          body={t.leaveBody(handoff.host, listing.organizer)}
          confirm={t.leaveGo(handoff.host)}
          onClose={() => setLeaving(false)}
          onConfirm={() => {
            setLeaving(false);
            const fresh = handoffFor(listing, new Date());
            if (fresh.allowed) Linking.openURL(fresh.url).catch(() => setFailed(true));
          }}
        />
      ) : null}
    </Screen>
  );
}
