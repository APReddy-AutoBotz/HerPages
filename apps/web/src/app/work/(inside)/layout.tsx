import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "./actions";

export default function InsideLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="workbar">
        <nav aria-label="Workspace"><Link href="/work">Workspace</Link></nav>
        <form action={signOut}><button className="button second">Sign out</button></form>
      </div>
      {children}
    </>
  );
}
