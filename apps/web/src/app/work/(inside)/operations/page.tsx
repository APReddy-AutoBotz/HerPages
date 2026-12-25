import type { ReactNode } from "react";
import { load } from "@/server/api";
import type { Operations } from "@/server/types";
import { ActionForm } from "@/ui/form";
import { CommandKey, Select, Status } from "@/ui/kit";
import { day, moment } from "@/ui/words";
import { stopFeature } from "../actions";

const SWITCH: Record<string, string> = {
  synthetic_demo: "Sample data", real_personal_vault: "Accounts", cloud_vault_backup: "Encrypted backup", real_child_processing: "Children's records",
  minor_participation: "Taking part under 18", published_catalog: "Public listings", partner_applications: "Applications", adult_community: "Circles",
  mentor_programs: "Mentoring", cloud_ai_adult_selected: "AI helper for adults", adult_safety_sessions: "Check-ins", subscriptions: "Paid plans",
  cloud_ai_minor_personal: "AI on children's information", minor_live_location: "Live location of children", adult_minor_dm: "Adults writing to children",
  public_minor_profiles: "Public profiles of children", police_dispatch_integration: "Sending police" };
const ROLE: Record<string, string> = { editor: "Editors", org_verifier: "Organization checks", moderator: "Moderators", privacy: "Privacy", operations: "Operations" };
const REASON = { harm_reported: "Harm was reported", too_few_moderators: "Too few moderators", supplier_change: "The supplier changed something", cost: "It costs too much", incident: "Another incident" };
const money = (micros: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(micros / 1_000_000);
const ago = (seconds: number) => (seconds < 120 ? `${seconds} seconds` : seconds < 7200 ? `${Math.round(seconds / 60)} minutes` : `${Math.round(seconds / 3600)} hours`);

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What needs a person now. Everything else on the page is only for reference. */
function problems(o: Operations, now: number): string[] {
  const lookedAgo = o.safety_checked_at ? (now - Date.parse(o.safety_checked_at)) / 1000 : Infinity;
  return [
    ...(lookedAgo > 120 ? [`The background worker is not running${o.safety_running > 0 ? `. ${count(o.safety_running, "person is", "people are")} relying on a check-in right now` : ""}.`] : []),
    ...(o.queue.oldest_waiting_seconds > 600 ? [`Work has been waiting for ${ago(o.queue.oldest_waiting_seconds)}.`] : []),
    ...(o.queue.dead > 0 ? [`${count(o.queue.dead, "job was", "jobs were")} given up after repeated failures.`] : []),
    ...(o.moderation.urgent > 0 ? [`${count(o.moderation.urgent, "urgent report is", "urgent reports are")} open.`] : []),
    ...(o.deletions.failed > 0 ? [`${count(o.deletions.failed, "deletion", "deletions")} failed.`] : []),
    ...(o.deletions.oldest_open_since && now - Date.parse(o.deletions.oldest_open_since) > 86_400_000 ? ["A deletion has been waiting for more than a day."] : []),
    ...(o.backups.failed_today > 0 ? [`${count(o.backups.failed_today, "backup", "backups")} failed today.`] : []),
    ...(o.listings.recheck_due > 0 ? [`${count(o.listings.recheck_due, "listing is", "listings are")} due for another check.`] : []),
  ];
}

export default async function OperationsPage() {
  const o = await load<Operations>("/v1/operations");
  const attention = problems(o, Date.now());
  const circlesOn = o.moderation.staffed;
  const assistanceOn = o.assistance.budget_micros > 0;
  return (
    <div className="reading">
      <h1>Operations</h1>
      <p>Counts only. Nobody&apos;s name, words or records can be opened from here, and every visit is recorded.</p>
      <section>
        <h2>Needs a person</h2>
        {attention.length === 0 ? <p><Status tone="success">Nothing right now</Status></p> : (
          <ul className="listings">{attention.map((text) => <li key={text}><p>{text}</p></li>)}</ul>
        )}
      </section>
      <section>
        <h2>Work in the background</h2>
        <dl className="facts">
          <Fact name="Jobs waiting">{o.queue.waiting}</Fact>
          <Fact name="Check-ins last looked at">{o.safety_checked_at ? moment(o.safety_checked_at) : "Never"}</Fact>
          <Fact name="Check-ins running">{o.safety_running}</Fact>
          <Fact name="Notifications waiting">{o.notifications.waiting}</Fact>
          <Fact name="Notifications failed today">{o.notifications.failed_today}</Fact>
          <Fact name="Deletions open">{o.deletions.open}, and {o.deletions.held} on hold</Fact>
          <Fact name="Files still to erase">{o.deletions.files_waiting}</Fact>
          <Fact name="Backups finished today">{o.backups.finished_today}</Fact>
          <Fact name="Backup storage">{o.connected.backup_storage ? "Connected" : "Not connected"}</Fact>
        </dl>
      </section>
      <section>
        <h2>Circles and moderation</h2>
        <dl className="facts">
          <Fact name="Writing">{circlesOn ? <Status tone="success">Open</Status> : <Status tone="warning">Stopped</Status>}</Fact>
          <Fact name="Moderators planned until">{o.moderation.cover_ends_at ? moment(o.moderation.cover_ends_at) : "Nobody is planned"}</Fact>
          <Fact name="Cases waiting">{o.moderation.waiting}{o.moderation.oldest_waiting_since ? `, the oldest since ${moment(o.moderation.oldest_waiting_since)}` : ""}</Fact>
          <Fact name="Listing reports this week">{o.listings.reports_this_week}</Fact>
        </dl>
        {circlesOn ? <Stop feature="circles" name="Stop writing in circles" note="People can still read, leave, block, report and appeal. The owner has to start it again." /> : null}
      </section>
      <section>
        <h2>AI helper</h2>
        <dl className="facts">
          <Fact name="Supplier">{o.connected.ai_supplier ?? "None"}</Fact>
          <Fact name="Spent this month">{money(o.assistance.spent_micros)} of {money(o.assistance.budget_micros)}</Fact>
          <Fact name="Answers shown">{o.assistance.answered}</Fact>
          <Fact name="Answers thrown away by a check">{o.assistance.not_shown}</Fact>
          <Fact name="Failed">{o.assistance.failed}</Fact>
        </dl>
        {assistanceOn ? <Stop feature="assistance" name="Stop the AI helper" note="Nothing more is sent to the supplier. The owner has to start it again." /> : null}
      </section>
      <section>
        <h2>People with special access</h2>
        <dl className="facts">
          {o.staff.map((s) => <Fact key={s.role} name={ROLE[s.role] ?? s.role}>{s.people}, the first ends on {day(s.next_expiry)}</Fact>)}
        </dl>
      </section>
      <section>
        <h2>Switches</h2>
        <p>These change only through a reviewed change to the software, after its release check has passed.</p>
        <dl className="facts">
          {o.switches.map((s) => (
            <Fact key={s.name} name={SWITCH[s.name] ?? s.name}>
              {s.on ? <Status tone="success">On</Status> : <Status tone="plain">Off</Status>}. {s.gate.startsWith("G") ? `Needs release check ${s.gate}` : "Will not be built"}
            </Fact>
          ))}
        </dl>
      </section>
    </div>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => <div><dt>{name}</dt><dd>{children}</dd></div>;

const Stop = ({ feature, name, note }: { feature: "circles" | "assistance"; name: string; note: string }) => (
  <ActionForm action={stopFeature.bind(null, feature)} summary={name}>
    <CommandKey />
    <p>{note}</p>
    <Select label="Reason" name="reason" id={`reason-${feature}`} options={REASON} />
    <button className="button danger">{name}</button>
  </ActionForm>
);
