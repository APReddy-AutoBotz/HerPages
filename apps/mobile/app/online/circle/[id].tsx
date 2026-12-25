import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy, momentOf } from "@/copy";
import { type Circle, WithOthers } from "@/online/circles";
import type { Allowed } from "@/online/permission";
import { get, onlineProblem, post, type Problem, Trouble, useCommand, useRemote } from "@/online/requests";
import { Button, Card, Chip, ChipRow, Dialog, Field, Group, Loading, Notice, RowLink, Screen, Txt } from "@/ui/kit";

const t = copy.online.circles;
const PAGE = 50;

interface Post { id: string; member_id: string; alias: string; mine: boolean; reply_to: string | null; body: string; state: "visible" | "held"; created_at: string }
type Asking = { what: "take_back" | "report" | "block"; post: Post } | { what: "leave" } | null;

export default function CircleScreen() {
  return <WithOthers title={t.title}>{(allowed) => <Conversation {...allowed} />}</WithOthers>;
}

/** Newest first, with the answers to each post right below it in the order they were written. */
function arrange(posts: Post[]): { post: Post; depth: 0 | 1; orphan: boolean }[] {
  const known = new Set(posts.map((p) => p.id));
  const answers = (id: string) => posts.filter((p) => p.reply_to === id).reverse();
  return posts.filter((p) => p.reply_to === null || !known.has(p.reply_to))
    .flatMap((post) => [{ post, depth: 0 as const, orphan: post.reply_to !== null }, ...answers(post.id).map((answer) => ({ post: answer, depth: 1 as const, orphan: false }))]);
}

