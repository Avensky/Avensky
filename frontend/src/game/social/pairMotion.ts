// Full-body blocking in stage units. Never issue a world gesture or an equip command.
export const motions = ["talk", "argue", "step", "sway", "cheek", "peck", "kiss", "hold"] as const;
export type Motion = typeof motions[number];
export type Reply = "waiting" | "yes" | "no";
export type PairScene = {
  id: string; category: string; title: string; place: string; tag: string;
  a: string; b: string; after: string; no: string; respect: string;
  moodA: string; moodB: string; beatA: string; beatB: string; motion: Motion;
};
export function isPairScene(value: unknown): value is PairScene {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return ["id","category","title","place","tag","a","b","after","no","respect","moodA","moodB","beatA","beatB"]
    .every(k => typeof item[k] === "string" && item[k].trim().length > 0)
    && motions.some(m => m === item.motion);
}

// The review simulates both inputs locally. Live invites need server authority.
// Neither animation ticks nor dialogue can advance an invitation.
export const pairActions = {
  talk: null, argue: null, step: "Two-step", sway: "Close dance",
  cheek: "Cheek touch", peck: "Cheek kiss", kiss: "Kiss", hold: "Embrace",
} as const satisfies Record<Motion, string | null>;

export type PreviewPhase = "ready" | "offered" | "accepted" | "declined";
export type PreviewInput = "invite" | "accept" | "decline" | "stop";
export function previewTransition(phase: PreviewPhase, input: PreviewInput): PreviewPhase {
  if (input === "stop") return "ready";
  if (phase === "ready" && input === "invite") return "offered";
  if (phase === "offered" && input === "accept") return "accepted";
  if (phase === "offered" && input === "decline") return "declined";
  return phase;
}

export function previewReply(phase: PreviewPhase): Reply {
  return phase === "accepted" ? "yes" : phase === "declined" ? "no" : "waiting";
}

function ease(value: number) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

export function pairFrame(motion: Motion, reply: Reply, seconds: number) {
  const t = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const yes = reply === "yes";
  const dance = motion === "step" || motion === "sway";
  const contact = yes && ["sway","cheek","peck","kiss","hold"].includes(motion);
  const approach = contact ? ease((t - 0.2) / 1.6) : 0;
  const reach = contact ? ease((t - 1.05) / 1.3) : 0;
  const lean = contact && (motion === "kiss" || motion === "peck")
    ? ease((t - 1.85) / 0.95) * (1 - ease((t - (motion === "peck" ? 3.05 : 3.85)) / 0.9)) : 0;
  const beat = yes && dance ? Math.sin(2.65 * t) * ease(t / 1.2) : 0;
  const gap = 88 - (motion === "cheek" ? 46 : motion === "sway" ? 51 : 57) * approach
    + (reply === "no" ? 14 * ease(t) : 0);
  return {t, gap, beat, approach, reach, lean, contact};
}

