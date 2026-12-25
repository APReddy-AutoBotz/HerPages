import Link from "next/link";
import { Ink } from "@/ui/ink";
import { Notebook } from "@/ui/notebook";

export default function HomePage() {
  return (
    <>
      <section className="opening">
        <Ink />
        <div className="glass">
          <h1>An app that grows with her.</h1>
          <p className="lead">Pages to write in, goals to work on and real opportunities to try, from a first drawing to a story told at eighty. What she writes stays on her phone.</p>
          <p className="aside">HerPages is still being built and tested with invented people. There is nothing to download yet.</p>
        </div>
        <Notebook />
      </section>

      <section className="reading">
        <h2>Who can read what</h2>
        <p>This is how the app is made, not a promise added later.</p>
        <div className="scroll">
          <table>
            <thead><tr><th scope="col">What</th><th scope="col">Where it is</th><th scope="col">Who can read it</th></tr></thead>
            <tbody>
              <tr><th scope="row">Pages, photos, goals</th><td>Encrypted on her phone</td><td>Whoever can unlock that phone&apos;s HerPages</td></tr>
              <tr><th scope="row">A backup, if she wants one</th><td>Locked on the phone first, then stored</td><td>Only someone with her phone or her 24 recovery words. HerPages cannot open it</td></tr>
              <tr><th scope="row">What she is interested in</th><td>On her phone</td><td>Nobody else. Listings are matched on the phone</td></tr>
              <tr><th scope="row">An application she sends</th><td>With the HerPages service</td><td>That one organization, until she takes it back</td></tr>
              <tr><th scope="row">Published opportunities</th><td>On this website</td><td>Everyone</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="reading">
        <h2>What it will not do</h2>
        <ul className="plain-list">
          <li>Show girls to strangers, or let strangers write to them. There are no public profiles.</li>
          <li>Score her looks, her personality or her future.</li>
          <li>Use her diary to train artificial intelligence or to sell advertising.</li>
          <li>Pretend to be the police. <Link href="/help">Official numbers</Link> are one tap away, without an account.</li>
          <li>Decide for her at 18. A chapter is only a look, and she can keep the one she likes.</li>
        </ul>
      </section>

      <section className="reading">
        <h2>For organizations</h2>
        <p>A scholarship, a course, a job or a club can be listed here for free. An editor who does not work for you checks each listing against your own website before anyone sees it. You receive only the applications that people choose to send you.</p>
        <p><Link className="button" href="/work">Go to the organization workspace</Link></p>
      </section>
    </>
  );
}
