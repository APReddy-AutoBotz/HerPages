import { notFound } from "next/navigation";
import { load } from "@/server/api";
import type { Circle } from "@/server/types";
import { ActionForm } from "@/ui/form";
import { Back, CommandKey, Status, toneOf } from "@/ui/kit";
import { CIRCLE } from "@/ui/words";
import { changeCircle, setCircleState } from "../../../actions";
import { CircleFields } from "../fields";

export default async function OneCircle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const circle = (await load<{ items: Circle[] }>("/v1/circles")).items.find((c) => c.id === id && c.kind === "circle");
  if (!circle) notFound();
  return (
    <div className="reading">
      <Back href="/work/moderation">Moderators&apos; desk</Back>
      <h1>{circle.name}</h1>
      <p><Status tone={toneOf(circle.state)}>{CIRCLE[circle.state]}</Status></p>
      {circle.state === "closed" ? null : (
        <ActionForm action={setCircleState.bind(null, id)}>
          <CommandKey />
          <p className="buttons">
            {circle.state === "open" ? null : <button className="button" name="state" value="open">Open it</button>}
            {circle.state === "open" ? <button className="button second" name="state" value="paused">Pause it</button> : null}
            <button className="button danger" name="state" value="closed">Close it for good</button>
          </p>
        </ActionForm>
      )}
      {circle.state === "closed" ? <p>What was written here can no longer be read by its members.</p> : (
        <section>
          <h2>Name and rules</h2>
          <ActionForm action={changeCircle.bind(null, id)}>
            <CommandKey />
            <CircleFields circle={circle} />
            <button className="button second">Save changes</button>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
