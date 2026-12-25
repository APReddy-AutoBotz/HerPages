import type { Metadata } from "next";
import { HELP_COUNTRY, HELP_RESOURCES } from "@herpages/catalog";
import { day } from "@/ui/words";

export const metadata: Metadata = { title: "Help numbers" };

export default function Help() {
  return (
    <div className="reading">
      <h1>Help numbers in {HELP_COUNTRY}</h1>
      <p className="lead">These are government services, not HerPages. Tapping a number opens your phone&apos;s dialer. HerPages cannot see whether you called and cannot send anyone to you.</p>
      <ul className="numbers">
        {HELP_RESOURCES.map((help) => (
          <li key={help.id} className={help.emergency ? "first" : undefined}>
            <a href={`tel:${help.number}`} aria-label={`Call ${help.number}, ${help.name}`}>{help.number}</a>
            <div>
              <h2>{help.name}</h2>
              <p>{help.description}</p>
              <p className="quiet">Read on <a href={help.sourceUrl} rel="noopener noreferrer">{help.sourceName}</a> on {day(help.checkedOn)}.</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="notice plain">On a shared phone or computer, a call or this page can stay in the history.</p>
    </div>
  );
}
