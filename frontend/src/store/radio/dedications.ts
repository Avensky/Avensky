import type { ContactId } from "../../game/social/conversationModel";
import type { HarborBook } from "../../game/social/harborRelationships";
import type { DjCue } from "./djProgram";

const messages = {
  inez: [
    ["You held the flashlight for an hour. You earned the aux cord.", "Me alumbraste con la linterna una hora. Hoy tú escoges la música."],
    ["I locked up early. Come get me before I find something else to fix.", "Cerré temprano, mi amor. Ven por mí antes de que encuentre otra cosa que arreglar."],
    ["I miss your cold coffee on my counter. Call when you can.", "Extraño hasta tu café frío en el mostrador. Llámame cuando puedas."],
  ],
  ren: [
    ["That last corner was clean. If anyone asks, I never said that.", "Te salió perfecta la última curva. Si preguntan, yo no dije nada."],
    ["You pick the route. I get to pick where we go for breakfast.", "Tú escoge la ruta. Ahora me toca escoger dónde desayunamos."],
    ["I keep checking my mirrors for you. How about another lap?", "Te sigo buscando en el retrovisor. ¿Damos otra vuelta?"],
  ],
  dev: [
    ["Going once, going twice… sold to the friend who helped me jump my car.", "A la una, a las dos… para quien me pasó corriente cuando me quedé sin batería."],
    ["Dinner for two. One bid. Yours. Sold.", "Cena para dos. Una sola oferta, la tuya. ¡Vendida!"],
    ["I can fill a room with people. I still look for you at the door.", "Puedo llenar el salón de gente y aun así te busco en la entrada."],
  ],
  sol: [
    ["I saved you a seat on the pier. Bring fries. I’ll distract the gulls.", "Te guardé lugar en el muelle. Trae papas, yo distraigo a las gaviotas."],
    ["I missed the last ferry on purpose. I wanted ten more minutes with you.", "Dejé pasar el último ferry a propósito. Quería diez minutos más contigo."],
    ["Our bench feels a little big tonight. I miss you.", "Hoy me sobra espacio en nuestra banca. Te extraño."],
  ],
} as const;
const encore = {
  inez: [
    ["I found your ten millimeter socket. This is the only way I could get your attention.", "Encontré tu dado de diez. Solo así me ibas a hacer caso."],
    ["There's a heart in the dust on your hood. Please don't wash the car yet.", "Te dibujé un corazón en el polvo del cofre. No laves el coche todavía."],
    ["You know that little bell over the shop door? I still look up every time.", "¿Te acuerdas de la campanita del taller? Cada vez que suena, volteo a ver si eres tú."],
  ],
  ren: [
    ["Keep the trophy. I'm taking the good parking spot.", "Quédate con el trofeo. Yo me quedo con el mejor lugar del estacionamiento."],
    ["You know why I drive slowly on the way home? More time with you.", "¿Sabes por qué voy despacio de regreso? Para pasar más tiempo contigo."],
    ["I tried our route alone. The view's better with you in it.", "Hoy hice nuestra ruta sin ti. El paisaje se ve mejor contigo."],
  ],
  dev: [
    ["A rare find, a friend who actually returns borrowed tools.", "Una verdadera joya, alguien que sí devuelve las herramientas."],
    ["I've talked all day. Tonight I just want to hear about yours.", "Llevo todo el día hablando. Esta noche quiero escuchar cómo te fue."],
    ["I nearly called you just to tell you about a dent in a fender. Any excuse.", "Casi te llamo para contarte de una abolladura. Cualquier pretexto sirve."],
  ],
  sol: [
    ["The ferry horn's in the right key for once. Listen.", "Por fin afinó la bocina del ferry. Escucha."],
    ["I keep the ticket from our ferry ride in my phone case.", "Todavía guardo el boleto del ferry en la funda del celular."],
    ["The lights came on across the bay. Wish you were here to see it.", "Se encendieron las luces de la bahía. Ojalá estuvieras aquí."],
  ],
} as const;
const names = { inez: "Inez", ren: "Ren", dev: "Dev", sol: "Sol" };
type Contacts = Partial<HarborBook["contacts"]>;
type Song = { id: string; title: string };
type History = { at: number; song: string; turn: number };
const history = new Map<string, History>();

export function dedicationKind(bond?: Contacts[ContactId]) {
  if (!bond || bond.romance === "ex" || bond.left) return;
  if (bond.romance === "dating") return bond.mood === "close" || bond.mood === "none" ? 1 : 2;
  if (bond.rapport >= 36) return 0;
}

export type Dedication = DjCue & { song: string; sender: ContactId; kind: number };

// Session-only cooldown follows the career across station changes. Never put
// player names, chat or relationship data in a broadcast sent to other users.
export function requestSong(career: string, contacts: Contacts | undefined, song: Song | null,
  vote: number, es: boolean, now = Date.now()): Dedication | undefined {
  if (!career || !contacts || !song || song.id.startsWith("review-") || vote < 0) return;
  const last = history.get(career);
  if (last && (last.song === song.id || now - last.at < 15 * 60_000)) return;
  const turn = last?.turn ?? 0;
  const eligible = (Object.keys(names) as ContactId[]).filter(id => dedicationKind(contacts[id]) !== undefined);
  const partners = eligible.filter(id => contacts[id]?.romance === "dating");
  const friends = eligible.filter(id => contacts[id]?.romance === "none");
  const partnerTurn = partners.length > 0 && (!friends.length || turn % 2 === 0);
  const pool = partnerTurn ? partners : friends;
  if (!pool.length) return;
  const sender = pool[Math.floor(turn / (friends.length && partners.length ? 2 : 1)) % pool.length];
  const kind = dedicationKind(contacts[sender])!;
  const intro = vote === 1
    ? (es ? "Sé que te encanta esta." : "I know you love this one.")
    : (es ? "Esta va para ti." : "This one's for you.");
  const cycle = pool.length * (friends.length && partners.length ? 2 : 1);
  const script = Math.floor(turn / cycle) % 2 ? encore : messages;
  const text = intro + " " + script[sender][kind][es ? 1 : 0];
  history.set(career, { at: now, song: song.id, turn: turn + 1 });
  return { sender, kind, song: song.id, speaker: names[sender], segment: song.title,
    text, ms: 950 + text.length * 57, pause: 650 };
}
