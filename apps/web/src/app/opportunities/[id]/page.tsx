import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { callApi, Refusal } from "@/server/api";
import type { Listing } from "@/server/types";
import { ActionForm } from "@/ui/form";
import { Back, DemoMark, ListingFacts } from "@/ui/kit";
import { REPORT } from "@/ui/words";
import { reportListing } from "./actions";

type Props = { params: Promise<{ id: string }> };

/** Asked once for each visit, though both the title and the page need it. */
const read = cache(async (id: string): Promise<Listing> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  try {
    return await callApi<Listing>(`/v1/catalog/opportunities/${id}`);
  } catch (error) {
    if (error instanceof Refusal && error.code !== "DEPENDENCY_UNAVAILABLE") notFound();
    throw error;
  }
});

export const generateMetadata = async (props: Props): Promise<Metadata> => ({ title: (await read((await props.params).id)).title });

export default async function Opportunity(props: Props) {
  const item = await read((await props.params).id);
  return (
    <div className="reading">
      <Back href="/opportunities">All opportunities</Back>
      {item.is_demo ? <DemoMark /> : null}
      <h1>{item.title}</h1>
      <p className="lead">{item.organizer}</p>
      <ListingFacts listing={item} />
      <section className="leaving">
        <h2>Before you go</h2>
        <p>Applying happens on <strong>{new URL(item.application_url).hostname}</strong>, which HerPages does not run. HerPages is not told whether you applied. A genuine organizer never needs your bank PIN, a one-time code or a payment to a private person.</p>
        <p className="buttons">
          <a className="button" href={item.application_url} rel="noopener noreferrer nofollow">Continue to {new URL(item.application_url).hostname}</a>
          <a className="button second" href={item.source_url} rel="noopener noreferrer nofollow">Read the source</a>
        </p>
      </section>
        <ActionForm summary="Tell the editors something is wrong" action={reportListing.bind(null, item.id)}>
          <fieldset className="choices">
            <legend>What is wrong?</legend>
            {Object.entries(REPORT).map(([value, label]) => (
              <label key={value}><input type="radio" name="reason" value={value} required /> {label}</label>
            ))}
          </fieldset>
          <p className="hint">Only the reason is sent. HerPages does not record who you are.</p>
          <button className="button second">Send to the editors</button>
        </ActionForm>
    </div>
  );
}
