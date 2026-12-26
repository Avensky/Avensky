import {counts, grooves} from './wheelPatterns';
import {STRIPES} from '../preview/garageWraps';
import {useId, useLayoutEffect, useState} from 'react';
import {CollapsibleMenuPanel} from '../../components/menus/CollapsibleMenuPanel';
import {colorChannels} from '../preview/garageRims';
import {useGarageRimPreview} from './garageRimPreview';
import {
  RIMS, TIRES, TREADS, FINISHES, WALLS, editWheels, initialWheels,
  canFitWheels, wheelWidthRange, tireWidthLimit, type Setup, treadOf, wheelStudyAvailable, type Wheel, type Target,
} from './wheelStudio';

const spokes = {
  stock: 'M-4 -5L-4 -33H4V-5Z', brz: 'M-2 -6L-4 -19L-13 -31M2 -6L4 -19L13 -31',
  ae86: 'M-4 -6L-2 -33H5L4 -6Z', camaro: 'M-3 -5L-5 -33M3 -5L5 -33',
  cx30: 'M-2 -6L-6 -22L1 -33H5L-1 -22L3 -6Z',
  charger70: 'M-5 -5Q-4 -20 -12 -32H12Q4 -20 5 -5Z',
  mesh: 'M-1 -7L12 -32M1 -7L-12 -32', turbine: 'M-4 -6Q-11 -26 1 -34L15 -31Q2 -29 3 -6Z',
  mini: 'M-5 -5Q-8 -12 -7 -25L-2 -35H6L1 -22L5 -5Z',
  skyline34: 'M-5 -8L-6 -30L-9 -35H9L5 -31L4 -8Z',
  enforcer: 'M-2 -7L-11 -29L-9 -35L4 -34L2 -29L4 -7Z',
  interceptor: 'M-4 -7L-12 -33L-7 -34L0 -22L4 -35L13 -32L3 -6Z',
  sierra: 'M-5 -6L-10 -34H10L5 -6ZM-2 -16H2L4 -30H-4Z',
  supra: 'M-6 -7Q-3 -24 -6 -35H1L4 -22L8 -34H11Q3 -19 5 -7Z',
  wire: 'M-2 -6L17 -31L18 -30L0 -5L-16 -32L-15 -33Z',
  aero: 'M-2 -4L-9 -25L-6 -35L-3 -35L-4 -28L3 -32L5 -34L7 -32L6 -7Z',
  trident: 'M-9 -5L-13 -34H15Q1 -23 7 -4Z',
  rally: 'M-2 -7L-6 -28V-34H6V-28L2 -7Z',
  steel: '',
};
function Sketch({wheel:w, name}: {wheel:Wheel; name:string}) {
  const id = useId();
  const n = counts[w.rim], tread = treadOf(w);
  const slotted = ['mesh','camaro','brz'].includes(w.rim);
  const tire = w.tireWidth / 100 * 51, rim = w.rimWidth / 100 * 43;
  const shine = {cut:0.42, gloss:0.58, satin:0.15, chrome:0.9}[w.finish];
  const side = {black:'#1d2024', white:'#f6efdb', red:'#e6463b', gold:'#f6c75b'}[w.wall];
  return <div style={{flex:'1 1 125px', minWidth:0}}>
    <strong>{name}</strong>
    <svg viewBox="0 0 176 108" width="100%" role="img" aria-label={name+' '+RIMS[w.rim]+', '+TIRES[w.tire]+', '+TREADS[tread]}>
      <defs>
        <linearGradient id={id+'face'} x2="25%" y2="100%">
          <stop stopColor={w.face}/><stop offset=".35" stopColor="white" stopOpacity={shine}/>
          <stop offset=".48" stopColor={w.face}/><stop offset=".8" stopColor="black" stopOpacity=".58"/>
          <stop offset="1" stopColor={w.face}/>
        </linearGradient>
        <pattern id={id+'tread'} patternUnits="userSpaceOnUse" width="64" height="14">
          <rect width="64" height="14" fill="#3a4046"/>
          <path d={grooves[tread]} stroke="#090e16" strokeWidth={tread==='mud'?5:2.5} fill="none"/>
        </pattern>
      </defs>
      <g transform="translate(51 54)">
        <circle r="49" fill="#16191f" stroke="#404957"/>
        <circle r="43" fill="none" stroke={side} strokeWidth={w.wall==='white'?6:2}/>
        <g transform={'scale('+({stock:.92,brz:1,ae86:.96,cx30:.86}[w.tire])+')'}>
          <circle r="35" fill={w.rim==='steel'?w.face:'#10141e'} stroke={w.lip} strokeWidth="4"/>
          {Array.from({length:n},(_,i)=><g key={i} transform={'rotate('+(360*i/n)+')'}>
            {w.rim==='steel'?<circle cy="-25" r="5" fill="#12151a"/>:
              <path d={spokes[w.rim]} fill={slotted?'none':w.face} stroke={slotted?w.face:'none'} strokeWidth={w.rim==='mesh'?1.6:3}/>}
          </g>)}
          <circle r="32" fill={'url(#'+id+'face)'} opacity={shine*.55}/>
          <circle r="10" fill={w.face}/>
          {Array.from({length:5},(_,i)=><circle key={i} cy="-7" r="1.8" transform={'rotate('+i*72+')'} fill={w.hardware}/>)}
          <circle r="4" fill={w.hardware}/>
        </g>
      </g>
      <g transform={'translate('+(140-tire/2)+' 5) scale('+(tire/64)+' 1)'}>
        <rect width="64" height="85" rx="7" fill={'url(#'+id+'tread)'} stroke="#14161c"/>
      </g>
      <rect x={140-rim/2} y="95" width={rim} height="6" fill={w.face} stroke={w.lip}/>
    </svg>
    <small>Rim {w.rimWidth}% · tire {w.tireWidth}%</small>
  </div>;
}

