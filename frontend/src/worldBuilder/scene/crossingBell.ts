// One audible strike per lamp beat, even where two trains and four masts overlap.
export function bellPulse(distance:number,ambience:number){
  return .19*ambience*Math.max(0,1-Math.max(distance-8,0)/87)**2;
}
export function playBell(context:BaseAudioContext,output:AudioNode,level:number){
  const now=context.currentTime;
  const voices=[ [793,1],[1256,.39],[2173,.15] ].map(([frequency,weight])=>{
    const tone=context.createOscillator(),gain=context.createGain();
    tone.frequency.value=frequency;
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(level*weight,now+.006);
    gain.gain.exponentialRampToValueAtTime(.00001,now+.45);
    tone.connect(gain).connect(output);
    tone.onended=()=>{tone.disconnect();gain.disconnect();};
    tone.start(now);tone.stop(now+.46);
    return gain;
  });
  return ()=>voices.forEach(gain=>gain.disconnect());
}
