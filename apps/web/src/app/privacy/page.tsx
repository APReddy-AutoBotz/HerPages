import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <div className="reading">
      <h1>How information is handled</h1>
      <p className="notice warning">This describes how the software works today. It is not yet a legal privacy notice: a lawyer has not reviewed it, and the company behind HerPages, its contact person and its suppliers still have to be named here before anyone&apos;s real information is used.</p>
      <h2>This website</h2>
      <p>You can read every public page without an account. There are no advertising or tracking scripts, and no cookies on the public pages. If you report a listing, only the reason is kept.</p>
      <p>The company that will host the site handles your internet address in order to answer you. To stop misuse, the service counts requests using a scrambled form of the address that changes and is deleted within a day.</p>
      <h2>The app</h2>
      <p>Pages, photos, goals and interests are encrypted on the phone and are not sent to HerPages. If you lose the phone and have neither a copy nor your recovery words, nobody can bring them back, including HerPages.</p>
      <h2>Accounts for organizations and editors</h2>
      <p>The sign-in service keeps your email address. The HerPages service itself keeps a number instead of your name, your roles, and a record of decisions you make about listings and applications.</p>
      <h2>Applications</h2>
      <p>An organization can open only applications sent to its own program. Each opening is recorded. When you take back your agreement the answers are erased at once. What the organization copied before then is outside HerPages.</p>
    </div>
  );
}