// Side-view study for two adult stand-ins. The camera stays wide at the end.
export function drawPair(ctx: CanvasRenderingContext2D, motion: Motion, reply: Reply, seconds: number, swim: boolean) {
  const {t, gap, beat, approach, reach, lean, contact} = pairFrame(motion, reply, seconds);
  ctx.save();
  ctx.scale(ctx.canvas.width / 640, ctx.canvas.height / 360);
  const sky = ctx.createLinearGradient(0,0,0,360);
  sky.addColorStop(0,"#242247");
  sky.addColorStop(.44,"#b36280");
  sky.addColorStop(.60,"#ffc184");
  sky.addColorStop(.61,"#59446b");
  sky.addColorStop(1,"#122143");
  ctx.fillStyle = sky;
  ctx.fillRect(0,0,640,360);
  const oval = (x:number,y:number,w:number,h:number,color:string,angle=0) => {
    ctx.beginPath();
    ctx.ellipse(x,y,w,h,angle,0,Math.PI*2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  function stroke(x:number,y:number,u:number,v:number,width:number,color:string) {
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(u,v);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    ctx.stroke();
  }
  const shape = (path:string, color:string) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  };
  oval(480,167,33,33,"#ffe5b0");
  shape("M0 165 Q80 195 109 182 T235 201 L333 210 L435 208 Q524 183 560 194 L640 151 V220 H0Z","#3a3458");
  for (let i=0;i<51;i++) {
    const x = (i*97)%650, y = 220 + (i*17)%65;
    stroke(x,y,x+12+(i%9)*4,y,1,Math.abs(x-465)<46 ? "#ffb08199" : "#beb5e133");
  }
  for (let i=0;i<23;i++) {
    const x=i*9-15, y=210-(i*23)%68;
    ctx.fillStyle="#232544";
    ctx.fillRect(x,y,11,10+217-y);
    ctx.fillStyle="#fcd695";
    ctx.fillRect(x+3,y+5,2,2);
  }
  ctx.fillStyle="#131b32";
  ctx.fillRect(0,287,640,73);
  for (let i=0;i<8;i++) stroke(35+i*84,207,35+i*84,287,4,"#181f39");
  stroke(0,207,640,207,5,"#161e36");
  stroke(0,204,640,204,1,"#ffb07e");
  stroke(0,278,640,278,2,"#222644");
  for (let i=0;i<9;i++) stroke(i*96-60,360,i*75,287,1,"#242a43");
  oval(320,326,150,13,"#090f22aa");

  function actor(a: boolean, arms: boolean) {
    const sign = a ? 1 : -1;
    const skin = a ? "#eaa074" : "#a9624e";
    const shade = a ? "#b96450" : "#703c39";
    const hair = a ? "#391c30" : "#171525";
    const cloth = a ? "#20c3bf" : "#faaf63";
    const shift = beat * (motion === "step" ? 18 * sign : 9);
    const x = 320 - sign * gap + shift;
    const bow = lean * (motion === "peck" ? (a ? 23 : 1) : 12.8);
    const lift = (a ? 0 : -13 + (motion === "peck" ? 15 : 12) * lean) + Math.abs(beat)*2;
    const y = 94 + lift + 1.1 * Math.sin(t*2 + (a ? 0 : 1)) * (1-lean);
    const top = 175 + Math.abs(beat)*3;
    const chest = bow*.55 + beat * 2 * sign;
    const nod = motion === "argue" && reply !== "no" ? 4*Math.sin(t*4) : 0;
    const faceX = 2 + bow + nod;
    const faceY = y - 38;
    const handOnCheek = motion === "cheek" && a;
    ctx.save();
    ctx.translate(x,0);
    ctx.scale(sign,1);
    function arm(front: boolean) {
      const c = front ? skin : shade;
      const gesture = (reply === "waiting" ? a : !a) && !contact && reply !== "no";
      const talk = gesture ? (.5+.5*Math.sin(3*t)) * (motion === "argue" ? 1 : .65) : 0;
      const sx = chest + (front ? -6 : 7);
      const restX = (front ? 6 : 22) + 28*talk;
      const restY = y + 92 - 56*talk;
      const targetX = 2*(motion === "cheek" ? 42 : motion === "sway" ? 37 : 31) - (handOnCheek ? 13 : front ? 2 : 0) - .55*bow;
      const targetY = handOnCheek ? 56 : front ? (a ? 84 : 133) : (a ? 138 : 94);
      const amount = motion === "cheek" && (!a || !front) ? 0 : reach;
      const wx = restX + amount*(targetX-restX);
      const wy = restY + amount*(targetY-restY);
      const ex = (wx+sx)*.5 - 15 + 16*amount;
      const ey = (wy+y)*.5 + 7 + 27*amount + talk*14;
      stroke(sx,y,ex,ey,15,c);
      stroke(ex,ey,wx,wy,11,c);
      oval(wx,wy,6,9,c,amount*.8);
      for (let i=0;i<4;i++) stroke(wx-4+2.4*i,wy,wx-3+2.4*i+7*amount,wy+11-19*amount,2.1,c);
    }
    if (arms) {
      arm(true);
      ctx.restore();
      return;
    }
    arm(false);
    for (const side of [1,-1]) {
      // Stagger the feet on the approach, then keep them planted during the sway.
      const phase = ease((t - (side === 1 ? .2 : .77)) / 1.03);
      const stride = contact ? (motion === "cheek" ? 46 : motion === "sway" ? 51 : 57)*(phase-approach) : 0;
      const foot = side*(14 - 5*approach) + stride - (motion === "step" ? 0 : shift*sign);
      const ankle = 317 - (contact ? 12*Math.sin(Math.PI*phase) : 0);
      const knee = 6 + foot*.53 + Math.abs(beat)*3;
      const leg = !swim ? (side>0 ? "#232b48" : "#394366") : side>0 ? shade : skin;
      stroke(side*5,top,knee,245,24,leg);
      stroke(knee,245,foot,ankle,15,leg);
      stroke(foot,ankle+4,foot+14,ankle+6,8,swim ? leg : "#e6ddcf");
      if (!a && swim) stroke(side*6,top,knee*.5,212,28,side>0?"#203351":"#31517a");
    }
    if (a) {
      oval(faceX-11,faceY+4,19,28,hair);
      oval(faceX-20,faceY+35,12,38,hair,.14);
    }
    stroke(faceX-3,faceY+13,chest,y+3,16,skin);
    stroke(chest,y+4,0,top-4,a?33:42,swim?skin:cloth);
    oval(0,top-4,a?22:21,20,swim?(a?skin:"#31517a"):"#394366");
    if (!a && swim) {
      shape("M-23 152 L22 152 L26 210 L-21 210 Z","#31517a");
      stroke(-21,153,20,153,5,"#1d2a4c");
      stroke(-17,158,-16,205,3,"#f3ad68");
    }
    if (a && swim) {
      stroke(chest-9,y-6,chest+7,y+17,3,cloth);
      stroke(chest-14,y+20,chest+17,y+18,14,cloth);
      shape("M-22 162 Q-1 167 22 162 L15 184 Q0 191 -14 184Z",cloth);
      stroke(-18,169,-26,179,2,cloth);
      stroke(-18,169,-14,182,2,cloth);
    } else if (!swim) {
      stroke(chest,y+10,0,top-19,a?40:49,cloth);
    }
    ctx.save();
    ctx.translate(faceX,faceY);
    ctx.rotate((motion === "peck" ? (a ? -.22 : .16) : -.19) * lean);
    oval(0,0,17,23,skin);
    const turned = motion === "peck" && !a && lean > .4;
    if (!turned) shape("M13 -6 L20 4 L14 6Z",skin);
    oval(-2,-13,19,13,hair);
    oval(-11,-5,8,16,hair);
    oval(-7,4,4,6,skin);
    if (a) oval(-8,10,1.9,2.6,"#ffdc83");
    if (turned) {
      stroke(-5,-5,-1,-6,1.7,hair);
      stroke(-5,0,-1,0,1.3,hair);
      oval(10,5,4,3,"#c97760");
    }
    stroke(7,-6,13, motion === "argue" && reply === "waiting" ? -3 : -5,1.7,hair);
    if (lean>.55 || (t+(a?0:.7))%3.45<.12) stroke(8,-1,13,-1,1.3,hair);
    else oval(11,-1,1.8,2.1,hair);
    stroke(turned?1:12,10,turned?7:16,9,2.2,a?"#913448":"#602a37");
    ctx.restore();
    ctx.restore();
  }
  actor(false,false);
  actor(true,false);
  actor(false,true);
  actor(true,true);
  ctx.restore();
}
