export type Temperament = "reserved" | "playful" | "direct";
export type DatingPreference = "exclusive" | "open";
export type Romance = "none" | "dating" | "ex";
export type Topic = "cars" | "city" | "work";
export type ConversationAction = Topic | "story" | "auctionStory" | "challenge" | "flirt" | "date" | "breakup";

export const CONTACTS = [
  { id: "inez", name: "Inez", role: "Parts shop owner", interest: "work", dating: "exclusive", chemistry: "direct",
    hello: "If you’re here about that alternator, I finally found one.", topic: "Most people ask what it costs. You asked how to fix it.",
    story: "I’m putting the kettle on. You can tell me how it ends.", flirt: "I was starting to wonder if you ever would.",
    date: "Coffee after close. I’d like that." },
  { id: "dev", name: "Dev", role: "Auction host", interest: "cars", dating: "open", chemistry: "playful",
    hello: "A wagon came through today with the original paperwork still in it.", topic: "You noticed the old service stamps too? That’s where the story is.",
    story: "That beats the story anyone told about the cargo van.", flirt: "Okay, you’ve got my attention. Keep going.",
    date: "Yes. And let’s be clear with each other about who else we see." },
  { id: "ren", name: "Ren", role: "Rival driver", interest: "cars", dating: "exclusive", chemistry: "direct",
    hello: "I saw where you braked last time. Bold choice.", topic: "Come by the timing board later. I’ll show you where I lost the lap.",
    story: "I thought you were going to say you hit the barrier. I’m invested now.", flirt: "All right. That worked. Act surprised.",
    date: "Dinner, then. We can argue about the racing line in person." },
  { id: "sol", name: "Sol", role: "Harbor regular", interest: "city", dating: "open", chemistry: "reserved",
    hello: "The harbor’s better once the shops close. You ever stay that late?", topic: "I know the bench you mean. The ferries look close enough to touch.",
    story: "That sounds like the kind of night you remember years later.", flirt: "I like this side of you. It sneaks up.",
    date: "I’d love to. Come walk the pier with me." },
] as const satisfies ReadonlyArray<{
  id: string; name: string; role: string; interest: Topic; dating: DatingPreference;
  chemistry: Temperament; hello: string; topic: string; story: string; flirt: string; date: string;
}>;

export type Contact = typeof CONTACTS[number];
export type ContactId = Contact["id"];
export type Relationship = {
  rapport: number; rivalry: number; reciprocated: boolean; romance: Romance;
  lastAction: ConversationAction | null;
};
export type ConversationBook = { preference: DatingPreference; contacts: Partial<Record<ContactId, Relationship>> };
export type Exchange = { player: string; reply: string; thoughts: string[] };

const fresh: Relationship = { rapport: 0, rivalry: 0, reciprocated: false, romance: "none", lastAction: null };
const clamp = (value: number) => Math.max(0, Math.min(100, value));
const topics = ["cars", "city", "work"] as const;
const actions = [...topics, "story", "auctionStory", "challenge", "flirt", "date", "breakup"] as const;

export function emptyBook(): ConversationBook {
  return { preference: "exclusive", contacts: {} };
}

export function relationshipFor(book: ConversationBook, id: ContactId) {
  return book.contacts[id] ?? fresh;
}

export function friendshipLabel(rapport: number) {
  return rapport >= 65 ? "Close friend" : rapport >= 36 ? "Friend" : rapport >= 15 ? "Acquaintance" : "Stranger";
}

function partners(book: ConversationBook, excluded?: ContactId) {
  return CONTACTS.filter(({ id }) => id !== excluded && relationshipFor(book, id).romance === "dating");
}

export function changePreference(book: ConversationBook, preference: DatingPreference) {
  if (preference === "exclusive" && partners(book).length > 1) return book;
  return { ...book, preference };
}

export function availableActions(book: ConversationBook, contact: Contact): ConversationAction[] {
  const relation = relationshipFor(book, contact.id);
  const options: ConversationAction[] = [...topics, "story", "auctionStory", "challenge"];
  if (relation.rapport >= 36) options.push("flirt");
  if (relation.romance === "dating") options.push("breakup");
  else if (relation.rapport >= 52 && relation.reciprocated) options.push("date");
  return options;
}

const lines: Record<ConversationAction, string> = {
  cars: "What would you drive all the way up the coast?",
  city: "Where do you go when you want the city to yourself?",
  work: "What’s been keeping you busy lately?",
  story: "I missed a turn by the harbor and met a driver making coffee out of the back of a wagon. We watched the whole skyline come on.",
  auctionStory: "A bidder bought a whole crate for the brass key inside. Turns out it opened the booth where the auctioneer was sitting.",
  challenge: "I think I’ve got you on the next run. Want to find out?",
  flirt: "I keep finding reasons to come back here. You’re a pretty good one.",
  date: "Want to spend an evening together? Just us?",
  breakup: "I’d rather stop dating. I still care about you and I’d like us to stay friends.",
};
const stories = {
  reserved: "I got turned around at the harbor. Someone shared their coffee. We sat for a while and watched the skyline light up.",
  playful: "I took a wrong turn, bought a coffee out of a wagon, and accidentally found the best view in the city.",
  direct: lines.story,
};
const flirts = {
  reserved: "I like it here when you’re here. I wanted you to know that.",
  playful: "I was going to play it cool. How long do you think I lasted?",
  direct: lines.flirt,
};

