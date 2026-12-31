import { BoxGeometry, CanvasTexture, BackSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from "three";
import { sofaDepth } from "./sofa-motion.mjs";

function print(width, height, draw) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  draw(c.getContext("2d"));
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}
function coast(ctx, y) {
  ctx.fillStyle = "#e79156";
  ctx.fillRect(0,y,280,307);
  ctx.fillStyle = "#ffdf8c";
  ctx.beginPath();
  ctx.arc(164,y+91,52,0,2*Math.PI);
  ctx.fill();
  ctx.fillStyle = "#417e87";
  ctx.fillRect(0,y+153,280,154);
  ctx.fillStyle = "#264552";
  ctx.fillRect(0,y+104,151,11);
  for (let i=0;i<5;i++) ctx.fillRect(10+i*30,y+115,7,75);
  ctx.fillStyle = "#edc989";
  for (let i=0;i<9;i++) ctx.fillRect(132+i%3*8,y+169+10*i,64-i*3,3);
}
export function createSofaProps(room) {
  const group = new Group(), book = new Group(), phone = new Group();
  room.add(group);
  group.add(book,phone);
  function block(parent, size, pos, color) {
    const m = new Mesh(new BoxGeometry(...size),new MeshStandardMaterial({color}));
    m.position.set(...pos);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
  }
  block(phone,[.079,.157,.013],[0,0,0],0x25484c);
  block(phone,[.074,.151,.002],[0,0,-.0065],0x428080);
  for (const y of [.041,.061]) block(phone,[.015,.015,.004],[.024,y,-.009],0x141721);
  const display = print(280,560,()=>{});
  const screen = new Mesh(new PlaneGeometry(.071,.145),new MeshBasicMaterial({map:display}));
  screen.position.z = .0067;
  phone.add(screen);
  block(book,[.327,.22,.009],[0,0,-.012],0x176258);
  block(book,[.319,.211,.016],[0,0,0],0xe0cda7);
  block(book,[.017,.224,.022],[0,0,-.009],0x984935);
  function page(n) {
    return print(360,480,c=>{
      // The reverse faces the reader after the paper folds over the spine.
      if (n===2) { c.translate(360,0); c.scale(-1,1); }
      c.fillStyle = "#fff2d3";
      c.fillRect(0,0,360,480);
      c.fillStyle = "#16494b";
      c.font = "bold 26px Georgia";
      c.fillText(["Pacific coast","The old pier","On the water","Heading home"][n],28,49);
      if (n===1) {
        c.save();
        c.translate(36,69);
        coast(c,0);
        c.restore();
      }
      c.fillStyle = "#916341";
      for (let y=n===1?400:85;y<437;y+=16) c.fillRect(29,y,176+((y*n+7*y)%120),4);
      c.font="16px Georgia";
      c.fillText(String(14+n),170,465);
    });
  }
  for (const side of [-1,1]) {
    const paper = new Mesh(new PlaneGeometry(.157,.208),new MeshStandardMaterial({map:page(side<0 ? 0 : 3)}));
    paper.position.set(.079*side,0,.0084);
    book.add(paper);
  }
  const leaf = new Mesh(new PlaneGeometry(.157,.208,18,3),new MeshStandardMaterial({map:page(1)}));
  leaf.position.z=.0094;
  leaf.frustumCulled=false;
  leaf.castShadow=true;
  book.add(leaf);
  const back = new Mesh(leaf.geometry,new MeshStandardMaterial({map:page(2),side:BackSide}));
  back.frustumCulled=false;
  leaf.add(back);
  function drawScreen(s) {
    const c = display.image.getContext("2d");
    c.fillStyle="#101f2d";
    c.fillRect(0,0,280,560);
    if (s.id==="selfie") {
      c.fillStyle=s.t>=3.72?"#8fe6bd":"#f3b982";
      c.font="bold 29px sans-serif";
      c.fillText(s.t>=3.72?"Captured":"Self timer",54,250);
      c.fillStyle="white";
      c.font="bold 78px sans-serif";
      c.fillText(s.t>=3.72?"✓":String(Math.max(1,Math.ceil(3.72-s.t))),108,352);
      if (Math.abs(s.t-3.74)<.07) c.fillRect(0,0,280,560);
    } else {
      c.fillStyle="white";
      c.font="bold 25px sans-serif";
      c.fillText("The pier",16,46);
      const y=s.id==="reply"?72-s.swipe*127:100;
      coast(c,y);
      c.fillStyle="#fdf6db";
      c.font="23px sans-serif";
      c.fillText("Sunset tonight?",15,y+347);
      if(s.id==="reply" && s.t>3.77) {
        c.fillStyle=s.t>=4.86?"#286865":"#465461";
        c.fillRect(103,420,159,48);
        c.fillStyle="white";
        c.fillText(s.t>4.28?"See you there":"See you",110,451);
      }
    }
    display.needsUpdate=true;
  }
  return state => {
    group.visible=!!state;
    if (!state) return;
    const { center:[x,y,z],pitch,yaw,turn }=state;
    group.position.set(x,y,z+sofaDepth);
    group.rotation.set(-pitch,Math.PI+yaw,0,"YXZ");
    book.visible=state.book;
    phone.visible=!state.book;
    if (!state.book) return drawScreen(state);
    const g=leaf.geometry, {position,uv}=g.attributes;
    for(let i=0;i<position.count;i++) {
      const u=uv.getX(i), a=Math.PI*turn-.38*Math.sin(Math.PI*turn)*(1-u);
      position.setXYZ(i,.157*u*Math.cos(a),(uv.getY(i)-.5)*.208,.157*u*Math.sin(a));
    }
    position.needsUpdate=true;
    g.computeVertexNormals();
  };
}
