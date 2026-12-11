import { useState } from "react";
import { RomanceJournal } from "./RomanceJournal";
import { GameButton } from "../../components/GameButton";
import { MenuIcon, type MenuIconName } from "../../components/menus/MenuIcon";
import type { CharacterPersonality } from "../characters/characterPersonality";
import {
  CONTACTS, availableActions, converse, decodeBook, emptyBook, friendshipLabel, relationshipFor,
  type ContactId, type ConversationAction, type Exchange, type Temperament,
} from "./conversationModel";
import { useSocialStore } from "../../store/social/socialStore";
import { gossipLine, relationshipNote, type HarborBook } from "./harborRelationships";
import "./contactsPage.css";
import { calendar, life, lifeKey } from "./harborLives";

const labels: Record<ConversationAction, string> = {
  cars: "Talk cars", city: "Talk about the city", work: "Ask about work", story: "Tell a harbor story", auctionStory: "Tell an auction story",
  challenge: "Talk rivalry", flirt: "Flirt", date: "Ask out", breakup: "Stop dating",
};
const emblems: Partial<Record<string, MenuIconName>> = {
  Cars: "vehicles", Harbor: "open_world", Work: "garage", "Missed turn": "explore", Coffee: "other", "City lights": "open_world",
  Auction: "career", "Brass key": "other", "Locked booth": "garage",
  "Friendly competition": "career", Spark: "appearance", "Rival lovers": "career", Dating: "social",
};
const temperamentFor = (personality?: CharacterPersonality): Temperament =>
  personality === "shy" || personality === "stoic" ? "reserved" :
    personality === "playful" || personality === "racer" || personality === "performer" ? "playful" : "direct";

function loadBook(key: string) {
  try { return decodeBook(localStorage.getItem(key)); } catch { return emptyBook(); }
}

