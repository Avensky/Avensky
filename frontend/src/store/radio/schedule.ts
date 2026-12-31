import type { DjCue } from "./djProgram";

const blocks = [
  { hour: 2, name: "After-hours confessions", es: "Confesiones de madrugada",
    line: "A caller just confessed he takes the long way home to finish a song. We all do, right?",
    linea: "Dice que da otra vuelta para terminar la canción. Van tres vueltas y ya se sabe el disco." },
  { hour: 6, name: "First ignition", es: "Primer arranque",
    line: "Morning, Harbor. To the night crew heading home, this one's your closing number.",
    linea: "Buenos días, Puerto. Para los que salen del turno de noche, esta va de despedida." },
  { hour: 12, name: "New discoveries", es: "A todo volumen",
    line: "Lunch break rule. Give an unfamiliar voice one chorus before you touch that dial.",
    linea: "A la hora de comer hay una regla. Dale un coro a esa voz nueva antes de cambiarle." },
  { hour: 17, name: "Harbor rush", es: "Hora pico",
    line: "Somewhere in this traffic, two people are singing the same chorus with the windows down. Find your duet.",
    linea: "Si el de al lado se sabe el coro, baja la ventana. Ya tienes segunda voz." },
  { hour: 22, name: "Underground dedications", es: "Dedicatorias clandestinas",
    line: "Tonight's dedication says, ‘You left your jacket in my car.’ Funny way to ask for a second date.",
    linea: "Dice la dedicatoria que olvidaste tu chamarra en su coche. Qué manera de pedir otra cita." },
];

export const inSpanish = (id: string) => ["ruido", "perreo", "la-desvelada"].includes(id);
export function scheduleAt(hour: number, station: string) {
  const upcoming = blocks.findIndex(b => hour < b.hour);
  const index = (upcoming < 0 ? blocks.length : upcoming) - 1;
  const current = blocks.at(index)!;
  const next = blocks[(index + 1) % blocks.length];
  const es = inSpanish(station);
  return { hour: current.hour, name: es ? current.es : current.name,
    text: es ? current.linea : current.line, next: es ? next.es : next.name, nextHour: next.hour };
}

// Only cut in at an existing music break or after a talk-radio sponsor.
// Look up the hour when the break arrives so calls can run across the hour.
export function* scheduledProgram(station: string, show?: Generator<DjCue>, clock = () => new Date().getHours()): Generator<DjCue> {
  const speaker = station === "moonlight" ? "Lin" : station === "ruido" ? "Sol" : "Harbor";
  let previous = -1;
  while (true) {
    const cue = show?.next().value ?? { speaker: "", segment: "", text: "", ms: 60000 };
    if (cue.text || (cue.ms < 26000 && !(station === "open-line" && cue.ms === 1900))) {
      yield cue;
      continue;
    }
    const block = scheduleAt(clock(), station);
    if (previous !== block.hour) {
      previous = block.hour;
      const intro = station === "moonlight" ? "Lin here on Moonlight FM. " : station === "ruido" ? "Soy Sol, estás en Ruido. " : "";
      const text = intro + block.text;
      yield { speaker, segment: block.name, text, ms: 950 + text.length * 57, pause: 900 };
    }
    const quiet = block.hour === 22 || block.hour === 2;
    yield quiet && station !== "open-line" ? { ...cue, ms: Math.round(cue.ms * 1.5) } : cue;
  }
}
