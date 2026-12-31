export type GarageResidence = "family" | "logan" | "imperial-beach";

type Paint = CanvasRenderingContext2D;

// One original painted view through the back window and three much smaller
// enamel fascias. Keep the shop warm. Use the bungalow's cedar and teal in IB.
const finishes = {
  family: { trim: "#4a3024", pinstripe: "#dc9951", bays: ["01   SERVICE", "AVENSKY TECH", "03   PARTS"] },
  logan: { trim: "#423139", pinstripe: "#ecad79", bays: ["I", "LOGAN HEIGHTS", "III"] },
  "imperial-beach": { trim: "#274b49", pinstripe: "#aad2bc", bays: ["01", "NINTH STREET", "03"] },
};

function artist(c: Paint) {
  function box(color: string | CanvasGradient, x: number, y: number, w: number, h: number) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function fade(top: number, bottom: number, from: string, to: string) {
    const g = c.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    return g;
  }
  function glow(x: number, y: number, radius: number) {
    const light = c.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, "#fff1c9bf");
    light.addColorStop(.22, "#ffbb6177");
    light.addColorStop(1, "#ff9a4100");
    box(light, x - radius, y - radius, radius * 2, radius * 2);
  }
  function oval(color: string, x: number, y: number, w: number, h: number, angle = 0) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
    c.fill();
  }
  function label(text: string, x: number, y: number, size: number, color = "#ffe2aa") {
    c.font = `bold ${size}px sans-serif`;
    c.fillStyle = color;
    c.textAlign = "center";
    c.fillText(text, x, y);
  }
  function plant(x: number, y: number, scale: number) {
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    for (let i = -5; i <= 5; i++) {
      const a = i * .26, h = 34 + 8 * Math.cos(i * 9);
      oval(i % 2 ? "#354533" : "#657548", Math.sin(a) * h, -31 - Math.cos(a) * h, 8, h + 4, a);
    }
    box("#87452e", -23, -32, 46, 32);
    box("#c47249", -26, -36, 52, 9);
    c.restore();
  }
  return { box, fade, glow, oval, label, plant };
}

function serviceOffice(c: Paint) {
  const { box, fade, glow, oval, label, plant } = artist(c);
  box(fade(0, 290, "#492f24", "#ce8852"), 0, 0, 1024, 352);
  for (let x = 0; x < 1024; x += 28) box("#25191340", x, 0, 2, 295);
  // A pair of pendants above the pass-through counter.
  for (const x of [166, 860]) {
    box("#261d16", x - 3, 0, 6, 63);
    glow(x, 112, 150);
    oval("#271f1b", x, 73, 53, 17);
    oval("#ffdf99", x, 80, 52, 9);
    oval("#fff6d6", x, 81, 30, 7);
  }
  box("#41291a", 320, 62, 384, 124);
  box("#c69254", 323, 65, 378, 116);
  box("#282724", 327, 69, 370, 108);
  label("AVENSKY TECH", 512, 121, 37);
  label("F A M I L Y   A U T O   S E R V I C E", 512, 156, 17, "#ebaa66");
  for (const x of [338, 686]) for (const y of [79, 166]) oval("#b98a52", x, y, 3, 3);
  // Key hooks and job envelopes for all three repair bays.
  box("#372b26", 70, 114, 195, 124);
  for (let j = 0; j < 3; j++) {
    const x = 107 + j * 61;
    label("0" + (j + 1), x, 141, 19);
    oval("#ce9f53", x, 161, 9, 9);
    box("#dbbf86", x - 2, 162, 4, 24);
    box("#dbbf86", x, 178, 8, 6);
    box(j === 1 ? "#948065" : "#d6c28e", x - 25, 197, 50, 33);
    box("#a56c44", x - 25, 210, 50, 20);
  }
  // Family snapshots hang above a small break counter.
  for (let j = 0; j < 3; j++) {
    const x = 766 + j * 85;
    box("#38281d", x, 132, 70, 67);
    box("#f2d5a6", x + 5, 137, 60, 57);
    box("#867975", x + 9, 141, 52, 46);
    for (const offset of [22, 45]) {
      oval("#523d39", x + offset, 179, 11, 8);
      oval("#dbad80", x + offset, 161 + j * 2, 7, 9);
    }
  }
  plant(290, 275, 1.03);
  plant(948, 275, .83);
  box("#201c1b", 378, 208, 95, 52);
  box("#32251a", 416, 255, 16, 20);
  for (const x of [544, 586, 626]) {
    oval("#d9b179", x + 13, 261, 9, 9);
    oval("#885333", x + 13, 261, 6, 6);
    box(x === 586 ? "#455953" : "#ead3aa", x - 11, 249, 23, 26);
  }
  box("#3f2a20", 0, 276, 1024, 76);
  box("#e4a068", 0, 275, 1024, 8);
  box("#241917", 0, 289, 1024, 7);
}

