import { paintHighway } from "../generation/lakeAster";
import { TunnelInstaller } from "../tunnels/TunnelLibrary";
import { useEffect, useRef, useState } from 'react';
import { excavateRoute, presetPath, SEGMENT_PRESETS, type RouteKind } from '../generation/excavation';
import { useLayoutStore, layoutAction } from '../state/layoutStore';
import { useExcavationPreview } from '../state/excavationPreview';
import { switchBuilderWorld } from '../state/builderActions';
import { useBuilderStore } from '../state/builderStore';
import { HARBOR_EXCHANGE_ID } from '../generation/harborExchange';
import { degrees, type V3 } from '../document/layoutDocument';
import { carveScenicRoad, scenicPath, scenicPresets, type ScenicShape } from '../generation/scenicRoad';
import { ScenicSketch } from './ScenicSketch';
import { addScopeMembers } from '../document/layoutScopes';
import { useWorldEditorNavigation } from '../state/worldEditorNavigation';
import { WorldButton, WorldTile } from '../components/WorldEditorChrome';
import { Icon } from '../components/EditorArtwork';
import './excavationTools.css';

const ROUTES: { kind: RouteKind; name: string; detail: string; icon: string }[] = [
  { kind: 'tunnel', name: 'Tunnel', detail: 'Through a hillside', icon: 'layers' },
  { kind: 'road', name: 'Road cut', detail: 'Open hillside cuts', icon: 'translate' },
  { kind: 'canal', name: 'Canal', detail: 'Level waterway', icon: 'pan' },
  { kind: 'trolley', name: 'Trolley', detail: 'Track and rail bed', icon: 'translate' },
  { kind: 'underpass', name: 'Underpass', detail: 'Covered crossing', icon: 'layers' },
  { kind: 'canal-tunnel', name: 'Canal tunnel', detail: 'Covered waterway', icon: 'pan' },
  { kind: 'trolley-tunnel', name: 'Trolley tunnel', detail: 'Covered rail route', icon: 'layers' },
];
type RouteStep = 'route' | 'shape' | 'review';
const clearPreview = () => {
  if (useExcavationPreview.getState().preview) useExcavationPreview.setState({ preview: null });
};

const driving = (kind: RouteKind) => kind === 'road' || kind === 'tunnel' || kind === 'underpass';

