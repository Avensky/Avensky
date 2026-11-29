// Local-only UI contracts. Never mark these as server accepted or send them over a socket.
export const WHEELS = ["movement","objective","support","awareness","social","vehicle"];
export function commandsForWheel(catalog,wheel){return WHEELS.includes(wheel)?catalog.commands.filter(c=>c.wheel===wheel&&c.universal===true&&c.createsPing===false):[];}

export function activeLocalPing(ping,session,now){return !!ping&&typeof session==="string"&&session.length>0&&ping.session===session&&Number.isFinite(now)&&now>=ping.createdAt&&now<ping.expiresAt&&Number.isFinite(ping.x)&&Number.isFinite(ping.z);}

export function mapTapValid({durationMs,travelPx,cancelled,inside}){return cancelled===false&&inside===true&&Number.isFinite(durationMs)&&durationMs>=0&&durationMs<=500&&Number.isFinite(travelPx)&&travelPx>=0&&travelPx<=8;}

export function localPing(session,point,now,sequence){if(typeof session!=="string"||!session||!point||!Number.isFinite(point.x)||!Number.isFinite(point.z)||!Number.isFinite(now)||now<0||!Number.isSafeInteger(sequence)||sequence<1)return null;return {id:"local:"+sequence,session,x:point.x,z:point.z,createdAt:now,expiresAt:now+30000};}

export function commandPreview(catalog,intent,session,ping,now){
 const command=catalog.commands.find(c=>c.intent===intent&&WHEELS.includes(c.wheel)&&c.universal===true&&c.createsPing===false);
 if(!command||typeof session!=="string"||!session||!Number.isFinite(now))return null;
 if(command.requiresActivePing&&!activeLocalPing(ping,session,now))return null;
 const entry=catalog.entries.find(e=>e.triggerId===command.triggerId&&e.eligibility.universal===true&&e.lines.some(l=>!l.personalityPreference));
 const line=entry?.lines.find(l=>!l.personalityPreference);
 if(!line)return null;
 return {intent:command.intent,label:command.label,subtitle:line.subtitle,pingId:command.requiresActivePing?ping.id:null,session,createdAt:now,expiresAt:now+3500,localOnly:true};
}
