import type { Metadata } from "next";
import Link from "next/link";
import { callApi, Refusal } from "@/server/api";
import type { Listing } from "@/server/types";
import { ages, CATEGORY, COST, countries, deadline, inCorner, MODE } from "@/ui/words";

export const metadata: Metadata = { title: "Opportunities" };

interface Page { items: Listing[]; next_cursor: string | null }

export default async function Opportunities({ searchParams }: { searchParams: Promise<{ after?: string | string[] }> }) {
  const { after } = await searchParams;
  let page: Page | null = null;
  let closed = false;
  try {
    page = await callApi<Page>(`/v1/catalog/opportunities${typeof after === "string" ? `?cursor=${encodeURIComponent(after)}` : ""}`);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    closed = error.code === "NOT_CONNECTED" || error.code === "FEATURE_DISABLED";
  }
  return (
    <div className="reading">
      <h1>Opportunities</h1>
      <p className="lead">Each one was checked against the organizer&apos;s own website by an editor who does not work for them. Dates and rules can still change, so read the source before you apply.</p>
      {page === null ? (
        <p className="notice plain" role="status">{closed
          ? "The list is not open yet. It opens when a first set of real opportunities has been checked."
          : "The list cannot be loaded right now. Try again in a few minutes."}</p>
      ) : page.items.length === 0 ? (
        <p className="notice plain">Nothing is open at the moment.</p>
      ) : (
        <ul className="listings dated">
          {page.items.map((item) => (
            <li key={item.id}>
              <p className="margin" aria-hidden>{item.deadline ? <><b>{inCorner(item, "day")}</b>{inCorner(item, "month")}</> : null}</p>
              <div>
                {item.is_demo ? <strong className="demo">DEMO — not a real opportunity</strong> : null}
                <h2><Link href={`/opportunities/${item.id}`}>{item.title}</Link></h2>
                <p>{item.organizer}</p>
                <p className="quiet">{CATEGORY[item.category]}. {ages(item.eligibility)}. {COST[item.cost_status]}. {MODE[item.mode]}, {countries(item.countries)}.</p>
                <p><strong>{item.deadline ? "Apply by" : "Deadline"}</strong> {item.deadline ? deadline(item) : "not stated"}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {page?.next_cursor ? <p><Link className="button second" href={`/opportunities?after=${encodeURIComponent(page.next_cursor)}`}>Show later deadlines</Link></p> : null}
    </div>
  );
}
