import type { ContactId, ConversationBook } from "../../game/social/conversationModel";

export type CallSource = () => ConversationBook["contacts"] | undefined;
const locals = [
  ["Inez", "I’m calling from the parts counter. Someone left a love letter here.", "Any clue who it’s for?", "It starts with ‘To the owner of the silver sedan.’ I’ve got six people waiting."],
  ["Ren", "Can you settle a bet? Is a second lap a second date?", "Did you let them pass?", "I said date. I didn’t say wedding."],
  ["Dev", "A guy just bid against himself at my auction.", "Did you tell him?", "Three times. He thought I was the other guy."],
  ["Sol", "Someone put a padlock on the pier for eternal love.", "That’s sweet.", "It’s on my bike."],
];
const couples: Record<ContactId, string[]> = {
  inez: ["Inez", "My sweetheart asked me to save a parking spot outside the shop.", "And did you?", "Yes. Honey, if you’re listening, I close at six. Yesterday."],
  ren: ["Ren", "My date said, ‘Take me somewhere you’ve never taken anybody.’", "Where did you go?", "Second place."],
  dev: ["Dev", "I accidentally used my auction voice on a date.", "How’d that go?", "I said, ‘Going once, going twice.’ They left on once."],
  sol: ["Sol", "My love packed us a picnic for the pier.", "What was on the menu?", "Ask the seagull. He had both sandwiches."],
};

// Pick from the listening career only. No account data or free-form chat goes on air.
export function harborCall(contacts: ReturnType<CallSource>, index: number, spanish: boolean) {
  if (!contacts) return;
  const dating = (Object.keys(couples) as ContactId[]).filter(id => contacts[id]?.romance === "dating");
  if (spanish) {
    if (!dating.includes("inez") || index % 2) return;
    return ["Inez", "Mi amor, si estás escuchando, ya encontré las llaves.", "¿Y dónde estaban?", "En la mano. En la otra."];
  }
  if (dating.length && index % 2 === 0) return couples[dating[(index / 2) % dating.length]];
  return locals[(dating.length ? Math.floor(index / 2) : index) % locals.length];
}

export const reflections = [
  ["Self-love", "Let your shoulders drop.", "You can be proud of yourself for a decision that still hurts."],
  ["Hard truths", "If you stopped texting first…", "Would you two still be dating?", "Give it a minute.", "You already know."],
  ["Affirmation", "Try this one out loud.", "I can miss someone and still trust the reason I left."],
  ["Hard truths", "They said they weren’t ready for a relationship.", "Believe them the first time. You have plans of your own."],
  ["Self-love", "Find the last picture you took because you felt good.", "Let that version of you pick tomorrow’s outfit."],
  ["Affirmation", "Repeat after me.", "I’m allowed to change my mind, even after I bought the dress."],
  ["Hard truths", "An apology has a sequel.", "It’s what they do the next time the same thing happens."],
  ["Affirmation", "One more for the road.", "I don’t have to earn a quiet evening. I can just go home."],
];

export const stars = [
  "Aries, let them finish the sentence. You might actually like the ending.",
  "Taurus, take yourself to the place you keep saving for a special occasion.",
  "Gemini, pick one group chat to ask for advice. Twelve opinions is a jury.",
  "Cancer, someone remembers how you take your coffee. Notice who.",
  "Leo, try giving a compliment you don’t expect to get back.",
  "Virgo, leave an hour unplanned. Yes, a whole hour.",
  "Libra, tonight the stars have a question. Who makes the plans when you’re tired?",
  "Scorpio, ask the question. Their playlist is a terrible witness.",
  "Sagittarius, send a postcard from the place you finally went alone.",
  "Capricorn, schedule the date before your calendar fills up with favors.",
  "Aquarius, say the sweet part out loud before you turn it into a joke.",
  "Pisces, a beautiful dream is a lovely place to visit. Check the rent before moving in.",
];
