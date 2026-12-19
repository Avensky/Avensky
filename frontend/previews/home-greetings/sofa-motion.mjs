// Local distances are measured from the seated pelvis. The two actors
// face the same way. Vesper sits to screen right in the front view.
export const sofaTakes = {
  photo: { title: "Look at this", duration: 8.4,
    cues: [[1.42,"Lift"],[2.87,"Show"],[3.77,"Point"],[4.94,"Laugh"],[6.26,"Look back"],[8.25,"Rest"]] },
  reply: { title: "Scroll & reply", duration: 7.6, solo: true,
    cues: [[1.55,"Read"],[2.47,"Swipe"],[3.86,"Tap"],[4.92,"Send"],[5.6,"Smile"],[7.45,"Rest"]] },
  selfie: { title: "Sofa selfie", duration: 7.8,
    cues: [[1.4,"Frame"],[2.86,"Lean in"],[3.72,"Shutter"],[5.3,"Check photo"],[7.65,"Rest"]] },
  novel: { title: "One more page", duration: 9, solo: true,
    cues: [[1.55,"Read"],[3.22,"Corner"],[4.09,"Turn"],[5.04,"Smooth"],[6.74,"Read on"],[8.85,"Rest"]] },
  story: { title: "Read together", duration: 10.2,
    cues: [[1.71,"Share"],[2.96,"Point"],[4.72,"Corner"],[5.59,"Turn"],[6.54,"Smooth"],[7.77,"React"],[10.04,"Rest"]] },
};

export const sofaHeight = .376, sofaDepth = .141;
const { sin, cos, PI } = Math;
const mix = (a, b, u) => a.map((n, i) => n + (b[i] - n) * u);
const rise = (t, a, b) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const span = (t, a, b, c, d) => rise(t, a, b) * (1 - rise(t, c, d));
export const sofaPhase = (id, t) => sofaTakes[id].cues.find(([time]) => time >= t)?.[1] ?? "Rest";

// All tracks use absolute time so the prop, page, fingertips and facial
// responses agree even when the player jumps backwards across contact.
export function sofaAction(id, time) {
  const { duration: end, solo } = sofaTakes[id];
  const t = Math.max(0, Math.min(time, end));
  const book = id === "novel" || id === "story", selfie = id === "selfie";
  const x = solo ? 0 : .31;
  const lift = span(t,.22,1.56,end-1.72,end-.23);
  const share = solo ? 0 : book ? span(t,.58,1.84,7.81,9.04)
    : selfie ? span(t,1.2,2.49,5.96,7.12) : span(t,1.37,2.86,5.71,6.99);
  const frame = selfie ? span(t,1.11,2.57,4.09,5.23) : 0;
  const look = solo ? 0 : span(t,book ? .54 : 1.17,book ? 1.92 : 2.69,end-2.29,end-.53);
  const smile = book ? span(t,6.59,7.61,7.99,9.74) : selfie ?
    span(t,2.24,3.23,4.06,4.72) + span(t,4.84,5.35,5.64,6.88) : span(t,4.12,4.92,5.44,6.98);
  const point = id === "photo" ? span(t,2.81,3.61,3.99,4.89)
    : id === "story" ? span(t,2.04,2.78,3.16,4) : 0;
  const r = t - (id === "story" ? 1.5 : 0);
  const turn = book ? rise(r,3.32,4.86) : 0;
  const pageHand = book ? span(r,2.35,3.21,5.08,6.11) : 0;
  const tap = id === "reply" ? span(t,1.46,2.13,5.03,5.91) : 0;
  const swipe = rise(t,2.16,2.75);
  const touch = span(t,2.11,2.28,2.64,2.88) + span(t,3.56,3.77,3.88,4.08)
    + span(t,4.12,4.27,4.33,4.47) + span(t,4.62,4.86,4.94,5.19);
  const center = book ? [x - .088 * share, .653 + .113 * lift, .312 + .121 * lift - .032*share]
    : [x - .138 + .063 * lift - .179 * share, .642 + .245 * lift + .225 * frame,
      .263 + .144 * lift + .013 * share + .016 * frame];
  const pitch = book ? 1.35 - .32 * lift : 1.21 - .64 * lift - .45 * frame;
  const yaw = book ? .104 * share : -.07 * (1-share) + .11 * share;
  return { id,t,end,x,book,solo,lift,share,frame,look,smile,point,turn,pageHand,tap,swipe,touch,center,pitch,yaw };
}

