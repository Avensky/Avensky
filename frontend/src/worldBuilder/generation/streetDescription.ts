import { buildStreetBlock, defaultDriveway, streetRecipe, type StreetDriveway, type StreetRecipe } from "./streetBlock.ts";
import { streetFlow } from "../roads/streetSection.ts";

// A small, deterministic vocabulary for the editor and offline builds. Keep
// the whole clause anchored so a typo never silently discards a restriction.
const heading = {southbound: 0, eastbound: 90, northbound: 180, westbound: -90};
type Direction = keyof typeof heading | "forward" | "backward";
const opposite: Record<Direction, Direction> = {
  eastbound:"westbound", westbound:"eastbound", northbound:"southbound", southbound:"northbound",
  forward:"backward", backward:"forward",
};
const countHelp = "Specify lane counts, for example 3 lanes each way or 2 eastbound and 3 westbound.";
const numerals = ["zero","one","two","three","four","five","six","seven","eight"];

export function describeStreet(text:string) {
  if (!text.trim() || text.length > 500) throw Error("Use a street description of 1 to 500 characters.");
  const recipe = streetRecipe({lanes:2});
  const seen = new Set<string>();
  const once = (key:string) => {
    if (seen.has(key)) throw Error("Specify "+key+" only once.");
    seen.add(key);
  };
  let first: {direction:Direction; count:number} | undefined;
  let yaw:number | undefined;
  function counts(forward:number, backward:number) {
    once("lane counts");
    streetFlow({forward,backward});
    recipe.lanes = forward === backward ? 2*forward as 2|4|6|8 : {forward,backward};
  }
  function join(value:StreetRecipe["join"]) { once("intersection type"); recipe.join=value; }
  function control(value:StreetRecipe["control"]) { once("traffic control"); recipe.control=value; }
  const clauses = text.toLowerCase().replace(/[.]\s*$/, "").split(/[,;\n]|\b(?:and|with)\b/);
  for (const raw of clauses) {
    const part = raw.trim().replace(/\s+/g," ").replace(/^(?:a|an) /,"")
      .replace(/\b[a-z]+(?=[ -](?:lanes?|blocks?|eastbound|westbound|northbound|southbound|forward|backward)\b)/g,
        word=>numerals.includes(word) ? String(numerals.indexOf(word)) : word);
    if (!part) continue;
    let m;
    if ((m = /^(\d+)\s*\+\s*(\d+)(?: lanes?)?$/.exec(part))) counts(+m[1],+m[2]);
    else if ((m = /^(\d+)(?: lanes?)? (eastbound|westbound|northbound|southbound|forward|backward)(?: lanes?)?$/.exec(part))) {
      const direction = m[2] as Direction;
      if (!first) first = {count:+m[1], direction};
      else {
        if (direction !== opposite[first.direction]) throw Error("Choose two opposite directions.");
        if (first.direction === "backward") counts(+m[1],first.count);
        else {
          counts(first.count,+m[1]);
          if (first.direction !== "forward") yaw = heading[first.direction];
        }
        first = undefined;
      }
    } else if ((m = /^(\d+)[ -]lanes?(?: street| road)?(?: (each way|each direction|in each direction|one[ -]way|total))?$/.exec(part))) {
      const n = +m[1];
      if (m[2]?.startsWith("one")) counts(n,0);
      else if (m[2] && m[2] !== "total") counts(n,n);
      else {
        if (n % 2) throw Error("An odd total needs a direction. "+countHelp);
        counts(n/2,n/2);
      }
    } else if ((m = /^one[ -]way (\d+)[ -]lanes?$/.exec(part))) counts(+m[1],0);
    else if ((m = /^(\d+) blocks?$/.exec(part))) { once("blocks"); recipe.blocks=+m[1]; }
    else if ((m = /^(\d+(?:\.\d+)?)\s*m(?:etres|eters)?(?: blocks?| per block| each)?$/.exec(part))) {
      once("block length"); recipe.length=+m[1];
    } else if ((m = /^t(?:[ -](?:intersection|junction))?(?: to the)?[ -](left|right)$/.exec(part))) {
      join(m[1] === "left" ? "tee-left" : "tee-right");
    } else if (/^(?:signalized )?(?:4[ -]way|four[ -]way|cross)(?: intersection| junction)?(?: stops?)?$/.test(part)) {
      join("cross");
      if (part.startsWith("signalized")) control("signal");
      if (part.endsWith("stop") || part.endsWith("stops")) control("stop");
    } else if (/^(?:continuous|no intersections?)$/.test(part)) join("continuous");
    else if (/^(?:signals?|traffic (?:lights|signals)|signalized intersection)$/.test(part)) {
      if (part === "signalized intersection") join("cross");
      control("signal");
    } else if (/^(?:all[ -]way stop|stop|stop signs?)$/.test(part)) control("stop");
    else if (/^side street stop$/.test(part)) control("minor-stop");
    else if (/^(?:no )?(?:bike|bicycle) lanes?$/.test(part)) { once("bike lanes"); recipe.bikes=!part.startsWith("no "); }
    else if ((m = /^(parallel|diagonal|angled|no) parking(?: (?:on (?:the )?)?(left|right|both)(?: sides?)?)?$/.exec(part))) {
      for (const side of ["left","right"] as const) {
        if (m[2] && m[2] !== "both" && m[2] !== side) continue;
        once(side+" parking");
        recipe[side]=m[1]==="no" ? "none" : m[1]==="parallel" ? "parallel" : "diagonal";
      }
    } else if (part === "bus stop") { once("midblock use"); recipe.reserve="bus"; }
    else if ((m = /^(?:driveway|lot exit|curb cut)(?: (?:on (?:the )?)?(left|right|both))?(?: (\d+(?:\.\d+)?)\s*m)?(?: (?:on )?block (\d+))?(?: offset ([+-]?\d+(?:\.\d+)?)\s*m)?$/.exec(part))) {
      once("midblock use");
      recipe.reserve="driveway";
      const d:StreetDriveway = {...defaultDriveway};
      if (m[1]) d.side=m[1] as StreetDriveway["side"];
      if (m[2]) d.width=+m[2];
      if (m[3]) d.block=+m[3];
      if (m[4]) d.offset=+m[4];
      recipe.driveway=d;
    } else throw Error("Unrecognized street setting “"+part+"”. Separate settings with commas.");
  }
  if (!seen.has("lane counts") || first) throw Error(countHelp);
  if (recipe.blocks === 1) {
    if (seen.has("intersection type") && recipe.join !== "continuous") throw Error("An intersection needs at least two blocks.");
    recipe.join="continuous";
  }
  if (recipe.join === "continuous" && seen.has("traffic control")) throw Error("Choose a junction for traffic control.");
  if (recipe.reserve === "bus" && recipe.left === "none" && recipe.right === "none")
    throw Error("A bus stop needs a parking row to reserve.");
  // Validate the actual footprint, including driveway clearance, before
  // replacing a valid editor preview or creating any files.
  return {recipe,yaw,template:buildStreetBlock(recipe)};
}