export function ContactsPage({ owner, slot, speaker, personality, command, busy }: {
  owner: string; slot: string; speaker: string; personality?: CharacterPersonality; busy: boolean;
  command: (action: string, fields: Record<string, unknown>, success: string) => Promise<Record<string, unknown> | null>;
}) {
  const [journal] = useState(() => loadBook("avensky-relationships-v1:" + JSON.stringify([owner, slot])));
  const [time, setTime] = useState(() => calendar(lifeKey(owner, slot)));
  const book = useSocialStore(s => s.view?.relationships);
  const [selected, setSelected] = useState<ContactId>("inez");
  const [latest, setLatest] = useState<{ revision: number; exchange: Exchange } | null>(null);
  if (!book || book.career !== slot) return <p role="status">Waiting for Harbor contacts. Refresh to reconnect.</p>;
  const contact = CONTACTS.find(item => item.id === selected) ?? CONTACTS[0];
  const relation = book.contacts[selected];
  const note = relationshipNote(relation);
  const past = journal.contacts[selected];
  const rumor = book.news.find(entry => entry.resident === selected);
  const talk = async (intent: ConversationAction | "away" | "catchUp" | "open" | "exclusive") => {
    if (busy) return;
    const response = await command("harbor_contact", { career: slot, revision: book.revision, resident: selected, intent }, "Conversation saved");
    const next = response?.relationships as HarborBook | undefined;
    if (!next || next.career !== slot || next.revision !== book.revision + 1) return;
    // A reliable response can arrive before its replaceable social snapshot.
    useSocialStore.setState(s => {
      const v = s.view;
      if (v?.profile.id !== owner || v.profile.active_character_id !== slot || (v.relationships?.revision ?? -1) >= next.revision) return s;
      return { view: { ...v, relationships: next } };
    });
    if (intent === "open" || intent === "exclusive") return;
    const current = calendar(lifeKey(owner, slot));
    setTime(current);
    const confirmed = next.contacts[selected];
    let exchange: Exchange;
    if (intent === "catchUp") {
      const story = life(selected, current, confirmed.romance);
      exchange = { player: "How’s your day been?", reply: story.reply, thoughts: [story.role ?? contact.role] };
    } else if (intent === "away") {
      exchange = { player: "I’ll be away for a while.", reply: "Thanks for letting me know. I’ll save you an extra month.", thoughts: ["Time apart"] };
    } else {
      const result = converse(book, contact, intent, temperamentFor(personality));
      if (!result.exchange) return;
      exchange = result.exchange;
      if (response?.outcome === "taken") {
        exchange.reply = "I’m with someone. I need to sort out my own feelings first.";
        exchange.thoughts = ["Unavailable"];
      } else if (response?.outcome === "slow") {
        exchange.reply = "I need to get to know you a little better.";
        exchange.thoughts = ["Taking it slow"];
      } else if (intent === "flirt" && confirmed.reciprocated && !relation.reciprocated) {
        exchange.reply = contact.flirt;
        exchange.thoughts = ["Spark"];
      }
    }
    setLatest({ revision: next.revision, exchange });
  };

  const state = [
    friendshipLabel(relation.rapport),
    relation.rivalry >= 36 && relation.romance !== "dating" ? "Rival" : "",
    relation.romance === "dating" ? relation.rivalry >= 36 ? "Rival lovers" : "Dating" : relation.romance === "ex" ? "Exes" : "",
  ].filter(Boolean).join(" · ");

  return (
    <div className="contacts-page">
      <section className="contacts-page-list" aria-label="Harbor contacts" data-controller-row>
        {CONTACTS.map(item => {
          const history = relationshipFor(book, item.id);
          return <GameButton key={item.id} variant="menu" className="contact-tile" disabled={busy} selected={selected === item.id}
            aria-pressed={selected === item.id} onPress={() => {
              if (selected !== item.id) { setSelected(item.id); setLatest(null); }
            }}>
            <strong>{item.name}</strong>
            <small>{life(item.id, time).role ?? item.role}</small>
            <small>{friendshipLabel(history.rapport)}{history.romance === "dating" ? " · Dating" : history.romance === "ex" ? " · Exes" : book.contacts[item.id].taken ? " · Seeing someone" : ""}</small>
          </GameButton>;
        })}
      </section>
      <section className="contact-conversation menu-panel-frame" aria-label={`Conversation with ${contact.name}`}>
        <header className="contact-conversation-heading">
          <div>
            <h2>{contact.name}</h2>
            <p>{state}</p>
          </div>
          <GameButton variant="menu" aria-label={`Dating preference, ${book.preference === "open" ? "open" : "exclusive"}`}
            disabled={busy} onPress={() => void talk(book.preference === "open" ? "exclusive" : "open")}>{book.preference === "open" ? "Open dating" : "Exclusive dating"}</GameButton>
        </header>
        {note && <p className="contact-notice" role="status">{note}</p>}
        <div className="contact-exchange" aria-live="polite" aria-atomic="true">
          {latest && <>
            <div className="contact-thoughts" key={`${selected}-${latest.revision}`} aria-label="Conversation thoughts">
              {latest.exchange.thoughts.map((thought, index) =>
                <span className="contact-thought" key={thought} style={{ animationDelay: `${index * 180}ms` }}>
                  <MenuIcon name={emblems[thought] ?? "social"} />{thought}
                </span>
              )}
            </div>
            <p><strong>{speaker}</strong>{latest.exchange.player}</p>
          </>}
          <p><strong>{contact.name}</strong>{latest?.exchange.reply ?? contact.hello}</p>
        </div>
        <div className="contact-actions" data-controller-row aria-label="Conversation options">
          <GameButton variant="menu" disabled={busy} onPress={() => void talk("catchUp")}>Catch up</GameButton>
          {relation.romance === "dating" && relation.mood !== "away" &&
            <GameButton variant="menu" disabled={busy} onPress={() => void talk("away")}>I’ll be away</GameButton>}
          {availableActions(book, contact).map(action =>
            <GameButton key={action} variant="menu" disabled={busy} onPress={() => void talk(action)}>{labels[action]}</GameButton>
          )}
        </div>
        <RomanceJournal key={selected} book={book} resident={selected} name={contact.name}
          command={command} busy={busy} owner={owner} />
        {rumor && <p className="contact-notice"><strong>Harbor gossip · </strong>{gossipLine(rumor)}</p>}
        {past && <p className="contact-notice">Earlier device journal · {friendshipLabel(past.rapport)} · {past.romance === "dating" ? "Former local date" : past.romance === "ex" ? "Exes" : "Friends"} · Archived before shared dating</p>}
      </section>
    </div>
  );
}
