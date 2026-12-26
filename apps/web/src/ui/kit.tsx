import { randomUUID } from "node:crypto";
import { publicSite } from "@herpages/catalog";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Listing } from "@/server/types";
import { ages, CATEGORY, COST, countries, day, deadline, MODE } from "./words";

/** Marks one intended command, so a double click or a resend happens once. */
export const CommandKey = () => <input type="hidden" name="command" defaultValue={randomUUID()} />;

/** Give `id` when the same field can appear in several forms on one page. */
export function Field({ label, hint, name, id = name, children, ...input }: { label: string; hint?: string; name: string; children?: ReactNode } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "children">) {
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint ? <p id={hintId} className="hint">{hint}</p> : null}
      {children ?? <input id={id} name={name} aria-describedby={hintId} {...input} />}
    </div>
  );
}

export function Select({ label, name, id = name, options, value, hint }: { label: string; name: string; id?: string; options: Record<string, string>; value?: string | undefined; hint?: string }) {
  return (
    <Field label={label} name={name} id={id} {...(hint ? { hint } : {})}>
      <select id={id} name={name} defaultValue={value} aria-describedby={hint ? `${id}-hint` : undefined}>
        {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </Field>
  );
}

export const Status = ({ tone, children }: { tone: "plain" | "success" | "warning" | "danger"; children: ReactNode }) =>
  <span className={`status ${tone}`}>{children}</span>;

export const toneOf = (status: string) =>
  ({ published: "success", verified: "success", accepted: "success", open: "success", under_review: "warning", pending: "warning", suspended: "danger" } as const)[status] ?? "plain";

export function ListingFacts({ listing }: { listing: Listing }) {
  return (
    <dl className="facts">
      <div><dt>Deadline</dt><dd>{deadline(listing)}</dd></div>
      <div><dt>Ages</dt><dd>{ages(listing.eligibility)}</dd></div>
      <div><dt>Who can apply</dt><dd>{listing.eligibility.description}</dd></div>
      <div><dt>Cost</dt><dd>{COST[listing.cost_status]}</dd></div>
      <div><dt>Where</dt><dd>{MODE[listing.mode]}, {countries(listing.countries)}</dd></div>
      <div><dt>Kind</dt><dd>{CATEGORY[listing.category]}</dd></div>
      {listing.verified_at ? <div><dt>Checked by an editor</dt><dd>{day(listing.verified_at)}</dd></div> : null}
    </dl>
  );
}

export const DemoMark = () => <p className="notice warning">DEMO — not a real opportunity</p>;

export const Back = ({ href, children }: { href: string; children: ReactNode }) => <p className="back"><Link href={href}>{children}</Link></p>;

/**
 * A link that leaves HerPages. The service keeps nothing but https addresses of public sites, and this makes a
 * link from nothing else, whatever arrives: an address that is not one gets no link at all.
 */
export function Outside({ to, kind = "button", newTab = false, children }: { to: string; kind?: "button" | "button second"; newTab?: boolean; children: (host: string) => ReactNode }) {
  const site = publicSite(to);
  if (!site) return null;
  return <a className={kind} href={site.href} rel={`noopener noreferrer${newTab ? "" : " nofollow"}`} {...(newTab ? { target: "_blank" } : {})}>{children(site.hostname)}</a>;
}
