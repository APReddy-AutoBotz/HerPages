import Link from "next/link";
import { notFound } from "next/navigation";
import { load, loadIfAllowed } from "@/server/api";
import type { Me, MentorProgram, Organization, Program, WorkListing } from "@/server/types";
import { ActionForm } from "@/ui/form";
import { Back, CommandKey, Field, Select, Status, toneOf } from "@/ui/kit";
import { day, deadline, STATUS } from "@/ui/words";
import { removeMember, setMember } from "../../actions";

interface Member { principal_id: string; role: string; status: string; granted_at: string }
const ROLES = { author: "Writes listings", reviewer: "Reads applications", owner: "Owner: everything, including members" };

export default async function OrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { items } = await load<{ items: Organization[] }>("/v1/organizations");
  const org = items.find((o) => o.id === id && o.your_role);
  if (!org) notFound();
  const owner = org.your_role === "owner";
  const [me, listings, programs, members, mentoring] = await Promise.all([
    load<Me>("/v1/me"),
    load<{ items: WorkListing[] }>(`/v1/organizations/${id}/opportunities`),
    loadIfAllowed<{ items: Program[] }>("/v1/programs"),
    owner ? load<{ items: Member[] }>(`/v1/organizations/${id}/members`) : null,
    owner ? loadIfAllowed<{ items: MentorProgram[] }>("/v1/mentor-programs") : null,
  ]);
  const writes = org.your_role !== "reviewer";
  return (
    <div className="reading">
      <Back href="/work">Workspace</Back>
      <h1>{org.name}</h1>
      {org.verification_state === "pending" ? <p className="notice warning">Not verified yet. You can write drafts now and send them once that is done.</p> : null}
      {org.verification_state === "suspended" ? <p className="notice danger">Suspended. Nothing from this organization is shown or can be sent.</p> : null}

      <section>
        <h2>Listings</h2>
        {listings.items.length === 0 ? <p>No listings yet.</p> : (
          <ul className="listings">
            {listings.items.map((item) => (
              <li key={item.id}>
                <h3><Link href={`/work/listings/${item.id}`}>{item.title}</Link></h3>
                <p><Status tone={toneOf(item.status)}>{STATUS[item.status]}</Status>. {deadline(item)}</p>
              </li>
            ))}
          </ul>
        )}
        {writes ? <p><Link className="button" href={`/work/organizations/${id}/listings/new`}>Write a listing</Link></p> : null}
      </section>

      <section>
        <h2>Programs people can apply to here</h2>
        {programs === null ? <p>Applications through HerPages are not switched on.</p> : (
          <>
            <ul className="listings">
              {programs.items.filter((p) => p.org_id === id).map((p) => (
                <li key={p.id}>
                  <h3><Link href={`/work/programs/${p.id}`}>{p.title}</Link></h3>
                  <p><Status tone={toneOf(p.state)}>{{ draft: "Not open yet", open: "Open", closed: "Closed" }[p.state]}</Status></p>
                </li>
              ))}
            </ul>
            {owner ? <p><Link className="button second" href={`/work/organizations/${id}/programs/new`}>Set up a program</Link></p> : null}
          </>
        )}
      </section>

      {mentoring ? (
        <section>
          <h2>Mentoring</h2>
          <p>Set up a program and check the people who offer to mentor.</p>
          <p><Link className="button second" href={`/work/organizations/${id}/mentoring`}>Open mentoring</Link></p>
        </section>
      ) : null}

      {members ? (
        <section>
          <h2>People</h2>
          <ul className="listings">
            {members.items.filter((m) => m.status === "active").map((m) => (
              <li key={m.principal_id}>
                <p className="code">{m.principal_id}{m.principal_id === me.id ? " (you)" : ""}</p>
                <p>{ROLES[m.role as keyof typeof ROLES]}. Since {day(m.granted_at)}.</p>
                {m.principal_id === me.id ? null : (
                  <ActionForm action={removeMember.bind(null, id, m.principal_id)}><CommandKey /><button className="button danger">Remove</button></ActionForm>
                )}
              </li>
            ))}
          </ul>
          <h3>Add someone</h3>
          <ActionForm action={setMember.bind(null, id)}>
            <CommandKey />
            <Field label="Their account code" hint="They find it at the bottom of their own workspace." name="member" required autoComplete="off" />
            <Select label="What they may do" name="role" options={ROLES} />
            <button className="button second">Add</button>
          </ActionForm>
        </section>
      ) : null}
    </div>
  );
}