export function ExcavationTools({ initialKind = 'tunnel', compact = false, scenicStart = false }: {
  initialKind?: RouteKind; compact?: boolean; scenicStart?: boolean;
} = {}) {
  const initial = scenicStart && driving(initialKind) ? scenicPresets.sweep : null;
  const [shape, setShape] = useState<ScenicShape | null>(initial ? 'sweep' : null);
  const doc = useLayoutStore(s => s.doc), cursor = useLayoutStore(s => s.cursor);
  const preview = useExcavationPreview(s => s.preview);
  const [highway,setHighway]=useState(false);
  const [kind, setKind] = useState<RouteKind>(initialKind), [length, setLength] = useState(initial?.length ?? 24), [bend, setBend] = useState(initial?.bend ?? 0);
  const [origin, setOrigin] = useState<V3>([...cursor]), [yaw, setYaw] = useState(0);
  const [width, setWidth] = useState(initial ? 9 : 12), [height, setHeight] = useState(7), [depth, setDepth] = useState(6), [resolution, setResolution] = useState(2);
  const [grade,setGrade]=useState(initial?.grade ?? 0), [shoulder,setShoulder]=useState(1.5);
  const [custom, setCustom] = useState(''), [rails, setRails] = useState(true), [waterfall, setWaterfall] = useState(false);
  const [step, setStep] = useState<RouteStep>(initial ? 'shape' : 'route'), [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const root = useRef<HTMLElement>(null), previousStep = useRef(step);
  const clear = () => { clearPreview(); setError(''); setNotice(''); };
  useEffect(() => { if (preview && preview.base !== doc) clearPreview(); }, [doc, preview]);
  useEffect(() => {
    const cancel = (event: Event) => {
      if (compact && useExcavationPreview.getState().preview) {
        event.preventDefault(); clearPreview(); setStep('shape');
      } else if (compact && advanced) {
        event.preventDefault(); setAdvanced(false);
      } else if (compact && step !== 'route') {
        event.preventDefault(); setStep('route');
      } else clearPreview();
    };
    window.addEventListener('avenlab:cancel-authoring', cancel);
    return () => window.removeEventListener('avenlab:cancel-authoring', cancel);
  }, [compact, step, advanced]);
  useEffect(() => () => clearPreview(), []);
  useEffect(() => {
    if (compact && previousStep.current !== step) {
      const control = root.current?.querySelector<HTMLElement>(`[aria-label="Route step: ${step}"]`);
      control?.focus({ preventScroll: true });
      control?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    previousStep.current = step;
  }, [compact, step]);
  const canal = kind.startsWith('canal');
  const scenic = driving(kind) && !custom.trim() ? shape : null;
  const chooseShape = (id: ScenicShape | null) => {
    clear(); setShape(id); setCustom('');
    const preset = id && scenicPresets[id];
    setLength(preset?.length ?? 24); setBend(preset?.bend ?? 0); setGrade(preset?.grade ?? 0);
  };
  const chooseKind = (next: RouteKind) => {
    clear();
    if (next !== 'road' && next !== 'tunnel') setHighway(false);
    if (!driving(next) && shape) {
      setShape(null); setLength(24); setBend(0); setGrade(0);
    }
    setKind(next); setAdvanced(false); setStep('shape');
  };
  const build = () => {
    clear();
    if (!doc) { setError('Open a world before creating a route.'); return; }
    const valid = layoutAction(() => {
    const points = custom.trim() ? custom.trim().split('\n').map((line): V3 => {
      const pair = line.trim().split(/[\s,]+/).map(Number);
      if ((pair.length !== 2 && pair.length !== 3) || pair.some(n => !Number.isFinite(n))) throw Error('Each custom path row must contain world X, Z or X, Y, Z in metres');
      return pair.length===3 ? pair as V3 : [pair[0], origin[1], pair[1]];
    }) : scenic ? scenicPath(scenic, length, bend, origin, yaw, grade) : presetPath(length, bend, origin, yaw, canal ? 0 : grade);
    const carve = scenic ? carveScenicRoad : excavateRoute;
    const result = carve(doc, { kind, points, width, height, depth, shoulder: canal ? 0 : shoulder, resolution, rails, waterfall: canal && waterfall });
    if (scenic && doc.base === "replace" && doc.ground !== false) {
      const floor = useBuilderStore.getState().doc?.surface.road_y ?? 0;
      const elevations = points.map(p => p[1]);
      if (Math.min(...elevations) < floor - .05 && Math.max(...elevations) + height > floor - .5)
        result.obstructions.unshift("Support ground crosses the route. Raise the road or turn Support ground off.");
    }
    if(!scenic && highway && (kind==="road" || kind==="tunnel")) {
      const ids=new Set(doc.objects.map(o=>o.id));
      for(const o of result.doc.objects) if(o.piece==="excavated-road" && !ids.has(o.id)) paintHighway(o,width);
    }
    // Preview the complete scoped edit, so Apply commits geometry and ownership
    // together. Existing objects retain their owner even if their shape is cut.
    if (compact) {
      const requested = useWorldEditorNavigation.getState().scopeId;
      const scope = requested && doc.groups?.some(group => group.id === requested) ? requested : null;
      const previousIds = new Set(doc.objects.map(object => object.id));
      result.doc = addScopeMembers(result.doc, scope, result.doc.objects.filter(object => !previousIds.has(object.id)).map(object => object.id));
    }
    useLayoutStore.setState({ placing: null, selected: null, view: '3d', status: 'Excavation preview · cyan outlines show the requested passage. Apply commits one undoable edit.' });
    useExcavationPreview.setState({ preview: { ...result, base: doc, points } });
    });
    if (!valid) setError(useLayoutStore.getState().status);
    else if (compact) setStep('review');
  };
  const apply = () => {
    if (!preview || useExcavationPreview.getState().preview !== preview) return;
    const current = useLayoutStore.getState();
    if (current.doc !== preview.base) { clearPreview(); setError('The world changed. Preview this route again.'); return; }
    const valid = layoutAction(() => current.commit(preview.doc,
      'Excavation applied. Undo restores the mountain and route together. Save / Export includes every physical shape.'));
    if (!valid) { setError(useLayoutStore.getState().status); return; }
    clearPreview(); setError(''); setNotice('Route added. Undo restores the previous landscape.');
    if (preview.points && (scenic || (compact && highway && (kind==="road" || kind==="tunnel")))) {
      const end=preview.points.at(-1)!,prev=preview.points.at(-2)!;
      const heading = scenic ? yaw + (scenic === 'hillside' ? 0 : bend)
        : custom.trim() ? Math.atan2(end[0]-prev[0],end[2]-prev[2])*180/Math.PI : yaw+bend;
      setOrigin([...end]); setYaw(degrees(heading)); setCustom("");
      if (!scenic) setBend(0);
      setNotice("Section added. Next section starts at its exit.");
    }
    if (compact) setStep('shape');
  };
  const number = (label: string, value: number, update: (n: number) => void, min: number, max: number, increment = 1, disabled = false) => {
    const change = (next: number) => { clear(); update(next); };
    const input = <input aria-label={label} type="number" inputMode="decimal" min={min} max={max} step={increment} disabled={disabled}
      value={value} onChange={e => change(Number(e.target.value))} />;
    if (!compact) return <label className="le-title-label">{label}{input}</label>;
    const adjust = (direction: number) => change(Number(Math.max(min, Math.min(max, value + increment * direction)).toFixed(6)));
    return <div className="ww-route-field"><span>{label}</span><div className="ww-route-stepper">
      <WorldButton label={'Decrease ' + label} disabled={disabled || value <= min} onPress={() => adjust(-1)}>−</WorldButton>
      {input}<WorldButton label={'Increase ' + label} disabled={disabled || value >= max} onPress={() => adjust(1)}>+</WorldButton>
    </div></div>;
  };
  const activePreview = preview?.base === doc ? preview : null;
  const covered = ['tunnel', 'underpass', 'canal-tunnel', 'trolley-tunnel'].includes(kind);
  const route = ROUTES.find(candidate => candidate.kind === kind)!;
  const useCursor = () => { clear(); setOrigin([...useLayoutStore.getState().cursor]); };
  const mirror = () => { clear(); setBend(-bend); };
  const maxBend = scenic === 'hillside' ? 90 : 180;
  const maxGrade = scenic ? 18 : 30;
  const shapeControls = driving(kind) && !custom.trim() && <>
    <div className="ww-route-curves" role="group" aria-label="Scenic driving roads">
      {([null, ...Object.keys(scenicPresets)] as (ScenicShape | null)[]).map(id => {
        const label = id ? scenicPresets[id].label : 'Standard';
        return compact ? <WorldButton key={label} selected={shape === id} onPress={() => chooseShape(id)}>{label}</WorldButton>
          : <button key={label} aria-pressed={shape === id} onClick={() => chooseShape(id)}>{label}</button>;
      })}
    </div>
    {scenic && <>
      <ScenicSketch shape={scenic} length={length} bend={bend} grade={grade} yaw={yaw}/>
      {compact ? <WorldButton disabled={!bend} onPress={mirror}>Mirror turn</WorldButton>
        : <button disabled={!bend} onClick={mirror}>Mirror turn</button>}
      <p className="ww-route-note">Each new section starts at the gold exit. Mirror turn reverses the bend.</p>
    </>}
  </>;
  const pathLength = number('Path length (m)', length, setLength, scenic ? 48 : 6, 384, compact ? 6 : 1);
  const turn = number(scenic === 'hillside' ? 'First turn (degrees)' : 'Turn (degrees)', bend, setBend, -maxBend, maxBend, 15);
  const slope = number(scenic ? 'Average grade (%)' : 'Grade (%)', grade, setGrade, -maxGrade, maxGrade, .5);
  if (compact) return <section ref={root} className="ww-route" aria-label="Route editing tools">
    <nav className="ww-route-steps" aria-label="Route editing steps">
      {(['route', 'shape', 'review'] as const).map((value, index) => <WorldButton key={value} label={'Route step: ' + value}
        selected={step === value} disabled={value === 'review' && !activePreview} onPress={() => setStep(value)}>
        <small aria-hidden="true">{index + 1}</small>{value[0].toUpperCase() + value.slice(1)}
      </WorldButton>)}
    </nav>
    {error && <p className="ww-route-error" role="alert">{error}</p>}
    {notice && <p className="ww-route-note" role="status">{notice}</p>}
    {step === 'route' && <>
      <TunnelInstaller/>
      <WorldButton selected={highway} onPress={()=>{
        clear(); setHighway(!highway);
        if(!highway) {
          setKind("road"); setShape(null); setLength(72); setWidth(9); setShoulder(1.5); setHeight(7);
          setBend(0); setGrade(0); setCustom(""); setRails(true);
        }
      }}>{highway?"Highway mode on":"Highway preset"}</WorldButton>
      {highway && <p className="ww-route-note">Choose Road cut or Tunnel. Painted sections continue from the last exit.</p>}
      <div className="ww-card-grid ww-route-kinds">{ROUTES.map(choice => <WorldTile key={choice.kind} title={choice.name}
        detail={choice.detail} selected={kind === choice.kind} label={'Choose ' + choice.name.toLowerCase()}
        onPress={() => chooseKind(choice.kind)}><Icon name={choice.icon}/></WorldTile>)}</div>
      <p className="ww-route-note">Choose a route, shape it, then review the cut before adding it.</p>
    </>}
    {step === 'shape' && <>
      <div className="ww-route-summary"><strong>{route.name}</strong><span>Start {origin.map(n => n.toFixed(1)).join(' · ')} m</span></div>
      <WorldButton onPress={useCursor}>Use construction cursor</WorldButton>
      {custom.trim() ? <div className="ww-route-custom"><p className="ww-route-note">Custom points define this path. Edit them in More options.</p>
        <WorldButton onPress={() => { clear(); setCustom(''); }}>Use preset path</WorldButton></div> : <>
        {shapeControls}
        <div className="ww-route-presets" role="group" aria-label="Route length presets">{(scenic ? [96,180,288] : Object.values(SEGMENT_PRESETS)).map(metres => <WorldButton key={metres}
          label={'Route length ' + metres + ' metres'} selected={length === metres} onPress={() => { clear(); setLength(metres); }}>{metres} m</WorldButton>)}</div>
        {pathLength}
        {turn}
        {number('Entry heading (degrees)', yaw, setYaw, -180, 180, 15)}
        {!canal && slope}
      </>}
      {kind === 'road' && <p className="ww-route-note">Open cuts reshape unlocked mountains and hillside grids.</p>}
      {number('Clear width (m)', width, setWidth, 4, 48)}
      {covered && number('Clear height (m)', height, setHeight, 3, 24)}
      {canal && number('Water depth (m)', depth, setDepth, 1, 16)}
      <WorldButton label="More route options" expanded={advanced} controls="world-route-options" onPress={() => setAdvanced(!advanced)}>More options {advanced ? '−' : '+'}</WorldButton>
      {advanced && <div className="ww-route-options" id="world-route-options">
        <h3>Starting point</h3>
        {(['X', 'Y', 'Z'] as const).map((axis, i) => <div key={axis}>{number(`Entry ${axis} (m)`, origin[i], n => setOrigin(p => p.map((v, k) => k === i ? n : v) as V3), -99000, 99000, .5)}</div>)}
        {!covered && number('Clear height (m)', height, setHeight, 3, 24)}
        {!canal && number('Emergency shoulder per side (m)', shoulder, setShoulder, 0, 6, .5)}
        {number('Cut resolution (m)', resolution, setResolution, .5, 4, .5)}
        <p className="ww-route-note">Finer cuts use more collision shapes.</p>
        {!canal && <WorldButton selected={rails} onPress={() => { clear(); setRails(!rails); }}>Edge barriers: {rails ? 'On' : 'Off'}</WorldButton>}
        {canal && <WorldButton selected={waterfall} onPress={() => { clear(); setWaterfall(!waterfall); }}>Waterfall end: {waterfall ? 'On' : 'Off'}</WorldButton>}
        {canal && waterfall && <p className="ww-route-note">The waterfall rock closes this end of the waterway.</p>}
        <label className="ww-route-field">Custom centreline
          <textarea aria-label="Excavation custom path" rows={4} placeholder="X, Z or X, Y, Z per line" value={custom}
            onChange={e => { clear(); setCustom(e.target.value); }}/>
        </label>
        <p className="ww-route-note">Custom points replace the preset. Keep each bend within 30°; canal water stays level.</p>
      </div>}
      <div className="ww-route-actions"><WorldButton onPress={() => setStep('route')}>Route type</WorldButton>
        <WorldButton label="Preview collision cut" disabled={!doc} onPress={build}>Preview</WorldButton></div>
    </>}
    {step === 'review' && <>
      {activePreview ? <>
        <div className="ww-route-summary"><strong>{route.name}</strong><span>{activePreview.length.toFixed(1)} m</span></div>
        <p className="ww-route-note" role="status">Preview only · {activePreview.changed} landforms cut · {activePreview.shapes} collision shapes.</p>
        {activePreview.clearedScenery > 0 && <p className="ww-route-warning">Clears {activePreview.clearedScenery} trees or rocks from the road.</p>}
        <p className="ww-route-note">Inspect the cyan route in the world before applying.</p>
        {activePreview.obstructions.length ? <div className="ww-route-warning"><strong>Check passage clearance</strong>
          <ul>{activePreview.obstructions.slice(0, 6).map(name => <li key={name}>{name}</li>)}</ul>
          {activePreview.obstructions.length > 6 && <p>And {activePreview.obstructions.length - 6} more objects.</p>}</div>
          : <p className="ww-route-note">No remaining box obstructions in this passage.</p>}
        {activePreview.uncheckedAssets > 0 && <p className="ww-route-note">Nearby imported surfaces still need Apply & Test Drive to check their measured collision meshes.</p>}
        <div className="ww-route-actions"><WorldButton label="Cancel preview" onPress={() => { clear(); setStep('shape'); }}>Cancel</WorldButton>
          <WorldButton label="Apply excavation" onPress={apply}>Apply route</WorldButton></div>
      </> : <><p className="ww-route-note" role="status">The world changed. Preview the route again before applying.</p>
        <WorldButton onPress={() => setStep('shape')}>Edit shape</WorldButton></>}
    </>}
  </section>;
  return <section className="le-coastal-generator" aria-label="Collision excavation tools">
    <h3>Road, tunnel & canal excavation</h3>
    <p>Open cuts reshape unlocked mountains and hillside grids. Preview the physical shapes before applying. Existing roads and buildings stay editable.</p>
    <label className="le-title-label">Route type<select aria-label="Excavation route type" value={kind} onChange={e => chooseKind(e.target.value as RouteKind)}>
      <option value="trolley">Trolley track</option><option value="trolley-tunnel">Trolley tunnel</option>
      <option value="road">Open mountain road cut</option><option value="tunnel">Hillside tunnel</option>
      <option value="underpass">Urban underpass</option><option value="canal">Open canal</option><option value="canal-tunnel">Mountain canal tunnel</option>
    </select></label>
    {shapeControls}
    {!scenic && <label className="le-title-label">Segment preset<select aria-label="Excavation segment preset" value={Object.entries(SEGMENT_PRESETS).find(([, n]) => n === length)?.[0] ?? 'custom'} onChange={e => {
      const next = SEGMENT_PRESETS[e.target.value as keyof typeof SEGMENT_PRESETS]; if (next) { clear(); setLength(next); }
    }}><option value="custom" disabled>Custom length</option>{Object.entries(SEGMENT_PRESETS).map(([id, n]) => <option key={id} value={id}>{id} · {n} m</option>)}</select></label>}
    <div className="le-twin">{pathLength}{turn}</div>
    <div className="le-twin">{number('Clear width (m)', width, setWidth, 4, 48)}{number('Clear height (m)', height, setHeight, 3, 24)}</div>
    {!canal && <><div className="le-twin">{slope}{number('Emergency shoulder per side (m)',shoulder,setShoulder,0,6,.5)}</div><p>Hill presets: <button onClick={()=>{clear();setGrade(0);}}>Level</button><button onClick={()=>{clear();setGrade(8);}}>Gentle 8%</button><button onClick={()=>{clear();setGrade(18);}}>Steep 18%</button>{!scenic && <button onClick={()=>{clear();setGrade(25);}}>SF-style 25%</button>}</p><p>Width is the travel corridor; shoulders add usable width on both sides. Negative grades descend. Steep grades need a test drive.</p></>}
    {canal && number('Water depth (m)', depth, setDepth, 1, 16)}
    <div className="le-twin">{number('Cut resolution (m)', resolution, setResolution, .5, 4, .5)}{number('Entry heading (degrees)', yaw, setYaw, -180, 180, 15)}</div>
    <p>Smaller cut resolution makes finer rock edges and uses more colliders. The standard segment is 24 m.</p>
    {(['X', 'Y', 'Z'] as const).map((axis, i) => <div key={axis}>{number(`Entry ${axis} (m)`, origin[i], n => setOrigin(p => p.map((v, k) => k === i ? n : v) as V3), -99000, 99000, .5)}</div>)}
    <button onClick={useCursor}>Use construction cursor</button>
    <label className="le-title-label">Custom centreline (optional)
      <textarea aria-label="Excavation custom path" rows={4} placeholder="World X, Z or X, Y, Z per row; leave blank for preset" value={custom} onChange={e => { clear(); setCustom(e.target.value); }} />
    </label>
    <p>Custom points replace the preset. Round bends with intermediate points; each join allows up to 30°.</p>
    <label><input type="checkbox" checked={rails} onChange={e => { clear(); setRails(e.target.checked); }} /> Road edge barriers</label>
    {canal && <label><input type="checkbox" checked={waterfall} onChange={e => { clear(); setWaterfall(e.target.checked); }} /> Waterfall rock terminus (blocks passage)</label>}
    <button disabled={!doc} onClick={build}>Preview collision cut</button>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {preview && preview.base === doc && <>
      <p role="status">{preview.length.toFixed(1)} m route · {preview.changed} mountains cut · {preview.shapes} explicit colliders. Preview only.</p>
      {preview.clearedScenery > 0 && <p>Clears {preview.clearedScenery} trees or rocks from the road.</p>}
      <p>{preview.obstructions.length ? `Review remaining passage obstructions: ${preview.obstructions.slice(0, 8).join(', ')}${preview.obstructions.length > 8 ? '…' : ''}` : 'No remaining box obstructions in the requested passage.'}</p>
      {preview.uncheckedAssets > 0 && <p>Nearby imported road/model surfaces require Apply & Test Drive to check their measured collision meshes.</p>}
      <div className="le-twin"><button onClick={apply}>Apply excavation</button><button onClick={clear}>Cancel preview</button></div>
    </>}
    <h3>Harbor Exchange</h3>
    <p>Separate collision test district: mountain tunnel, curved cutting, canal, waterfall, elevated crossing and urban underpass.</p>
    <button onClick={() => { clear(); void switchBuilderWorld(HARBOR_EXCHANGE_ID); }}>Open Harbor Exchange</button>
  </section>;
}