const fields = {rim:RIMS, tire:TIRES, tread:TREADS, finish:FINISHES, wall:WALLS};
const labels = {rim:'Rim design', tire:'Tire', tread:'Tread', finish:'Finish', wall:'Sidewall'};
export function WheelStudioPanel({vehicle,installed,edit}: {vehicle:string;installed?:Setup|null;edit:(patch:{wheels:Setup|null})=>void}) {
  const [setup, setSetup] = useState(() => installed ?? initialWheels(vehicle));
  const [target, setTarget] = useState<Target>('both');
  const [tint, setTint] = useState(false);
  const channels = colorChannels(vehicle);
  const fits = canFitWheels(vehicle);
  const [fitted,setFitted] = useState(false);
  const bound = useGarageRimPreview(s => s.bound === vehicle);
  useLayoutEffect(() => {
    if (!fitted && (!channels || !tint)) return;
    const preview = {id:vehicle, setup, fitted};
    useGarageRimPreview.setState({preview});
    return () => {
      if (useGarageRimPreview.getState().preview === preview) useGarageRimPreview.setState({preview:null});
    };
  }, [channels, tint, vehicle, setup, fitted]);

  if (!wheelStudyAvailable(vehicle)) return null;
  const w = setup[target==='rear'?'rear':'front'];
  const set = (change: Partial<Wheel>) => setSetup(old => editWheels(old, target, change));
  const [minWidth,maxWidth]=wheelWidthRange(vehicle);
  const mixed = target==='both' && (Object.keys(w) as (keyof Wheel)[]).some(k => setup.front[k]!==setup.rear[k]);
  return <CollapsibleMenuPanel className="vehicle-studio-card vehicle-paint-group"
    title="Wheels & tires" summary={installed?'Equipped':fits?'Custom set':'Sketch only'} defaultCollapsed>
    <div style={{display:'flex', flexWrap:'wrap', gap:8}}>
      <Sketch name="Front" wheel={setup.front}/><Sketch name="Rear" wheel={setup.rear}/>
    </div>
    <small>{fits?'Custom designs use the original hubs. Widths are visual only. Grip stays unchanged.':'Sketch only. This vehicle has no verified tire fit yet.'}</small>
    {fits && <>
      <button type="button" className="menu-control" data-controller-row aria-pressed={fitted}
        onClick={()=>{setTint(false);setFitted(!fitted);}}>{fitted?'End wheel preview':'Preview wheels on car'}</button>
      <button type="button" className="menu-control" data-controller-row
        onClick={()=>{setFitted(false);setTint(false);edit({wheels:setup});}}>Equip wheels</button>
      {installed && <button type="button" className="menu-control" data-controller-row
        onClick={()=>{setFitted(false);setTint(false);edit({wheels:null});setSetup(initialWheels(vehicle));}}>Remove custom wheels</button>}
    </>}
    <label data-controller-row>Apply changes to
      <select value={target} onChange={e=>setTarget(e.target.value as Target)}>
        <option value="both">Both axles</option><option value="front">Front only</option><option value="rear">Rear only</option>
      </select>
    </label>
    {mixed && <small>Controls show the front. Each edit changes only that field on both axles.</small>}
    {(Object.keys(fields) as (keyof typeof fields)[]).map(key=>
      <label key={key} data-controller-row>{labels[key]}
        <select value={w[key]} onChange={e=>set({[key]:e.target.value})}>
          {Object.entries(fields[key]).map(([id,title])=><option key={id} value={id}>{title}</option>)}
        </select>
      </label>)}
    {(['face','lip','hardware'] as const).map(key=>
      <label key={key} data-controller-row>{key==='face'?'Rim face':key==='lip'?'Lip / barrel':'Hardware'}
        <input type="color" value={w[key]} onChange={e=>set({[key]:e.target.value})}/>
      </label>)}
    {(['rimWidth','tireWidth'] as const).map(key=>
      <label key={key} data-controller-row>{key==='rimWidth'?'Rim width':'Tire width'} <output>{w[key]}%</output>
        <select aria-label={key==='rimWidth'?'Rim width':'Tire width'} value={w[key]} onChange={e=>set({[key]:Number(e.target.value)})}>
          {Array.from({length:11},(_,i)=>75+5*i).map(v=><option key={v} value={v}
            disabled={v<minWidth || v>(key==='tireWidth'?tireWidthLimit(vehicle,target):maxWidth)}>{v}%</option>)}
        </select>
      </label>)}
    {(vehicle==="brz" || vehicle==="camaro") && <small>100% matches the stock tire width. Wider and narrower settings scale to fit each axle at full steering lock.</small>}
    {maxWidth<125 && <small>Body clearance limits both widths to {minWidth}–{maxWidth}%.</small>}
    {vehicle==="sierra" && tireWidthLimit(vehicle,target)<125 && <small>Sierra rear tires clear the trim up to 120%. Select Front only for 125%.</small>}
    {channels && <button type="button" className="menu-control" data-controller-row aria-pressed={tint}
      onClick={()=>{setFitted(false);setTint(v=>!v);}}>{tint?'Restore model colors':'Try colors on model'}</button>}
    <small aria-live="polite">{fitted?'Preview active. Equip to save.':!tint?'Only equipped wheels carry over to driving.':
      bound?channels+' on the original model. Other details stay in the sketch.':'No complete wheel map active. Showing sketch only.'}</small>
    <button type="button" className="menu-control" data-controller-row onClick={()=>{
      setSetup(initialWheels(vehicle));setFitted(false);setTint(false);setTarget('both');
    }}>Reset both axles</button>
  </CollapsibleMenuPanel>;
}

