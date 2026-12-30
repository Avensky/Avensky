import { WorldButton } from "../components/WorldEditorChrome";
import { streetPresets, type StreetRecipe } from "../generation/streetBlock";
import { streetFlow, type StreetLanes } from "../roads/streetSection";
import "./streetBlockControls.css";

type Props = {
  recipe: StreetRecipe;
  change: (value: StreetRecipe) => void;
  valid: boolean;
  yaw: number;
};

export function StreetBlockControls({recipe, change, valid, yaw}: Props) {
  const preset = streetPresets.findIndex(entry =>
    (Object.keys(entry.recipe) as (keyof StreetRecipe)[]).every(key => entry.recipe[key] === recipe[key]));
  const patch = (values: Partial<StreetRecipe>) => change({...recipe, ...values});
  const junctions = recipe.blocks > 1 && recipe.join !== "continuous";
  const parking = recipe.left !== "none" || recipe.right !== "none";
  const split = streetFlow(recipe.lanes);
  const compass = ["S", "SE", "E", "NE", "N", "NW", "W", "SW"];
  const heading = (Math.round(yaw / 45) % 8 + 8) % 8;
  return <div className="ww-street-controls" role="group" aria-label="Street design">
    <label className="ww-route-field">Street preset
      <select value={preset} onChange={e => change(streetPresets[Number(e.target.value)].recipe)}>
        <option disabled value={-1}>Custom street</option>
        {streetPresets.map(({name}, i) => <option value={i} key={name}>{name}</option>)}
      </select>
    </label>
    <div className="ww-street-lanes" role="group" aria-label="Total travel lanes">
      <span>{split.forward + split.backward} total · balanced presets</span>
      {([2, 4, 6, 8] as const).map(lanes =>
        <WorldButton key={lanes} label={lanes + " lanes"} selected={lanes === recipe.lanes}
          onPress={() => patch({lanes})}>{lanes}</WorldButton>)}
    </div>
    <div className="ww-route-curves">
      {(["forward", "backward"] as const).map((key,index) => <label className="ww-route-field" key={key}>
        {(index ? "Backward" : "Forward") + " · " + compass[(heading + 4 * index) % 8]}
        <select value={split[key]} onChange={e => {
          const lanes = {...split, [key]: Number(e.target.value)};
          patch({lanes: lanes.forward === lanes.backward ? (2 * lanes.forward) as StreetLanes : lanes});
        }}>
          {[0,1,2,3,4].map(n => <option key={n} value={n}
            disabled={!n && !split[index ? "forward" : "backward"]}>{n} {n === 1 ? "lane" : "lanes"}</option>)}
        </select>
      </label>)}
    </div>
    <p className="ww-route-note">Forward runs from the first block to the last. Set one direction to zero for one-way travel.</p>
    <div className="ww-route-curves">
      {(["left", "right"] as const).map(side => <label key={side} className="ww-route-field">
        {side === "left" ? "Left parking" : "Right parking"}
        <select value={recipe[side]} onChange={e => patch({[side]: e.target.value})}>
          <option value="none">None</option>
          <option value="parallel">Parallel</option>
          <option value="diagonal">Diagonal 45°</option>
        </select>
      </label>)}
      <label className="ww-route-field">Bike lanes
        <select value={recipe.bikes ? "both" : "none"} onChange={e => patch({bikes: e.target.value === "both"})}>
          <option value="none">None</option><option value="both">Both sides</option>
        </select>
      </label>
      <label className="ww-route-field">Midblock gap
        <select value={parking ? recipe.reserve : "none"} disabled={!parking}
          onChange={e => patch({reserve: e.target.value as StreetRecipe["reserve"]})}>
          <option value="none">None</option>
          <option value="driveway">Driveway · 7 m</option>
          <option value="bus">Bus stop · 18 m</option>
        </select>
      </label>
    </div>
    <p className="ww-route-note">Left and right follow the plan before rotation.
      {parking && recipe.reserve !== "none" && " The middle of each parking row stays clear."}</p>
    <div className="ww-route-curves">
      <label className="ww-route-field">Blocks
        <select value={recipe.blocks} onChange={e => {
          const blocks = Number(e.target.value);
          patch({blocks, join: blocks === 1 ? "continuous" : recipe.join});
        }}>
          {[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label className="ww-route-field">Block length (m)
        <input type="number" min="40" max="180" inputMode="numeric" placeholder="40–180"
          value={Number.isFinite(recipe.length) ? recipe.length : ""}
          onChange={e => patch({length: e.target.valueAsNumber})}/>
      </label>
      <label className="ww-route-field">Between blocks
        <select disabled={recipe.blocks === 1} value={recipe.blocks === 1 ? "continuous" : recipe.join}
          onChange={e => patch({join: e.target.value as StreetRecipe["join"]})}>
          <option value="continuous">Continuous</option>
          <option value="tee-left">T to the left</option>
          <option value="tee-right">T to the right</option>
          <option value="cross">Four-way</option>
        </select>
      </label>
      <label className="ww-route-field">Traffic control
        <select disabled={!junctions} value={junctions ? recipe.control : ""}
          onChange={e => patch({control: e.target.value as StreetRecipe["control"]})}>
          {!junctions && <option value="">None</option>}
          <option value="minor-stop">Side street stop</option>
          <option value="stop">All-way stop</option>
          <option value="signal">Signals</option>
        </select>
      </label>
    </div>
    {recipe.blocks === 1 && <p className="ww-route-note">Choose two or more blocks to add intersections.</p>}
    {valid && <details>
      <summary>Recipe for offline use</summary>
      <label className="ww-route-field">Copy street settings (JSON)
        <textarea readOnly rows={5} onFocus={e => e.currentTarget.select()} value={JSON.stringify(recipe, null, 2)}/>
      </label>
    </details>}
  </div>;
}
