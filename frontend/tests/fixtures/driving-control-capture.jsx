// Standalone operator fixture. Sample only the four driving axes and raw cable.
import {useEffect,useRef,useState} from "react";
import {Keyboard} from "../../src/controls/Keyboard";
import {ProgressiveParking} from "../../src/ui/Cockpit/mechanical/ProgressiveParking";
import {inputRef} from "../../src/store/input/inputStore";
import {handbrakeAtSend} from "../../src/store/input/deviceAnalog";

export function DrivingControlCapture({vehicle,revision}) {
  const [device,setDevice]=useState("keyboard");
  const [status,setStatus]=useState("Ready");
  const [download,setDownload]=useState(null);
  const timer=useRef(null);
  useEffect(()=>()=>clearInterval(timer.current),[]);
  useEffect(()=>()=>{if (download) URL.revokeObjectURL(download.url);},[download]);

  function record() {
    if (timer.current!==null) return;
    const started=performance.now(),samples=[];
    setDownload(null);
    setStatus("Recording for 3 seconds");
    const abort=()=>{
      clearInterval(timer.current);
      timer.current=null;
      setStatus("Capture interrupted. Keep the fixture visible and retry.");
    };
    const sample=()=>{
      const now=performance.now(),ms=now-started;
      if (document.hidden || ms>4000 || (samples.length && ms-samples.at(-1)[0]>250)) {
        abort();
        return;
      }
      const {steer,throttle,brake,handbrake}=inputRef.current;
      const buffered=handbrakeAtSend(inputRef.current,vehicle,now);
      samples.push([ms,steer,throttle,brake,handbrake,buffered]);
      if (ms<3000) return;
      clearInterval(timer.current);
      timer.current=null;
      const data={version:1,basis:"browser-sample",revision,device,samples};
      setDownload({device,url:URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}))});
      setStatus("Capture ready");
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