export function WrapStudioPanel({vehicle}:{vehicle:string}) {
  const [style, setStyle] = useState(0);
  const [ink, setInk] = useState('#ee5a16');
  const [accent, setAccent] = useState('#121a36');
  const bound = useGarageRimPreview(s=>s.wrapBound === vehicle);
  useLayoutEffect(()=>{
    if (!style) return;
    const wrap = {id:vehicle,style,ink,accent};
    useGarageRimPreview.setState({wrap});
    return ()=>{
      if (useGarageRimPreview.getState().wrap === wrap) useGarageRimPreview.setState({wrap:null});
    };
  }, [vehicle,style,ink,accent]);
  if (!wheelStudyAvailable(vehicle)) return null;
  return <CollapsibleMenuPanel className="vehicle-studio-card vehicle-paint-group"
    title="Stripes & wraps" summary="Garage preview" defaultCollapsed>
    <label data-controller-row>Pattern
      <select aria-label="Wrap pattern" value={style} onChange={e=>setStyle(Number(e.target.value))}>
        {STRIPES.map((title,i)=><option key={title} value={i}>{title}</option>)}
      </select>
    </label>
    <label data-controller-row>Primary ink<input type="color" value={ink} onChange={e=>setInk(e.target.value)}/></label>
    <label data-controller-row>Accent ink<input type="color" value={accent} onChange={e=>setAccent(e.target.value)}/></label>
    <small aria-live="polite">{style&&!bound?'Waiting for a compatible painted body.':'Temporarily replaces the side wrap. Exit to restore it.'}</small>
    <button type="button" className="menu-control" data-controller-row onClick={()=>setStyle(0)}>Clear stripe preview</button>
  </CollapsibleMenuPanel>;
}
