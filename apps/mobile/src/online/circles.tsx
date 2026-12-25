import type { ReactNode } from "react";
import { copy } from "@/copy";
import { Screen } from "@/ui/kit";
import { AgreeFirst, type Allowed, Permission } from "./permission";

const t = copy.online;

export interface Circle {
  id: string;
  kind: "circle" | "mentoring";
  name: string;
  about: string;
  rules: string;
  state: string;
  your_name: string | null;
  open_for_writing: boolean;
}

/** Circles and mentoring are one agreement: conversations with other confirmed adults. */
export function WithOthers({ title, mentoring = false, children }: { title: string; mentoring?: boolean; children: (allowed: Allowed) => ReactNode }) {
  return (
    <Permission title={title} purpose="adult_community" capability={mentoring ? "mentor_programs" : "adult_community"} notice={t.circles.notice} stopBody={t.circles.stopBody}>
      {(allowed) => allowed.standing.consentId ? children(allowed) : <Screen back title={title}><AgreeFirst allowed={allowed} purpose="adult_community" notice={t.circles.notice} /></Screen>}
    </Permission>
  );
}