function courtyard(c: Paint, beach: boolean) {
  const { box, fade, glow, oval, plant } = artist(c);
  const trim = beach ? "#274b49" : "#523939";
  box(fade(0, 216, beach ? "#5092a2" : "#685a7f", "#f4be8d"), 0, 0, 1024, 352);
  box(fade(198, 352, "#719694", "#2a4a54"), 0, 198, 1024, 155);
  for (const [x, y] of [[92, 74], [213, 104], [888, 56], [963, 85]]) {
    box("#353235", x - 4, y, 8, 278 - y);
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      c.save();
      c.translate(x, y);
      c.scale(side, 1);
      c.rotate(i * .42 - 1.15);
      c.fillStyle = i % 2 ? "#38443e" : "#273838";
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(40, -45, 81, 14);
      for (let j = 7; j >= 0; j--) {
        c.lineTo(j * 10, (j - 4) ** 2 - 1);
        c.lineTo(j * 10 + 4, (j - 4) ** 2 - 11);
      }
      c.fill();
      c.restore();
    }
  }
  // Logan has a second floor and a pool. Ninth Street has a gable, a
  // covered porch and a row of coloured tubes facing the coast.
  const roof = beach ? 124 : 40;
  box(beach ? "#dfd7be" : "#b2a596", 212, roof, 620, 285 - roof);
  if (beach) {
    c.fillStyle = "#c48d61";
    c.beginPath();
    c.moveTo(172, roof);
    c.lineTo(518, 25);
    c.lineTo(860, roof);
    c.fill();
    for (const sign of [-1, 1]) {
      c.save();
      c.translate(518, 25);
      c.rotate(-.28 * sign);
      box(trim, sign < 0 ? 0 : -360, -9, 360, 18);
      c.restore();
    }
    oval(trim, 518, 80, 20, 20);
    ["#db7557", "#dca335", "#75aa93", "#5085a9", "#60567d"].forEach((color, i) =>
      box(color, 45 + i * 21, 189 - i * 10, 16, 94 + i * 10));
  } else {
    box(trim, 191, 24, 656, 22);
    for (const x of [270, 454, 638]) box("#534a52", x, 60, 132, 74);
    for (let x = 213; x < 830; x += 23) box(trim, x, 93, 4, 44);
    box(trim, 212, 88, 620, 6);
  }
  box(trim, 164, 124, 714, 28);
  box(fade(152, 210, "#352529c9", "#34292700"), 212, 152, 620, 58);
  for (const x of [216, 418, 624, 800]) box(beach ? "#ab714d" : trim, x, 151, 19, 129);
  for (const x of [253, 658]) {
    box(trim, x, 170, 126, 91);
    box(fade(175, 256, "#fdd588", "#995033"), x + 6, 176, 114, 79);
    box(trim, x + 59, 175, 7, 81);
    box(trim, x, 196, 126, 5);
  }
  box(trim, 478, 161, 93, 119);
  box("#957453", 487, 173, 75, 47);
  glow(601, 180, 54);
  box("#ffe9bc", 595, 168, 13, 23);
  box("#835b46", 0, 278, 1024, beach ? 74 : 17);
  if (beach) {
    box("#6b4938", 256, 251, 123, 8);
    for (const x of [265, 358]) box(trim, x, 259, 11, 19);
    for (let y = 290; y < 343; y += 15) box("#31272377", 0, y, 1024, 2);
  } else {
    for (let x = 0; x < 1000; x += 34) box("#ffca915e", x, 297 + x % 33, 27, 3);
    box("#332732", 190, 148, 654, 10);
    for (let x = 208; x < 840; x += 74) {
      glow(x, 156, 28);
      oval("#ffe6b2", x, 156, 4, 4);
    }
  }
  for (const x of [178, 416, 657, 849, 909]) plant(x, 286, .45 + x % 13 * .034);
}

export function paintGarageResidence(c: Paint, residence: GarageResidence) {
  const { box, fade, label } = artist(c);
  if (residence === "family") serviceOffice(c);
  else courtyard(c, residence === "imperial-beach");
  const { trim, pinstripe, bays } = finishes[residence];
  // Soft reflected glass and deep eaves. The framing sits in front of the glass.
  box(fade(0, 85, "#110d0acc", "#110d0a00"), 0, 0, 1024, 85);
  box(fade(0, 325, "#9db8cb26", "#100d0b55"), 0, 0, 1024, 352);
  for (const x of [64, 645]) {
    c.save();
    c.transform(1, 0, -.45, 1, x, 0);
    box("#fff3ce12", 0, 0, 58, 352);
    box("#fff3ce0c", 69, 0, 12, 352);
    c.restore();
  }
  box(trim, 0, 352, 1024, 160);
  bays.forEach((name, i) => {
    const x = 170 + 342 * i;
    box(pinstripe, x - 157, 378, 314, 2);
    box(pinstripe, x - 157, 410, 314, 2);
    label(name, x, 403, 24);
  });
  box("#201b1a", 0, 438, 1024, 74);
  box(pinstripe, 0, 480, 1024, 32);
}
