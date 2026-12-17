// Input classification and local burst tracker; no DOM or network.
export function isCharacterTap({durationMs,maxTravelPx,endHit,cancelled}) {
  return cancelled===false&&endHit===true&&Number.isFinite(durationMs)&&durationMs>=0&&durationMs<=450&&Number.isFinite(maxTravelPx)&&maxTravelPx>=0&&maxTravelPx<=8;
}
export function createPokeTracker({required=3,windowMs=2500,cooldownMs=30000}={}) {
  let key=null,taps=[],last= -Infinity,lastReply= -Infinity;
  return {
    record(sceneKey,now) {
      if(typeof sceneKey!=="string"||!sceneKey||!Number.isFinite(now)||now<last)return false;
      if(sceneKey!==key){key=sceneKey;taps=[];}
      last=now;
      if(now-lastReply<cooldownMs){taps=[];return false;}
      taps=taps.filter(time=>now-time<=windowMs);
      taps.push(now);
      if(taps.length<required)return false;
      taps=[];lastReply=now;return true;
    },
    reset(){key=null;taps=[];},
  };
}
