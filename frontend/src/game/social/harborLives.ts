import type { ContactId, Romance } from "./conversationModel";

// This is a cosmetic calendar, independent of server progression and payments.
const dayMs = 86400000;
const sessions = new Map<string, Calendar>();
type Calendar = { start: number; last: number; delivery?: number; dispatch: boolean };
export const lifeKey = (owner: string, slot: string) => "avensky.life.v1." + JSON.stringify([owner, slot]);

export function calendar(key: string, delivered = false, now = Date.now()) {
  const today = Math.floor(now / dayMs);
  let prior = sessions.get(key);
  if (!prior) {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "null");
      if (value && Number.isSafeInteger(value.start) && value.start > 0 && Number.isSafeInteger(value.last) &&
          value.last >= value.start && typeof value.dispatch === "boolean" &&
          (value.delivery === undefined || (Number.isSafeInteger(value.delivery) &&
           value.delivery >= value.start && value.delivery <= value.last))) prior = value;
    } catch { /* Keep the calendar in memory if storage is unavailable. */ }
  }
  const last = Math.max(today, prior?.last ?? today);
  const start = prior?.start ?? last;
  const delivery = prior?.delivery ?? (delivered ? last : undefined);
  const dispatch = prior?.dispatch ?? (Array.from(key).reduce((n, c) => n * 31 + c.charCodeAt(0) | 0, 0) % 2 === 0);
  if (!prior || prior.last !== last || prior.delivery !== delivery) {
    const state = { start, last, delivery, dispatch };
    try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* Session only. */ }
    sessions.set(key, state);
  }
  return { day: last - start, sinceDelivery: delivery === undefined ? -1 : last - delivery, dispatch };
}