const auctionReactions: Record<ContactId, string> = {
  inez: "I'd buy the crate just to have the right key for once.",
  dev: "That was my booth. I still owe that bidder a drink.",
  ren: "Depends what they paid. Might have been a smart bid.",
  sol: "Imagine being the auctioneer and hearing that lock turn.",
};

export function converse(book: ConversationBook, contact: Contact, action: ConversationAction, temperament: Temperament) {
  if (!availableActions(book, contact).includes(action)) return { book, exchange: null };

  const previous = relationshipFor(book, contact.id);
  const relation = { ...previous, lastAction: action };
  const repeat = previous.lastAction === action;
  const exchange: Exchange = { player: lines[action], reply: contact.hello, thoughts: [] };

  switch (action) {
    case "cars":
    case "city":
    case "work":
      relation.rapport += repeat ? 0 : action === contact.interest ? 14 : 8;
      exchange.reply = repeat ? "We covered that a minute ago. Tell me something else." :
        action === contact.interest ? contact.topic : "I’m curious how you got into that.";
      exchange.thoughts = [action === "cars" ? "Cars" : action === "city" ? "Harbor" : "Work"];
      break;
    case "story":
      relation.rapport += repeat ? 0 : temperament === "playful" ? 14 : 10;
      exchange.player = stories[temperament];
      exchange.reply = repeat ? "I remember that one. Have you got another?" : contact.story;
      exchange.thoughts = ["Missed turn", "Coffee", "City lights"];
      break;
    case "auctionStory":
      relation.rapport += repeat ? 0 : contact.id === "dev" ? 14 : 9;
      exchange.reply = repeat ? "I remember the key. What else happened?" : auctionReactions[contact.id];
      exchange.thoughts = ["Auction", "Brass key", "Locked booth"];
      break;
    case "challenge":
      relation.rivalry += repeat ? 0 : 18;
      relation.rapport += repeat ? 0 : contact.id === "ren" ? 10 : 4;
      exchange.reply = repeat ? "I heard you the first time. See you out there." :
        contact.id === "ren" ? "Name the time. I’ll give you the outside lane." : "You’re on. Keep it friendly.";
      exchange.thoughts = ["Friendly competition"];
      break;
    case "flirt":
      exchange.player = flirts[temperament];
      if (!previous.reciprocated && temperament !== contact.chemistry && previous.rapport < 60) {
        exchange.reply = "That's sweet. I'd like to get to know you a little better first.";
        exchange.thoughts = ["Taking it slow"];
        break;
      }
      relation.reciprocated = true;
      relation.rapport += repeat ? 0 : 9;
      exchange.reply = repeat ? "You always get that look right before you say something sweet." : contact.flirt;
      exchange.thoughts = ["Spark"];
      break;
    case "date": {
      const others = partners(book, contact.id);
      if (others.length && (book.preference === "exclusive" || contact.dating === "exclusive" || others.some(other => other.dating === "exclusive"))) {
        exchange.reply = "I think we want different things right now. I’d still like to see you as a friend.";
        exchange.thoughts = ["Different expectations"];
      } else {
        relation.romance = "dating";
        exchange.reply = contact.date;
        exchange.thoughts = [relation.rivalry >= 36 ? "Rival lovers" : "Dating"];
      }
      break;
    }
    case "breakup":
      relation.romance = "ex";
      relation.reciprocated = false;
      exchange.reply = "I can do that. I’d still like to hear how the next run goes.";
      exchange.thoughts = ["Exes", "Still friends"];
      break;
  }

  relation.rapport = clamp(relation.rapport);
  relation.rivalry = clamp(relation.rivalry);
  return { book: { ...book, contacts: { ...book.contacts, [contact.id]: relation } }, exchange };
}

export function decodeBook(raw: string | null): ConversationBook {
  try {
    const value = JSON.parse(raw ?? "null");
    if (value?.version !== 1) return emptyBook();
    const book = emptyBook();
    book.preference = value.preference === "open" ? "open" : "exclusive";
    for (const { id } of CONTACTS) {
      const relation = value.contacts?.[id];
      if (!relation || !Number.isInteger(relation.rapport) || !Number.isInteger(relation.rivalry)) continue;
      book.contacts[id] = {
        rapport: clamp(relation.rapport), rivalry: clamp(relation.rivalry),
        romance: relation.romance === "dating" || relation.romance === "ex" ? relation.romance : "none",
        reciprocated: relation.reciprocated === true,
        lastAction: actions.includes(relation.lastAction) ? relation.lastAction : null,
      };
    }
    return book;
  } catch {
    return emptyBook();
  }
}
