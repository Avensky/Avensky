import { useState } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon, type MenuIconName } from "../../components/menus/MenuIcon";
import type { CharacterPersonality } from "../characters/characterPersonality";
import {
  CONTACTS, availableActions, changePreference, converse, decodeBook, emptyBook, friendshipLabel, relationshipFor,
  type ContactId, type ConversationAction, type ConversationBook, type Exchange, type Temperament,
} from "./conversationModel";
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

export function ContactsPage({ owner, slot, speaker, personality }: {
  owner: string; slot: string; speaker: string; personality?: CharacterPersonality;
}) {
  const key = "avensky-relationships-v1:" + JSON.stringify([owner, slot]);
  const [time, setTime] = useState(() => calendar(lifeKey(owner, slot)));
  const [book, setBook] = useState(() => loadBook(key));
  const [selected, setSelected] = useState<ContactId>("inez");
  const [latest, setLatest] = useState<{ revision: number; exchange: Exchange } | null>(null);
  const [notice, setNotice] = useState("");
  const contact = CONTACTS.find(item => item.id === selected) ?? CONTACTS[0];
  const relation = relationshipFor(book, selected);

  function save(next: ConversationBook) {
    setBook(next);
    try {
      localStorage.setItem(key, JSON.stringify({ version: 1, ...next }));
      setNotice("");
    } catch {
      setNotice("Relationship changes could not be saved on this device.");
    }
  }

  function catchUp() {
    const current = calendar(lifeKey(owner, slot));
    setTime(current);
    const { reply, role } = life(selected, current, relation.romance);
    const exchange = { player: "How’s your day been?", reply, thoughts: [role ?? contact.role] };
    setLatest(previous => ({ revision: (previous?.revision ?? 0) + 1, exchange }));
  }

  function talk(action: ConversationAction) {
    const result = converse(book, contact, action, temperamentFor(personality));
    if (!result.exchange) return;
    save(result.book);
    const exchange = result.exchange;
    setLatest(previous => ({ revision: (previous?.revision ?? 0) + 1, exchange }));
  }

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
          return <GameButton key={item.id} variant="menu" className="contact-tile" selected={selected === item.id}
            aria-pressed={selected === item.id} onPress={() => {
              if (selected !== item.id) { setSelected(item.id); setLatest(null); }
            }}>
            <strong>{item.name}</strong>
            <small>{life(item.id, time).role ?? item.role}</small>
            <small>{friendshipLabel(history.rapport)}{history.romance === "dating" ? " · Dating" : history.romance === "ex" ? " · Exes" : ""}</small>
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
            onPress={() => {
              const next = changePreference(book, book.preference === "open" ? "exclusive" : "open");
              if (next === book) { setNotice("End one relationship before switching to exclusive dating."); return; }
              save(next);
            }}>{book.preference === "open" ? "Open dating" : "Exclusive dating"}</GameButton>
        </header>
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
          <GameButton variant="menu" onPress={catchUp}>Catch up</GameButton>
          {availableActions(book, contact).map(action =>
            <GameButton key={action} variant="menu" onPress={() => talk(action)}>{labels[action]}</GameButton>
          )}
        </div>
        {notice && <p className="contact-notice" role="status">{notice}</p>}
      </section>
    </div>
  );
}