type Beat = [news: string, account: string, privateLine: string];
const sol: Beat[] = [
  ["Low Tide Grocers has a new night clerk. Ask Sol about the ferry timetable.", "Mum cleaned the ferries. I used to do homework on the last crossing. Now I watch them from register three.", "Come by before close. I saved us the good peaches."],
  ["Low Tide is closed after a robbery. Everyone got home safely.", "Someone robbed the store on my shift. Nobody got hurt. Maru sat on the curb with me until sunrise.", "Can we just take a walk? I don’t want to go straight home."],
  ["Low Tide is hiring for nights. Sol has handed in the keys.", "I quit. That door chime kept following me home. Inez helped me get two interviews.", "I rehearsed my answers in that voice you do when you’re trying to sound official."],
];
const dispatchDays: Beat[] = [
  ["Maru has a new dispatcher. Sol already knows every bend by its nickname.", "I left the grocery after the robbery. Maru put me on dispatch. Now I get to be the voice that says someone’s coming.", "Stay up for me? I want to tell you about my first call."],
  ["Grúas Maru is marking safe places to wait on the coast road.", "I mapped every lit doorway on the coast road for the tow crews. Funny what you notice once you’ve needed one.", "I marked our bench too. That one’s just on my copy."],
  ["The night dispatcher found a stranded band by listening for a foghorn.", "A band couldn’t tell me where they were. I knew that foghorn from Mum’s boat. We got them home.", "They left tickets for two. I already know who I’m taking."],
  ["Maru’s night desk now has a second chair for trainees.", "I trained a new dispatcher today. When she froze I made tea, just like Maru did for me.", "I didn’t notice until I got home. I was humming again."],
];
const ferryDays: Beat[] = [
  ["The ferry office welcomes Sol to the early crossing.", "After the robbery I left the grocery for a day job on Mum’s old ferry. They still have her mug.", "I wish you’d seen my face when they handed it to me."],
  ["The first ferry is trying a quieter boarding bell.", "I asked for a softer bell on the ferry. The captain changed it before lunch. I thought I’d have to fight for that.", "I’ve got my evenings back. How about dinner?"],
  ["Lost property reunited a passenger with a handwritten recipe book.", "I recognized Mum’s handwriting in somebody’s recipe book. She’d been trading recipes on board for years.", "I’m trying her soup tonight. Come hungry."],
  ["The ferry crew is putting together a cookbook for the pier kitchen.", "We’re collecting recipes from the old crew. I can hear Mum correcting the measurements.", "I want to write our own page in it."],
];
const dev: Beat[] = [
  ["Dev is looking for an old green wagon with a hand-painted moon.", "My aunt ran a traveling cinema out of a wagon. I learned to call bids selling tickets from its roof.", "I used to imagine taking someone like you to the first show."],
  ["A green wagon turned up at auction. The auctioneer took himself off the podium.", "The wagon came in. I asked someone else to sell it so I could bid. Got outbid in ten seconds.", "I laughed it off until I got home."],
  ["The winning bidder has donated a mobile cinema to the pier.", "My aunt bought her own wagon back. She let me sweat all afternoon before she told me.", "She wants to meet the person I keep talking about."],
  ["The pier cinema needs a white sheet and a very long extension cord.", "We screened my aunt’s old film today. The reel ends with eight minutes of her forgetting how to turn it off.", "I saved two seats on the roof."],
];
const ren: Beat[] = [
  ["Ren is offering a free lap walk for beginners.", "My first coach was Dad. He marked every corner with sidewalk chalk. I bought a box today.", "I kept the blue one for you."],
  ["A new driver beat Ren’s first recorded time on the hill.", "My student beat my first time. I had to walk around the car once before I could say well done and mean it.", "You’d have seen right through me."],
  ["Ren’s hill class has a new instructor in the passenger seat.", "Dad came to watch and ended up teaching. We hadn’t been in the same car since I quit his team.", "I held it together until he called me kiddo."],
  ["The chalk arrows on the practice hill are now a father and daughter project.", "Dad let me lead the lesson. Afterwards he asked for my notes. That’s his way of apologizing.", "Take the long way home with me tonight."],
];
const waiting: Beat[] = [
  ["Inez is restoring a portable generator for the night market.", "Dad built this shop to keep the market lit. I keep his handwritten repair tickets under the till.", "There’s one with my first crooked signature on it. I’ll show you."],
  ["The pier market is waiting on a parts delivery for its lights.", "The market needs a generator. The replacement parts still haven’t come in. I’ve got the whole thing laid out on the bench.", "Sit with me while I wait?"],
];
const paid: Beat[] = [
  ["The parts arrived at Inez’s shop. The pier market could get its lights back.", "That delivery you made let me get the generator turning again. You should’ve heard the whole shop cheer.", "I looked for you first."],
  ["A string of market lights came on for the first time in years.", "I took the generator down to the pier. Dad’s old stall lit up first.", "I’d like to show you where he used to dance with Mum."],
  ["The night market is taking applications for a repair apprentice.", "I put a call out for an apprentice. Dad always said a shop should leave somebody behind who knows how to open it.", "I almost called you for courage before I posted it."],
  ["Inez’s repair bench is open to students at the night market.", "I taught someone to fix a lamp today. We signed the repair ticket together, the way Dad and I used to.", "I kept a copy for us."],
];
// Once the introductory chapters have played, ordinary shifts can recur.
// One-off events such as resignations and reconciliations never roll back.
const shifts: Record<ContactId | "ferry", Beat[]> = {
  sol: [
    ["The tow yard is taking calls for the coast road.", "Maru and I spent lunch inventing names for the bends people get stuck on.", "I named the nicest one after you."],
    ["The night dispatcher is collecting blankets for stranded drivers.", "I folded blankets for the trucks. The new dispatcher put tea bags in every pocket.", "I took the long way home past your street."],
    ["The tow crews are testing their radios at the overlook.", "I heard the whole crew singing over the radio today. I left my mic on and joined in.", "I still only sing the high part with you."],
  ],
  ferry: [
    ["The ferry has a book swap by the ticket desk.", "Somebody returned a book with a fresh drawing of the boat in the back.", "I sketched us at the rail."],
    ["The pier kitchen has hot soup for the early crossing.", "We cooked for the first sailing. Mum’s recipe was the first to sell out.", "I hid a bowl for you."],
    ["The early crew is counting dolphins off the pier.", "Three dolphins raced the boat in. The captain pretended to let them win.", "Tomorrow you should come with me."],
  ],
  dev: [
    ["The mobile cinema is screening shorts at the pier.", "My aunt is running cartoons before the auction. People raise their paddles to vote for another one.", "I picked the one you like."],
    ["The auction house is collecting old projectors.", "I’m getting good at splicing film. My shirts smell like the inside of a camera.", "I’ve got a new reel for our next night in."],
    ["Dev is taking requests for the rooftop screening.", "We stopped the film to let the ferry go by. Everyone waved at the passengers.", "I kept looking for you in the crowd."],
  ],
  ren: [
    ["The beginner class is meeting at the hill.", "Dad timed my demonstration lap today. He still rounds up.", "Tell me I looked fast."],
    ["The hill school needs volunteers with spare chalk.", "My students drew a giant smile at the last corner. I missed the apex laughing.", "I wish you’d been in the passenger seat."],
    ["Ren has opened another early practice session.", "Dad made a pot of coffee for the class. We used to sit in silence. Now he never shuts up.", "I told him about us."],
  ],
  inez: [
    ["The night market repair table is accepting old radios.", "We fixed a radio stuck on talk shows. The owner asked us to put it back.", "Let’s go listen to jazz."],
    ["Market volunteers are fixing lamps at the pier.", "A kid brought in a lamp shaped like a fish. We made the eyes blink.", "I think you’d love it."],
    ["Inez is teaching an evening class at the market.", "I let the students run the bench. I mostly stood around holding coffee and feeling proud.", "I can get away early tonight."],
  ],
};
export function life(id: ContactId, time: ReturnType<typeof calendar>, romance: Romance = "none") {
  const { day, sinceDelivery, dispatch } = time;
  let beat: Beat;
  let role: string | undefined;
  if (id === "sol") {
    role = day === 0 ? "Grocery clerk" : day === 1 ? "On leave" : day === 2 ? "Job hunting" : dispatch ? "Tow dispatcher" : "Ferry clerk";
    beat = day < 3 ? sol[day] : (dispatch ? dispatchDays : ferryDays)[Math.min(day - 3, 3)];
  } else if (id === "inez") {
    beat = sinceDelivery < 0 ? waiting[Math.min(day, 1)] : paid[Math.min(sinceDelivery, 3)];
  } else {
    beat = (id === "ren" ? ren : dev)[Math.min(day, 3)];
  }
  const shift = id === "sol" ? day - 7 : id === "inez" ? sinceDelivery - 4 : day - 4;
  const ordinary = shifts[id === "sol" && !dispatch ? "ferry" : id];
  if (shift >= 0) beat = ordinary[shift % ordinary.length];
  const [news, account, privateLine] = beat;
  const ending = romance === "dating" ? " " + privateLine : romance === "ex" ? " I’m glad we can still talk." : "";
  return { news, role, reply: account + ending };
}
