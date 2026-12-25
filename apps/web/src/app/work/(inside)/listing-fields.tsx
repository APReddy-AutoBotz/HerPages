import { wallTimeOf } from "@herpages/domain";
import type { Listing } from "@/server/types";
import { CommandKey, Field, Select } from "@/ui/kit";
import { CATEGORY, COST, MODE } from "@/ui/words";

const ZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC"];

export function ListingFields({ listing }: { listing?: Listing }) {
  const zone = listing?.timezone ?? "Asia/Kolkata";
  const zones = Object.fromEntries((ZONES.includes(zone) ? ZONES : [zone, ...ZONES]).map((z) => [z, z.replaceAll("_", " ")]));
  return (
    <>
      <CommandKey />
      <Field label="Title" name="title" required maxLength={180} defaultValue={listing?.title} />
      <Field label="Who runs it" name="organizer" required maxLength={180} defaultValue={listing?.organizer} />
      <Field label="Official page with the rules" hint="The editor compares everything here with this page. It must start with https." name="source_url" type="url" pattern="https://.*" title="Copy the whole address. It starts with https://" required defaultValue={listing?.source_url} />
      <Field label="Page where people apply" name="application_url" type="url" pattern="https://.*" title="Copy the whole address. It starts with https://" required defaultValue={listing?.application_url} />
      <div className="pair">
        <Select label="Kind" name="category" options={CATEGORY} value={listing?.category} />
        <Select label="Where" name="mode" options={MODE} value={listing?.mode} />
        <Select label="Cost" name="cost_status" options={COST} value={listing?.cost_status ?? "unknown"} />
        <Field label="Countries" hint="Two-letter codes, such as IN, LK" name="countries" required defaultValue={listing?.countries.join(", ") ?? "IN"} />
      </div>
      <div className="pair">
        <Field label="Youngest age" hint="Leave empty if the rules do not say" name="min_age" type="number" min={0} max={120} defaultValue={listing?.eligibility.min_age ?? ""} />
        <Field label="Oldest age" hint="Leave empty if the rules do not say" name="max_age" type="number" min={0} max={120} defaultValue={listing?.eligibility.max_age ?? ""} />
      </div>
      <Field label="Who can apply" hint="Use the official wording. If something is not stated, say so." name="eligibility">
        <textarea id="eligibility" name="eligibility" required maxLength={2000} aria-describedby="eligibility-hint" defaultValue={listing?.eligibility.description} />
      </Field>
      <fieldset className="choices">
        <legend>Is there a deadline?</legend>
        <label><input type="radio" name="has_deadline" value="yes" defaultChecked={!listing || listing.deadline !== null} /> Yes, at this time</label>
        <label><input type="radio" name="has_deadline" value="no" defaultChecked={listing?.deadline === null} /> The page does not state one</label>
      </fieldset>
      <div className="pair">
        <Field label="Deadline" name="deadline" type="datetime-local" defaultValue={listing?.deadline ? wallTimeOf(new Date(listing.deadline), zone) : ""} />
        <Select label="On the clock of" name="timezone" options={zones} value={zone} />
      </div>
      <label className="check"><input type="checkbox" name="is_demo" value="yes" defaultChecked={listing?.is_demo} /> This is a made-up example, not a real opportunity</label>
    </>
  );
}
