import type { ContactId, ConversationBook, Relationship } from "./conversationModel";

type Bond = Relationship & {
  taken: boolean;
  mood: "none" | "close" | "missing" | "distant" | "away" | "reconsidering";
  until: number | null;
  left: "silence" | "moved_on" | null;
};
export type Rumor = {
  resident: "inez" | "ren";
  kind: "together" | "split" | "moved_on";
  retold: boolean;
  at: number;
};
export type HarborBook = ConversationBook & {
  title?: string | null;
  career: string;
  revision: number;
  contacts: Record<ContactId, Bond>;
  news: Rumor[];
};

export function relationshipNote(b: Bond) {
  if (b.left === "moved_on") return "I met someone I liked. We hadn’t spoken in weeks. I decided to move on.";
  if (b.left === "silence") return "I waited for you to call. Eventually I had to stop waiting. We’re over.";
  if (b.taken) return "I’m seeing someone. We can still be friends.";
  if (!b.until) return "";
  const date = new Date(b.until * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const prompt = {
    missing: "I miss you. Can we talk?",
    distant: "It’s been weeks. Are we still doing this?",
    reconsidering: "I’ve met someone. I need to know if you’re still in this.",
    away: "I’ll give you that extra month. Call when you’re back.",
    close: "Keep in touch.",
    none: "",
  }[b.mood];
  return prompt + " Catch up before " + date + ".";
}

// Authored public facts only. Never interpolate profile IDs, names or private chat.
export function gossipLine(r: Rumor) {
  if (r.resident === "inez") {
    if (r.kind === "together") return r.retold ? "Maru says Inez cleared a whole shelf for a second coffee mug. That’s serious." : "Inez put up the closed sign early. Somebody finally got that coffee date.";
    if (r.kind === "moved_on") return r.retold ? "The story at the pier is that Inez met somebody new. Nobody knows who." : "Inez told Maru she’s moving on. Apparently a new face got her thinking.";
    return r.retold ? "The night market has a theory about that empty chair. Inez says to mind your business." : "One coffee at the parts shop this morning. Inez is single again.";
  }
  if (r.kind === "together") return r.retold ? "The hill crew swears Ren booked a table for two. First time anyone’s seen her make a reservation." : "Ren canceled a practice lap for a date. Somebody check the timing board.";
  if (r.kind === "moved_on") return r.retold ? "Rumor on the hill is someone caught Ren’s eye. She hasn’t said who." : "Ren called it quits. She said meeting someone else made things clear.";
  return r.retold ? "The hill crew blames the breakup on lap times. Ren says that’s the slowest theory yet." : "Ren’s single again. She’s taking the long road home tonight.";
}

export function radioRumor(r: Rumor, spanish: boolean) {
  if (!spanish) return gossipLine(r);
  const name = r.resident === "inez" ? "Inez" : "Ren";
  if (r.kind === "together") return r.retold
    ? "Dicen que " + name + " ya hasta dejó libre el asiento del copiloto. ¡Eso va en serio!"
    : "Me cuentan que " + name + " tiene una cita. ¡Por fin nos hacen caso en este programa!";
  if (r.kind === "moved_on") return r.retold
    ? "¿Que " + name + " conoció a alguien? Aquí ya inventaron hasta la boda."
    : name + " decidió terminar la relación. Al parecer, alguien le movió el piso.";
  return r.retold
    ? "Ya van tres versiones de la ruptura de " + name + ". Y dos se las inventó mi compañero."
    : "Se acabó la historia de amor de " + name + ". Hoy toca dedicarle una de despecho.";
}