function Conversation({ account, signInAgain }: Allowed) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [older, setOlder] = useState<Post[]>([]);
  const [allShown, setAllShown] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [moreFailed, setMoreFailed] = useState<Problem | null>(null);
  const { data, problem, reload } = useRemote(async () => {
    const circle = (await get<{ items: Circle[] }>(account, "/v1/circles")).items.find((c) => c.id === id && c.your_name !== null) ?? null;
    const closed = !circle || circle.state === "closed";
    return { circle, closed, posts: closed ? [] : (await get<{ items: Post[] }>(account, `/v1/circles/${id}/posts`)).items };
  }, { FORBIDDEN: t.notMember });
  // Posts further back were fetched before a change, so they are fetched again when wanted.
  const refresh = async () => { setOlder([]); setAllShown(false); setMoreFailed(null); await reload(); };
  const { act, busy, problem: failed, done } = useCommand(refresh, { FORBIDDEN: t.writeRefused, CONFLICT: t.unstaffed, RATE_LIMITED: t.tooMuch });
  const [text, setText] = useState("");
  const [answering, setAnswering] = useState<Post | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [category, setCategory] = useState("harassment");

  if (!data) return <Screen back title={t.title}>{problem ? <><Trouble problem={problem} onSignIn={signInAgain} onRetry={() => void reload()} /><Group><RowLink label={t.safety} onPress={() => router.push("/online/circle-safety")} /></Group></> : <Loading />}</Screen>;
  const { circle } = data;
  if (!circle || data.closed) return <Screen back title={circle?.name ?? t.title}><Txt>{circle ? t.closed : t.notMember}</Txt></Screen>;

  const shown = [...data.posts, ...older.filter((p) => !data.posts.some((q) => q.id === p.id))];
  const mayWrite = circle.state === "open" && circle.open_for_writing;
  const write = () => {
    const words = text.trim();
    setMissing(words ? null : t.needText);
    if (!words) return;
    void act("write", async () => {
      const { state } = await post<{ state: string }>(account, `/v1/circles/${id}/posts`, { text: words, ...(answering ? { reply_to: answering.id } : {}) });
      setText("");
      setAnswering(null);
      return state === "held" ? t.held : t.posted;
    });
  };
  // Not a command: that would fetch the first posts again and drop these.
  const more = async () => {
    setFetching(true);
    try {
      const { items } = await get<{ items: Post[] }>(account, `/v1/circles/${id}/posts?before=${encodeURIComponent(shown.at(-1)!.created_at)}`);
      setOlder((now) => [...now, ...items]);
      setAllShown(items.length < PAGE);
    } catch (error) {
      setMoreFailed(onlineProblem(error));
    }
    setFetching(false);
  };
  const close = () => setAsking(null);
  const about = asking && "post" in asking ? asking.post : null;

  return (
    <Screen back title={circle.name}>
      <Txt tone="mutedText">{t.as(circle.your_name!)}</Txt>
      <Trouble problem={failed ?? problem} onSignIn={signInAgain} onRetry={failed ? undefined : () => void reload()} />
      {done ? <Notice tone="success">{done}</Notice> : null}
      {mayWrite ? (
        <View style={{ gap: 12 }}>
          {answering ? <Txt variant="small" tone="mutedText">{t.replyTo(answering.alias)}</Txt> : null}
          <Field label={answering ? t.answer : t.write} value={text} onChangeText={setText} error={missing} multiline minHeight={96} maxLength={2000} />
          <Button label={t.post} busy={busy === "write"} onPress={write} />
          {answering ? <Button kind="quiet" label={copy.common.cancel} onPress={() => setAnswering(null)} /> : null}
        </View>
      ) : <Notice tone="info">{circle.state === "open" ? t.unstaffed : t.paused}</Notice>}

      {shown.length === 0 ? <Txt tone="mutedText">{t.noPosts}</Txt> : null}
      {arrange(shown).map(({ post: p, depth, orphan }) => {
        const who = p.mine ? `${p.alias} (${t.you})` : p.alias;
        const label = (action: string) => `${action}: ${p.alias}, ${momentOf(p.created_at)}`;
        return (
          <Card key={p.id} style={depth ? { marginLeft: 24 } : undefined}>
            <View>
              <Txt variant="strong">{who}</Txt>
              <Txt variant="small" tone="mutedText">{momentOf(p.created_at)}</Txt>
            </View>
            {orphan ? <Txt variant="small" tone="mutedText">{t.earlier}</Txt> : null}
            <Txt>{p.body}</Txt>
            {p.state === "held" ? <Notice tone="info">{t.waiting}</Notice> : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
              {mayWrite && p.state === "visible" ? <Button kind="quiet" label={t.reply} accessibilityLabel={label(t.reply)} onPress={() => { setAnswering(p); setMissing(null); }} /> : null}
              {p.mine ? <Button kind="quiet" label={t.takeBack} accessibilityLabel={label(t.takeBack)} onPress={() => setAsking({ what: "take_back", post: p })} /> : (
                <>
                  <Button kind="quiet" label={t.report} accessibilityLabel={label(t.report)} onPress={() => setAsking({ what: "report", post: p })} />
                  <Button kind="quiet" label={t.block} accessibilityLabel={label(t.block)} onPress={() => setAsking({ what: "block", post: p })} />
                </>
              )}
            </View>
          </Card>
        );
      })}
      {data.posts.length >= PAGE && !allShown ? <Button kind="secondary" label={t.more} busy={fetching} onPress={() => void more()} /> : null}
      <Trouble problem={moreFailed} onSignIn={signInAgain} />

      <View>
        {circle.kind === "circle" ? <Button kind="danger" label={t.leave} onPress={() => setAsking({ what: "leave" })} /> : null}
        <Group><RowLink label={t.safety} onPress={() => router.push("/online/circle-safety")} /></Group>
      </View>

      <Dialog open={asking?.what === "take_back"} danger title={t.takeBackTitle} body={t.takeBackBody} confirm={t.takeBack} onClose={close}
        onConfirm={() => { close(); void act("take_back", () => post(account, `/v1/posts/${about!.id}/withdraw`)); }} />
      <Dialog open={asking?.what === "report"} title={t.reportTitle} body={t.reportBody} confirm={t.reportSend} onClose={close}
        onConfirm={() => { close(); void act("report", async () => { await post(account, `/v1/posts/${about!.id}/report`, { category }); return t.reported; }); }}>
        <ChipRow radio label={t.reportTitle}>
          {Object.entries(t.concerns).map(([key, label]) => <Chip key={key} radio label={label} selected={category === key} onPress={() => setCategory(key)} />)}
        </ChipRow>
      </Dialog>
      <Dialog open={asking?.what === "block"} danger title={t.blockTitle(about?.alias ?? "")} body={t.blockBody} confirm={t.block} onClose={close}
        onConfirm={() => { close(); void act("block", async () => { await post(account, `/v1/members/${about!.member_id}/block`); return t.blocked(about!.alias); }); }} />
      <Dialog open={asking?.what === "leave"} danger title={t.leaveTitle} body={t.leaveBody} confirm={t.leave} onClose={close}
        onConfirm={() => { close(); void act("leave", () => post(account, `/v1/circles/${id}/leave`)).then((left) => { if (left) router.dismissTo("/online/circles"); }); }} />
    </Screen>
  );
}