// Coordinates on the display or paper, from the reader's viewpoint.
// The normal faces back at the reader. This also drives the mesh transform.
export function onSurface(s, u, v, h) {
  const [x,y,z] = s.center, d = sin(s.pitch)*v - cos(s.pitch)*h;
  return [x - cos(s.yaw)*u + sin(s.yaw)*d, y + cos(s.pitch)*v + sin(s.pitch)*h,
    z + sin(s.yaw)*u + cos(s.yaw)*d];
}

export function sofaPose(id, time, role) {
  const s = sofaAction(id,time);
  const { t, book, solo, lift, share, frame, look, smile, point, tap, pageHand } = s;
  const glance = solo ? 0 : id === "photo" ? span(t,5.07,5.75,6.16,7.36)
    : book ? span(t,7.06,7.63,8,9.34) : 0;
  const excited = id === "photo" ? smile * sin(12*t + role) : 0;
  const turn = role ? -.135 - .305*share - .55*glance + (book ? .13*sin(3*t)*lift : 0)
    : .12 + .55*look + .34*glance - .24*frame;
  const bow = role ? .103 + .066*lift - .049*pageHand + .04*frame : .062 + .185*look + .126*point - .149*frame;
  const pitch = (role ? .39 + .17*lift : .055 + .401*look) + (book ? .165 : 0) - .51*frame - .38*glance;
  const blink = a => span(t,a-.078,a,a+.03,a+.164);
  return { id, t, role, end:s.end, sofa:s, dining:true, sit:1, start:-.412, gap:0, offset:0,
    feet:[[0,0,0],[0,0,0]], seatX:role ? s.x : -s.x,
    bow:bow + .009*sin(t*2.65)*lift + .021*excited, turn, pitch,
    nod:.036*excited + .089*span(t,4.6+role*.24,4.88+role*.24,4.95+role*.24,5.27+role*.24),
    active:role ? lift : Math.max(look, point),
    face:{smile:.065 + .75*smile + .077*share, brow:.49*point + .24*look + .23*tap,
      blink:Math.max(blink(.77+role*.22),blink(4.5+role*.23),blink(6.97-role*.18))} };
}

export function pageCorner(u) {
  const a = PI*u;
  return [.139*cos(a), .035 + .024*sin(a), .014 + .139*sin(a)];
}

export function sofaHand(p, right) {
  const { sofa:s, role, seatX } = p, side = right ? 1 : -1;
  const lap = [.239,role ? .594 : .649,.144,-.06,.22,1.49,.055,0];
  const local = ([x,y,z]) => [z,y,(seatX-x)*side];
  const on = (...args) => local(onSurface(s,...args));
  const arc = (a,b,u,h,out=0) => {
    const v = mix(a,b,u), f = 4*u*(1-u);
    v[1] += h*f;
    v[2] += out*f;
    return v;
  };
  if (!role) {
    if (right) return lap;
    const aim = on(s.book ? .098 : .032, s.book ? .025 : .02, .021);
    const key = [aim[0]-.091,aim[1]+(s.book?.031:-.043),aim[2]-(s.book?.069:.044),s.book?-.29:.29,-.57,1.31,.84,0];
    return arc(lap,key,s.point,.112,.047);
  }
  if (s.book) {
    const edge = on(side*.151,-.03,-.041);
    const hold = [...edge,.2,.36,-1.12,.214,0];
    if (!right) return hold;
    const corner = on(...pageCorner(s.turn));
    const flip = [corner[0]-.022,corner[1]+.043,corner[2]+.079,-.21,.65+.64*s.turn,1.25,.18,0];
    const key = arc(hold,flip,s.pageHand,.088,.05);
    key[0] -= .018 * s.pageHand * (1-Math.sin(Math.PI*s.turn));
    return key;
  }
  if (right) {
    const grip = on(.042,-.027,-.04);
    return [...grip,.22+.19*s.lift,.62+.27*s.lift-.293*s.share,-.85,.22,0];
  }
  const key = on(-.019,-.033+.063*s.swipe-.067*rise(s.t,2.91,3.57),.012+.036*(1-s.touch));
  return arc(lap,[key[0]-.056,key[1]+.018,key[2]+.114,-.17,1.09,1.05,.69,0],s.tap,.075,.05);
}
