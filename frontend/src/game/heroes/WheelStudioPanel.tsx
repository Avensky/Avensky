import {counts, grooves} from './wheelPatterns';
import {STRIPES} from '../preview/garageWraps';
import {useId, useLayoutEffect, useState} from 'react';
import {CollapsibleMenuPanel} from '../../components/menus/CollapsibleMenuPanel';
import {useGarageRimPreview} from './garageRimPreview';
import {treadOf, wheelStudyAvailable, type Wheel} from './wheelStudio';

// Keep the spokes visible on the tile even with a near-black finish.
function rimBackdrop(color: string) {
  const [red, green, blue] = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
  return red * .299 + green * .587 + blue * .114 < 100 ? "#b6bfcc" : "#141720";
}

export function RimIcon({id, color}: {id:string; color:string}) {
  const count = id === "wire" ? 24 : id === "mesh" ? 12 : id === "eight" ? 8 :
    id === "turbine" ? 10 : id === "bead" ? 6 : 5;
  const crossed = id === "wire" || id === "mesh";
  const backdrop = rimBackdrop(color);
  return (
    <svg viewBox="-24 -24 48 48" aria-hidden="true" fill="none" stroke={color}>
      <circle r="22" fill={backdrop} stroke="#777f8b" />
      <circle r="18" strokeWidth={id === "bead" ? 4 : 2} />
      {Array.from({length:count}, (_, n) =>
        <g key={n} transform={`rotate(${n*360/count})`}>
          {id === "bead" && <circle cy="-18" r="1" fill={backdrop} stroke="none" />}
          {crossed ? <path d="M0 -4L-9 -15M0 -4L9 -15" strokeWidth={id === "wire" ? .65 : 1.3} /> :
            <path d={id === "turbine" ? "M0 -4Q8 -7 5 -17" : "M0 -4V-17"}
              strokeWidth={id === "factory" ? 6 : id === "five" ? 3.5 : 2.5} />}
        </g>)}
      <circle r="4" strokeWidth="2" />
    </svg>
  );
}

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
export function WheelArt({wheel:w, detail}: {wheel:Wheel; detail:'rim'|'tire'|'tread'|'wall'}) {
  const id = useId();
  const n = counts[w.rim], tread = treadOf(w);
  const slotted = ['mesh','camaro','brz'].includes(w.rim);
  const tire = w.tireWidth / 100 * 51, rim = w.rimWidth / 100 * 43;
  const shine = {cut:0.42, gloss:0.58, satin:0.15, chrome:0.9}[w.finish];
  const side = {black:'#1d2024', white:'#f6efdb', red:'#e6463b', gold:'#f6c75b'}[w.wall];
  const backdrop = rimBackdrop(w.face);
  const frame = detail==='tire'?'0 0 176 108':detail==='tread'?'99 0 82 93':'0 0 102 108';
  return <svg viewBox={frame} aria-hidden="true">
      <defs>
        <linearGradient id={id+'face'} x2="25%" y2="100%">
          <stop stopColor={w.face}/><stop offset=".35" stopColor="white" stopOpacity={shine}/>
          <stop offset=".48" stopColor={w.face}/><stop offset=".8" stopColor="black" stopOpacity=".58"/>
          <stop offset="1" stopColor={w.face}/>
        </linearGradient>
        <pattern id={id+'tread'} patternUnits="userSpaceOnUse" width="64" height="14">
          <rect width="64" height="14" fill="#69717c"/>
          <path d={grooves[tread]} stroke="#090e16" strokeWidth={tread==='mud'?5:2.5} fill="none"/>
        </pattern>
      </defs>
      {detail!=='tread' && <g transform="translate(51 54)">
        <circle r="49" fill="#16191f" stroke="#404957"/>
        <circle r="43" fill="none" stroke={side} strokeWidth={w.wall==='white'?6:2}/>
        <g transform={'scale('+({stock:.92,brz:1,ae86:.96,cx30:.86}[w.tire])+')'}>
          <circle r="35" fill={w.rim==='steel'?w.face:backdrop} stroke={w.lip} strokeWidth="4"/>
          {Array.from({length:n},(_,i)=><g key={i} transform={'rotate('+(360*i/n)+')'}>
            {w.rim==='steel'?<circle cy="-25" r="5" fill={backdrop}/>:
              <path d={spokes[w.rim]} fill={slotted?'none':w.face} stroke={slotted?w.face:'none'} strokeWidth={w.rim==='mesh'?1.6:3}/>}
          </g>)}
          <circle r="32" fill={'url(#'+id+'face)'} opacity={shine*.55}/>
          <circle r="10" fill={w.face}/>
          {Array.from({length:5},(_,i)=><circle key={i} cy="-7" r="1.8" transform={'rotate('+i*72+')'} fill={w.hardware}/>)}
          <circle r="4" fill={w.hardware}/>
        </g>
      </g>}
      {(detail==='tire' || detail==='tread') && <g transform={'translate('+(140-tire/2)+' 5) scale('+(tire/64)+' 1)'}>
        <rect width="64" height="85" rx="7" fill={'url(#'+id+'tread)'} stroke="#14161c"/>
      </g>}
      {detail==='tire' && <rect x={140-rim/2} y="95" width={rim} height="6" fill={w.face} stroke={w.lip}/>}
    </svg>;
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
