import { useState } from "react";
import { GameButton } from "../../components/GameButton";
import { useSocialStore } from "../../store/social/socialStore";
import type { HarborBook } from "./harborRelationships";
import type { ContactId } from "./conversationModel";
import type { SocialCommand } from "./types";

type Story = {
  id: string; title: string; theme: string; opening: string; playful: string; sincere: string;
  playfulReply: string; sincereReply: string; offer: string; accept: string; decline: string;
  together: string; solo: string;
};
type Award = { id: string; name: string; goal: string; count: number; target: number };
type Journal = {
  relationships: HarborBook; stories: Story[]; awards: Award[];
  pending: { id: string; playful: boolean } | null;
  history: Record<string, { accepted: boolean; declined: boolean }>;
  ending: string | null;
};
type Op = "open" | "playful" | "sincere" | "accept" | "decline" | "cancel" | "equip";

export function RomanceJournal({ book, resident, name, command, busy, owner }: {
  book: HarborBook; resident: ContactId; name: string; command: SocialCommand; busy: boolean; owner: string;
}) {
  const [data, setData] = useState<Journal | null>(null);
  const [page, setPage] = useState<"stories" | "titles">("stories");
  const [current, setCurrent] = useState("");
  const [awardId, setAwardId] = useState("");
  const [earned, setEarned] = useState<string[]>([]);
  const bond = book.contacts[resident];
  const dating = bond.romance === "dating" && bond.mood !== "away";
  const selected = data?.stories.find(s => s.id === (data.pending?.id ?? current)) ?? data?.stories[0];
  const award = data?.awards.find(a => a.id === awardId) ?? data?.awards[0];
  async function turn(op: Op, id = "") {
    if (busy) return;
    const reply = await command("harbor_romance", { career: book.career, resident, revision: book.revision, op, id },
      op === "open" ? "Journal opened" : op === "equip" ? "Title updated" : "Story saved");
    const next = reply as Journal | null;
    if (!next || next.relationships?.career !== book.career ||
        next.relationships.revision !== book.revision + (op === "open" ? 0 : 1) ||
        !next.stories?.length || !next.awards?.length) return;
    const before = data?.awards.filter(a => a.count >= a.target).map(a => a.id) ?? [];
    setEarned(op === "accept" || op === "decline" ? next.awards
      .filter(a => a.count >= a.target && !before.includes(a.id)).map(a => a.name) : []);
    if (op === "open") {
      setPage(dating ? "stories" : "titles");
      setAwardId(next.awards.find(a => a.name === next.relationships.title)?.id ?? "");
    }
    if (next.pending) setCurrent(next.pending.id);
    setData(next);
    useSocialStore.setState(state => {
      const v = state.view;
      if (v?.profile.id !== owner || v.profile.active_character_id !== book.career ||
          (v.relationships?.revision ?? -1) >= next.relationships.revision) return state;
      return { view: { ...v, relationships: next.relationships } };
    });
  }

  if (!data || !selected || !award || data.relationships.revision !== book.revision) {
    return <GameButton variant="menu" disabled={busy} onPress={() => void turn("open")}>
      Stories &amp; titles{book.title ? " · " + book.title : ""}
    </GameButton>;
  }
  const result = data.history[selected.id];
  const done = result?.accepted && result.declined;
  const pending = data.pending;
  const unlocked = award.count >= award.target;
  const equipped = award.name === book.title;
  return <section className="romance-journal" aria-label="Stories and titles">
    <div className="contact-actions" data-controller-row>
      <GameButton variant="menu" selected={page === "stories"} disabled={busy} onPress={() => setPage("stories")}>Date stories</GameButton>
      <GameButton variant="menu" selected={page === "titles"} disabled={busy} onPress={() => setPage("titles")}>Titles · {data.awards.filter(a => a.count >= a.target).length}/{data.awards.length}</GameButton>
      <GameButton variant="menu" disabled={busy} onPress={() => setData(null)}>Close</GameButton>
    </div>
    {earned.length > 0 && <strong role="status">New titles · {earned.join(" · ")}</strong>}
    {page === "titles" ? <>
      <p className="contact-notice">Public title · {book.title ?? "None"}. Progress stays private.</p>
      <label>Achievement
        <select disabled={busy} value={award.id} onChange={e => setAwardId(e.target.value)}>
          {data.awards.map(a => <option key={a.id} value={a.id}>{a.name} · {a.count >= a.target ? "Earned" : a.count + "/" + a.target}</option>)}
        </select>
      </label>
      <p>{award.goal} · {Math.min(award.count, award.target)}/{award.target}</p>
      <progress value={Math.min(award.count, award.target)} max={award.target} aria-label={award.name} />
      <div className="contact-actions" data-controller-row>
        <GameButton variant="menu" disabled={busy || !unlocked || equipped} onPress={() => void turn("equip", award.id)}>
          {equipped ? "Equipped" : unlocked ? "Show title" : "Locked"}
        </GameButton>
        {book.title && <GameButton variant="menu" disabled={busy} onPress={() => void turn("equip")}>Hide title</GameButton>}
      </div>
    </> : !dating ? <p>Start dating {name} or catch up after an absence to play these stories.</p> : <>
      <label>Date story with {name}
        <select value={selected.id} disabled={busy || !!pending} onChange={e => {
          setCurrent(e.target.value);
          setData({ ...data, ending: null });
          setEarned([]);
        }}>
          {data.stories.map(s => <option key={s.id} value={s.id}>{s.theme} · {s.title}
            {data.history[s.id]?.accepted ? " ✓" : ""}{data.history[s.id]?.declined ? " · Passed" : ""}</option>)}
        </select>
      </label>
      {data.ending && <p role="status">{data.ending}</p>}
      {done ? <p className="contact-notice">Both endings collected. Choose another story.</p> : pending ? <>
        <p>{pending.playful ? selected.playfulReply : selected.sincereReply}</p>
        <p>{selected.offer}</p>
        <div className="contact-actions" data-controller-row>
          {!result?.accepted && <GameButton variant="menu" disabled={busy} onPress={() => void turn("accept", selected.id)}>{selected.accept}</GameButton>}
          {!result?.declined && <GameButton variant="menu" disabled={busy} onPress={() => void turn("decline", selected.id)}>{selected.decline}</GameButton>}
          <GameButton variant="menu" disabled={busy} onPress={() => void turn("cancel")}>Leave story</GameButton>
        </div>
      </> : <>
        {result && <p className="contact-notice">Replay for the other ending. The first date counts once.</p>}
        <p>{selected.opening}</p>
        <div className="contact-actions" data-controller-row>
          <GameButton variant="menu" disabled={busy} onPress={() => void turn("playful", selected.id)}>{selected.playful}</GameButton>
          <GameButton variant="menu" disabled={busy} onPress={() => void turn("sincere", selected.id)}>{selected.sincere}</GameButton>
        </div>
      </>}
    </>}
  </section>;
}
