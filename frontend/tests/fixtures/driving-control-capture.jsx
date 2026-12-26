// Standalone operator fixture. Sample only the four driving axes and raw cable.
import {useEffect,useRef,useState} from "react";
import {Keyboard} from "../../src/controls/Keyboard";
import {ProgressiveParking} from "../../src/ui/Cockpit/mechanical/ProgressiveParking";
import {inputRef} from "../../src/store/input/inputStore";
import {activeAnalogSources,handbrakeAtSend,resetSteering,steeringAtSend} from "../../src/store/input/deviceAnalog";

export function DrivingControlCapture({vehicle,revision,automatedKeyboard=false}) {
  const [device,setDevice]=useState("keyboard");
  const [status,setStatus]=useState("Ready");
  const [download,setDownload]=useState(null);
  const timer=useRef(null);
  useEffect(()=>{
    const cancel=message=>{
      if (timer.current===null) return;
      clearInterval(timer.current);
      timer.current=null;
      setStatus(message);
    };
    const interrupt=()=>cancel("Capture interrupted. Keep the fixture visible and focused, then retry.");
    const disconnect=()=>{
      if (device==="gamepad") cancel("Controller disconnected during capture. Reconnect and record again.");
    };
    const cancelTouch=event=>{
      if (device==="touch" && event.pointerType==="touch")
        cancel("Touch gesture cancelled. Record the turn and cable release again.");
    };
    const visibilityChanged=()=>{ if (document.hidden) interrupt(); };
    window.addEventListener("pointercancel",cancelTouch,true);
    window.addEventListener("blur",interrupt);
    window.addEventListener("gamepaddisconnected",disconnect);
    document.addEventListener("visibilitychange",visibilityChanged);
    return ()=>{
      clearInterval(timer.current);
      window.removeEventListener("pointercancel",cancelTouch,true);
      window.removeEventListener("blur",interrupt);
      window.removeEventListener("gamepaddisconnected",disconnect);
      document.removeEventListener("visibilitychange",visibilityChanged);
    };
  },[device]);
  useEffect(()=>()=>{if (download) URL.revokeObjectURL(download.url);},[download]);

  function record() {
    if (timer.current!==null) return;
    resetSteering();
    const started=performance.now(),samples=[];
    setDownload(null);
    setStatus("Recording for 3 seconds");
    const stop=message=>{
      clearInterval(timer.current);
      timer.current=null;
      setStatus(message);
    };
    const sample=()=>{
      const now=performance.now(),ms=now-started;
      if (samples.length && ms<=samples.at(-1)[0]) {
        stop("The capture clock could not distinguish consecutive samples. Retry with a higher-resolution browser timer.");
        return;
      }
      if (document.hidden || ms>4000 || (samples.length && ms-samples.at(-1)[0]>250)) {
        stop("Capture interrupted. Keep the fixture visible and retry.");
        return;
      }
      const {throttle,brake,handbrake}=inputRef.current;
      const steer=steeringAtSend(inputRef.current,vehicle,now);
      const buffered=handbrakeAtSend(inputRef.current,vehicle,now);
      const other=activeAnalogSources(now).find(source=>{
        const family=source==="keyboard" || source==="gamepad" ? source : "touch";
        return family!==device;
      });
      if (other) {
        stop("Capture used "+other+" input. Use only the selected controls and retry.");
        return;
      }
      // frs_control_sample_replay checks both endpoints and uses the
      // send-buffered cable for a tap that fell between samples.
      const axes=[steer,throttle,brake,handbrake,buffered];
      const neutral=inputRef.current.steer===0 && axes.every(value=>Math.abs(value)<.001);
      if (!samples.length && !neutral) {
        stop("Start with all controls neutral and record again.");
        return;
      }
      samples.push([ms,...axes]);
      if (ms<3000) return;
      if (!neutral) {
        stop("Release all controls before the recording ends and try again.");
        return;
      }
      if (!samples.some(row=>Math.abs(row[1])>.05)) {
        stop("Steer into the turn during the recording and try again.");
        return;
      }
      if (!samples.some(row=>Math.abs(row[1])>.05 && row[5]>=.95)) {
        stop("Tap the e-brake fully while steering into the turn and try again.");
        return;
      }
      stop("Capture ready");
      const data={version:1,basis:automatedKeyboard ? "simulated-dom" : "browser-sample",
        ...(automatedKeyboard && {inputOrigin:"playwright-keyboard"}),revision,device,samples};
      setDownload({device,url:URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}))});
    };
    timer.current=setInterval(sample,1000/60);
    sample();
  }
  const recording=timer.current!==null;
  return <section>
    <Keyboard/>
    <ProgressiveParking strength={0} disabled={false} pending={false}/>
    <p>Start neutral, steer into a turn, tap the cable, then release all controls before recording ends.</p>
    <label>Input in use <select disabled={recording} value={device} onChange={e=>setDevice(e.target.value)}>
      <option>keyboard</option><option>gamepad</option><option>touch</option>
    </select></label>
    <button disabled={recording} onClick={record}>Record controls</button>
    <p role="status">{status}</p>
    {download && <a href={download.url} download={"frs-"+download.device+"-controls.json"}>Save local replay</a>}
  </section>;
}
