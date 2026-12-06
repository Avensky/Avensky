import { useConnectionView, useMotionView } from "../../store/session/networkViews";
import { stagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import {useState} from 'react';
import {useLayoutStore} from '../state/layoutStore';
import {useSocialStore} from '../../store/social/socialStore';

import {useInputStore} from '../../store/input/inputStore';
import {useUIStore} from '../../store/menus/uiStore';
import {useBuilderStore} from '../state/builderStore';
import {useVehicleEditorStore} from './vehicleEditorStore';
import './vehicleEditor.css';
/** Tools for the dedicated editor session. */
export function EditorDriveBar(){
 const active=useSocialStore(s=>s.view?.alpha?.active),connected=useConnectionView(s => s.connected);
 const motion=useMotionView(s => stagingTestVehicle(s.getMe()?.vehicle_id)?.motion);
 const [open,setOpen]=useState(false);
 if(active?.mode !== 'editor'||!connected)return null;
 const show=(workspace:'layout'|'vehicle',presentation:'workspace'|'hud')=>{
  useInputStore.getState().releaseControls();
  useVehicleEditorStore.getState().setView('chase');
  useBuilderStore.setState({workspace,presentation});
  if(presentation==='hud')useLayoutStore.setState({view:'3d'});
  useUIStore.getState().setOverlay('world_builder');setOpen(false);
 };
 return <section className="world-edit-tools" aria-label="World editor HUD tools">
  {(!motion || motion === 'ground') && <button onClick={()=>show('vehicle','workspace')}>EDIT VEHICLE</button>}
  <button aria-label="World tools" aria-expanded={open} onClick={()=>setOpen(!open)}>WORLD ▾</button>
  {open&&<div className="world-edit-tool-menu"><button onClick={()=>show('layout','workspace')}>WORLD EDITOR</button><button onClick={()=>show('layout','hud')}>BUILD IN WORLD</button></div>}
 </section>;
}
