// Drawn from the installed regional layout in game metres. Run from the repo root
// with Node 24 after rebuilding the shared world. No private artwork is loaded.
import {readFileSync, writeFileSync} from "node:fs";

export function centralMap(objects) {
  const width=1870, height=1360, scale=1.45, left=790, top=885;
  const ink="#173c40", grey="#456365", land="#ece7d3", ivory="#fffcf0";
  const green="#307660", red="#c0442c", water="#9bd0d5", harbor="#357681";
  const n=x=>Number(x.toFixed(2)), xy=([x,,z])=>n(x)+","+n(z);
  const out=[], push=s=>out.push(s);
  const rect=(x,y,w,h,color,extra="")=>push('<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'" fill="'+color+'" '+extra+'/>');
  const circle=(x,y,r,color,extra="")=>push('<circle cx="'+n(x)+'" cy="'+n(y)+'" r="'+r+'" fill="'+color+'" '+extra+'/>');
  const line=(path,color,thick=1,extra="")=>push('<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="'+thick+'" '+extra+'/>');
  const label=(x,y,t,size,color=ink,bold=500,extra="")=>push('<text x="'+n(x)+'" y="'+n(y)+'" font-size="'+size+'" fill="'+color+'" font-weight="'+bold+'" '+extra+'>'+t+'</text>');
  const center='text-anchor="middle"', caps='letter-spacing="2.5"';
  push('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" role="img" aria-labelledby="title desc">');
  push('<title id="title">San Diego · central districts</title><desc id="desc">North-up plan of the game world from the harbor and airport to Hillcrest, Balboa Park and Logan Heights. The red clockwise path follows the eight street timing gates.</desc>');
  push('<defs><clipPath id="crop"><rect x="50" y="150" width="1420" height="1070" rx="12"/></clipPath>');
  push('<pattern id="ripples" width="38" height="21" patternUnits="userSpaceOnUse"><path d="M3 8q5-3 10 0t10 0 M29 16h5" fill="none" stroke="#d1ebdf" stroke-width=".85" opacity=".65"/></pattern>');
  push('<g id="tree"><circle cx="1" cy="1.2" r="4.1" fill="#63805c" opacity=".35"/><circle r="3.9" fill="#337658" stroke="#eff7d5" stroke-width=".6"/><circle cx="-1" cy="-1" r="2.35" fill="#679b62"/></g>');
  push('<g id="palm"><circle r="3.6" fill="#a5b879"/><path d="M0 0Q-5 0-4-3Q0-3 0 0Q-2-5 1-5L1-1Q4-5 5-2Q3 0 1 0Q5 0 4 3L1 1Q2 5-1 5L-1 1Q-5 5-5 2Z" fill="#226052"/><circle r=".9" fill="#f0cf77"/></g>');
  push('</defs><g font-family="Arial,Helvetica,sans-serif" stroke-linejoin="round" stroke-linecap="round">');
  rect(0,0,width,height,"#f8f5eb");
  label(51,46,"AVENSKY    /    SAN DIEGO–BAJA",18,green,700,caps);
  label(48,112,"Central San Diego",60,ink,700);
  label(1818,68,"STREET ATLAS     /     01",18,green,700,'text-anchor="end" '+caps);
  label(1818,107,"Shared world draft   ·   Local time trial",24,grey,500,'text-anchor="end"');
  push('<g clip-path="url(#crop)"><g transform="translate('+left+' '+top+') scale('+scale+')">');
  rect(-540,-530,1040,820,water);rect(-540,-530,1040,820,"url(#ripples)");

  function inFrame(o) {
    const [x,,z]=o.position, r=Math.hypot(o.size[0],o.size[2])/2;
    return x+r>-512 && x-r<470 && z+r>-510 && z-r<236;
  }
  const visible=objects.filter(inFrame);
  const byId=new Map(visible.map(o=>[o.id,o]));
  function grid(o) {
    const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    return o.terrain.points.map(([x,y,z])=>[o.position[0]+x*c*o.size[0]+z*s*o.size[2],
      o.position[1]+y*o.size[1],o.position[2]+z*c*o.size[2]-x*s*o.size[0]]);
  }
  // Same two triangles as terrainGrid.ts. Clip each face at the waterline
  // and successive elevations to show the relief without resampling it.
  const faces=[];
  for(const o of visible.filter(o=>o.terrain && /^(binational-land-|south-bay-coast-|bin-marina-embarcadero-shore)/.test(o.id))){
    const v=grid(o), w=o.terrain.columns;
    for(let i=0;i<v.length-w;i++)if((i+1)%w){
      for(const t of [[v[i],v[i+w],v[i+1]],[v[i+1],v[i+w],v[i+w+1]]])
        if(t.some(p=>p[0]<471)&&t.some(p=>p[0]>-513)&&t.some(p=>p[2]<236)&&t.some(p=>p[2]>-510))faces.push(t);
    }
  }
  for(const [level,color] of [[-.9,"#b8dcd1"],[0,land],[5,"#e5e5cc"],[10,"#e0e3c6"],[15,"#dbe2c3"],[20,"#d4dfbc"],[25,"#cddbb9"]]){
    let d="";
    for(const tri of faces){
      const p=[];
      tri.forEach((a,i)=>{
        const b=tri[(i+1)%3];
        if(a[1]>=level)p.push(a);
        if((a[1]>=level)!==(b[1]>=level))p.push(a.map((q,j)=>q+(b[j]-q)*(level-a[1])/(b[1]-a[1])));
      });
      if(p.length>=3)d+="M"+p.map(xy).join("L")+"Z";
    }
    if(d)push('<path d="'+d+'" stroke="'+color+'" stroke-width=".5" fill="'+color+'"/>');
  }
  const transform=o=>'translate('+xy(o.position)+') rotate('+n(-o.yaw)+')';
  const local=(o,fn)=>{push('<g transform="'+transform(o)+'">');fn();push('</g>')};
  function footprint(o,color,extra=""){
    const [w,,d]=o.size;
    rect(-w/2,-d/2,w,d,color,extra+' transform="'+transform(o)+'"');
  }
  for(const o of visible){
    if(o.piece==="parcel-foundation"){
      const park=/^sd-core-(balboa|garden|animal|heights-nw|heights-sw|heights-south)$/.test(o.id);
      footprint(o,park?"#aacc8a":"#e3c899",'stroke="#bda77e" stroke-width=".45"');
    }else if(o.piece==="sidewalk" && o.id.startsWith("sd-core-")){
      local(o,()=>{
        for(const p of o.parts){
          const [x,,z]=p.position,[w,,d]=p.size;
          rect((x-w/2)*o.size[0],(z-d/2)*o.size[2],w*o.size[0],d*o.size[2],"#cfbb96");
        }
      });
    }else if(o.piece==="sidewalk"||o.piece==="court-finish")footprint(o,o.piece==="court-finish"?o.color:"#cfbb96");
    else if(o.id.startsWith("field-san-"))footprint(o,"#d8d4ba");
    else if(o.piece==="pier"||o.piece==="apron")footprint(o,"#bbad92",'stroke="#937f63" stroke-width=".5"');
  }
  for(const o of visible){
    if(o.id==="regional-runway-san")local(o,()=>{
      const [w,,l]=o.size;
      rect(-w/2,-l/2,w,l,"#657778");
      line("M0 "+(-l/2+15)+"v"+(l-30),ivory,1.35,'stroke-dasharray="8 6"');
      for(const s of [-1,1]){
        line("M"+s*(w/2-2)+" "+(-l/2+2)+"v"+(l-4),ivory,1);
        for(let j=-4;j<=4;j++)if(j)rect(j*3-1,s*(l/2-14)-7,2,14,ivory);
      }
    });
    if(o.id.startsWith("bin-marina-marriott-bank"))local(o,()=>{
      for(const p of o.parts.filter(p=>p.position[1]<.12)){
        const x=n(p.position[0]*o.size[0]);
        push('<path d="M'+x+' -5l1.5 2v6h-3v-6Z" fill="#fdfcf4" stroke="#406969" stroke-width=".4"/>');
      }
    });
    if(o.id.startsWith("marina-moored-"))footprint(o,ivory,'stroke="#406969" stroke-width=".55" rx="1.2"');
  }
  const roads=visible.filter(o=>o.piece==="excavated-road"&&!o.id.startsWith("south-bay-glass-"));
  const roadEnds=o=>{
    const alongX=!!o.parts[0].rise, a=(o.yaw+(alongX?90:0))*Math.PI/180;
    const l=o.size[alongX?0:2]/2;
    return [-1,1].map(s=>[o.position[0]+s*l*Math.sin(a),0,o.position[2]+s*l*Math.cos(a)]);
  };
  for(const [color,outer] of [["#a9a892",1.5],["#fffced",0]]){
    for(const o of roads)line("M"+roadEnds(o).map(xy).join("L"),color,o.size[o.parts[0].rise?2:0]+outer,'style="stroke-linecap:butt"');
  }
  for(const o of roads)line("M"+roadEnds(o).map(xy).join("L"),"#b9b496",.58,'stroke-dasharray="3 3"');
  for(const o of visible.filter(o=>o.piece==="trolley-track")){
    const p="M"+roadEnds(o).map(xy).join("L");
    line(p,"#847466",3.1);line(p,ivory,1.7,'stroke-dasharray="4 3"');
  }
  // Preserve actual road widths and both boundaries at the underpasses.
  for(const o of visible.filter(o=>o.terrain&&o.terrain.columns===2&&/^(bi-i5-|south-bay-i5-|bin-downtown-feeder-)/.test(o.id))){
    const a=grid(o),l=a.filter((_,i)=>i%2===0),r=a.filter((_,i)=>i%2);
    const freeway=!o.id.startsWith("bin-");
    push('<path d="M'+[...l,...r.slice().reverse()].map(xy).join("L")+'Z" fill="'+(freeway?"#617779":ivory)+'" stroke="#536767" stroke-width=".5"/>');
    if(freeway)for(const f of [.25,.5,.75]){
      const p=l.map((v,i)=>v.map((q,j)=>q+(r[i][j]-q)*f));
      line("M"+p.map(xy).join("L"),f===.5?"#eed292":"#b2c3bc",f===.5?1.4:.5,f===.5?"":'stroke-dasharray="5 4"');
    }
  }
  // Show parking above elevated roads so every stall remains legible.
  for(const o of visible){
    if(o.id.startsWith("sd-lot-") || o.id.startsWith("sd-entry-"))footprint(o,"#485e68");
    if(o.id.startsWith("sd-park-"))footprint(o,o.color==="#70dfef"?"#18acc8":"#f6d378",
      'stroke="#314f5b" stroke-width=".45" rx=".55"');
  }
  const buildings=visible.filter(o=>o.model||["terminal-hall","hotel","marina-office"].includes(o.piece));
  for(const o of buildings){
    const altitude=Math.min(15,o.size[1]*.37);
    footprint({...o,position:[o.position[0]+altitude*.45,0,o.position[2]+altitude*.7]},"#324e48",'opacity=".22"');
  }
  for(const o of buildings){
    const tall=o.size[1]>=18, home=/heights|casa|palmas|jacaranda/.test(o.id);
    const roof=tall?"#456373":home?"#c87a4c":"#9d7157";
    footprint(o,roof,'stroke="#fcf9e8" stroke-width=".7" rx=".8"');
    local(o,()=>{
      const [w,,d]=o.size;
      if(Math.min(w,d)>5)rect(-w/2+1.4,-d/2+1.4,w-2.8,d-2.8,tall?"#87a6a5":home?"#e9aa72":"#d8a779");
      if(tall)rect(-w*.25,-d*.22,w*.43,d*.37,"#4e6c72");
      else line("M0 "+n(-d*.33)+"v"+n(d*.66),roof,.85);
    });
  }
  for(const o of visible){
    if(o.piece==="coastal-feather-palm"||o.piece.startsWith("stage-tree-"))
      push('<use xlink:href="#'+(o.piece==="coastal-feather-palm"?"palm":"tree")+'" transform="'+transform(o)+'"/>');
    else if(o.piece==="stage-prop-10"||o.piece==="stage-prop-59")
      circle(o.position[0],o.position[2],n(o.size[0]*.5),"#429caa",'stroke="#fff5d2" stroke-width="1.1"');
    else if(o.piece==="arcade-entry")footprint(o,"#ac6038");
    else if(o.id.startsWith("sd-core-break-"))circle(o.position[0],o.position[2],1.35,"#e58d32",'stroke="#90461d" stroke-width=".45"');
  }
  // Offset the driving guide to the right of each gate as it is crossed.
  const gates=["heights","library","east","east-south","logan-east","logan-west","grant-south","grant"]
    .map(name=>byId.get("bin-city-"+name).position);
  const [west,south,east,north]=[gates[6][0]+2.5,gates[5][2]-2.5,gates[3][0]-2.5,gates[1][2]+2.5];
  rect(west,north,east-west,south-north,"none",'stroke="#fff8e6" stroke-width="5.2" rx="8"');
  rect(west,north,east-west,south-north,"none",'stroke="'+red+'" stroke-width="3.2" rx="8"');
  const midX=(west+east)/2,midZ=(north+south)/2;
  for(const [x,z,a] of [[midX,north,0],[east,midZ,90],[midX,south,180],[west,midZ,270]])
    push('<path d="M-4 -4L4 0L-4 4Z" fill="'+red+'" stroke="'+ivory+'" stroke-width=".65" transform="translate('+n(x)+' '+n(z)+') rotate('+a+')"/>');
  gates.forEach(([x,,z],i)=>{
    const X=x+(i>=6?2.5:i>=2&&i<4?-2.5:0),Z=z+(i<2?2.5:i>=4&&i<6?-2.5:0);
    circle(X,Z,6.8,i===0?ink:red,'stroke="#fffdf3" stroke-width="1.1"');
    label(X,Z+3,i+1,8.6,ivory,700,center);
  });
  push('</g>');

  // The numbered leaders attach to real features, leaving the streets legible.
  const entries=[
    ["SAN airport","Terminal 1 and the bay runway","regional-san-t1",160,370,176],
    ["Little Italy","Piazza, shops and overlook","sd-core-italy-water",456,758,172],
    ["Downtown","Horton blocks and bayfront","bin-horton-shop-38",542,964,183],
    ["East Village","Park approach and tower row","sd-core-east-village-tower",1139,776,202],
    ["Logan Heights","Homes, apartments and circuit","logan-court-pool",1250,1115,207],
    ["Balboa Park","El Prado and garden terraces","sd-core-balboa-fountain",602,573,197],
    ["Animal Park","Gateway and canopy drive","sd-core-wildlife-arch",1180,469,194],
    ["Hillcrest","University Avenue and cafés","sd-core-hillcrest-west",676,331,164],
  ];
  const point=id=>{
    const o=byId.get(id);
    if(!o)throw Error("Missing map landmark "+id);
    return [n(left+scale*o.position[0]),n(top+scale*o.position[2])];
  };
  function badge(x,y,i){
    circle(x,y,14,i===4?red:i===5||i===6?green:ink);
    label(x,y+6,String.fromCharCode(65+i),16,ivory,700,center);
  }
  entries.forEach(([title,,target,x,y,w],i)=>{
    const [tx,ty]=point(target);
    const ax=Math.max(x+14,Math.min(tx,x+w-14));
    const ay=ty<y-21?y-20:ty>y+21?y+20:y;
    const anchor=ay===y?(tx<x?x:x+w):ax;
    const d="M"+tx+" "+ty+"L"+anchor+" "+ay;
    line(d,ivory,4);line(d,ink,1.65);
    circle(tx,ty,4,ink,'stroke="#fffbec" stroke-width="1.6"');
    rect(x+2,y-17,w,40,"#193b37",'rx="20" opacity=".17"');
    rect(x,y-20,w,40,ivory,'rx="20" stroke="#92a68e"');
    badge(x+20,y,i);
    label(x+43,y+7,title,21,ink,700);
  });
  const halo='stroke="'+ivory+'" stroke-width="4" paint-order="stroke"';
  label(1160,210,"UNIVERSITY AVE",14,ink,700,caps+" "+halo);
  label(1124,835,"IMPERIAL AVE",15,red,700,caps+" "+halo);
  label(474,879,"PIERS",14,ink,700,caps+" "+halo);
  label(934,713,"I-5",17,ivory,700,'stroke="#526667" stroke-width="5" paint-order="stroke"');
  label(542,1155,"Yacht basin",19,ink,600,halo);
  line("M647 1149L701 1101",ink,1.6);
  circle(701,1101,3,ink);
  label(222,931,"San Diego Bay",34,harbor,500,'font-style="italic" font-family="Georgia,serif"');
  label(1164,673,"BALBOA",15,green,700,caps+" "+halo);
  label(1164,695,"SOUTH PROMENADE",15,green,700,caps+" "+halo);
  line("M1150 681L1111 657",green,1.5);
  // North and distance bar use the same projection as the land and streets.
  circle(116,224,43,ivory,'stroke="#8ca498"');
  label(116,209,"N",16,ink,700,center);
  push('<path d="M116 213L104 249L116 242L128 249Z" fill="'+ink+'"/><path d="M116 213V242L128 249Z" fill="'+green+'"/>');
  rect(78,1136,248,62,ivory,'rx="7"');
  rect(97,1154,145,10,ink);rect(169.5,1155.5,71,7,ivory);
  label(96,1183,"0",15,ink,600);label(169.5,1183,"50",15,ink,600,center);label(242,1183,"100 m",15,ink,600,center);
  push('</g>');
  rect(50,150,1420,1070,"none",'stroke="#abbcad" stroke-width="1.5" rx="12"');

  label(1504,185,"District guide",31,ink,700);
  line("M1505 206H1819","#8da79b",1.6);
  entries.forEach(([title,subtitle],i)=>{
    const y=244+i*88;
    badge(1519,y-5,i);
    label(1548,y+2,title,23,ink,700);
    label(1506,y+33,subtitle,18,grey);
    line("M1505 "+(y+52)+"H1819","#ccd1bd",1);
  });
  rect(1499,938,321,282,ink,'rx="12"');
  label(1520,977,"LOGAN CIRCUIT",17,"#f7bc80",700,caps);
  label(1520,1018,"8 gates clockwise",28,ivory,700);
  line("M1521 1042H1796","#587874",1.25);
  label(1520,1079,"Start on Imperial Avenue.",20,ivory,600);
  label(1520,1111,"Drive east across gate 1",20,ivory);
  label(1520,1140,"and take four right turns.",20,ivory);
  label(1520,1183,"Cross gate 1 again to finish.",19,"#a5d8bf",600);

  const legend=[[50,"Circuit",red],[245,"City streets","#fffced"],[493,"Freeway","#617779"],[713,"Park trees",green],[944,"Tall buildings","#456373"],[1208,"Breakaway props","#e58d32"],[1452,"Player bays","#18acc8"],[1650,"Shared bays","#f6d378"]];
  for(const [x,title,c] of legend){
    rect(x,1257,35,13,c,'rx="3" stroke="#829281" stroke-width=".75"');
    label(x+47,1271,title,19,ink,600);
  }
  line("M50 1299H1820","#a9b6a1");
  label(50,1332,"North up   /   Scale in game metres   /   Land and street footprints from the regional collider map",17,grey);
  label(1820,1332,"Trees, street props and gates enlarged for clarity",17,grey,500,'text-anchor="end"');
  push('</g></svg>');
  return out.join("\n")+"\n";
}

const map=JSON.parse(readFileSync(new URL("../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url),"utf8"));
writeFileSync(new URL("../docs/world-builder/central-san-diego.svg",import.meta.url),centralMap(map.authored_layout.objects));
