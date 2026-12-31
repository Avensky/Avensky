import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from "three";
import type { V3 } from "../document/layoutDocument.ts";

/** Visual fallback for the registered 40 m motor yacht, bow +Z. The stock hull
 * collider supplies the level side deck used by the restaurant boarding lip. */
export function motorYachtGeometry() {
  const positions:number[]=[], colors:number[]=[];
  const ivory="#f2f1e8", white="#faf9f0", teak="#bb9062", glass="#263e4a", metal="#a6b8bc";
  const paint=new Color();
  function triangle(a:V3,b:V3,c:V3,color:string) {
    positions.push(...a,...b,...c);
    const {r,g,b:blue}=paint.set(color);
    colors.push(r,g,blue,r,g,blue,r,g,blue);
  }
  function quad(a:V3,b:V3,c:V3,d:V3,color:string) {
    triangle(a,b,c,color); triangle(a,c,d,color);
  }

  const deck=.1842; // 2.860 m above keel at midships
  const stations=[
    [-.485,.323,.061,deck],[-.414,.403,.024,deck],[-.25,.455,0,deck],
    [.105,.455,0,deck],[.24,.418,.014,.189],[.345,.326,.05,.197],
    [.427,.201,.09,.208],[.483,.061,.151,.221],[.5,.006,.181,.23],
  ];
  const rings=stations.map(([z,w,keel,top])=>{
    const water=keel+(top-keel)*.64, stripe=water+.012;
    return [[-.08*w,keel,z],[.08*w,keel,z],[w*.91,water,z],[w*.96,stripe,z],
      [w,top,z],[-w,top,z],[-w*.96,stripe,z],[-w*.91,water,z]] as V3[];
  });
  const hullColors=["#405663","#435963","#283b46",ivory,teak,ivory,"#283b46","#435963"];
  for (let i=1;i<rings.length;i++) for (let j=0;j<hullColors.length;j++) {
    const k=(j+1)%hullColors.length;
    quad(rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j],hullColors[j]);
  }
  for (const [i,ring] of [rings[0],rings[rings.length-1]].entries()) {
    const center:V3=[0,(ring[0][1]+ring[4][1])/2,ring[0][2]];
    for (let j=0;j<ring.length;j++) {
      const k=(j+1)%ring.length;
      triangle(center,ring[i ? j:k],ring[i ? k:j],ivory);
    }
  }

  // Chamfered plan-view rings let the windshield rake aft and keep both stern
  // and midship side decks open. All rails and windows share the hull's draw.
  function outline(y:number,w:number,aft:number,fore:number):V3[] {
    const corner=Math.min(.03,(fore-aft)*.14);
    return [[-w*.83,y,aft],[-w,y,aft+corner],[-w,y,fore-corner*1.5],[-w*.72,y,fore],
      [w*.72,y,fore],[w,y,fore-corner*1.5],[w,y,aft+corner],[w*.83,y,aft]];
  }
  function tier(bottom:V3[],top:V3[],sides:string,roof:string) {
    for(let i=0;i<8;i++) {
      const j=(i+1)%8;
      quad(bottom[i],bottom[j],top[j],top[i],sides);
    }
    for(let i=1;i<7;i++) triangle(top[0],top[i],top[i+1],roof);
  }
  tier(outline(.105,.29,-.5,-.46),outline(.14,.30,-.5,-.46),ivory,teak);
  tier(outline(deck,.315,-.32,.21),outline(.258,.302,-.31,.202),ivory,ivory);
  tier(outline(.258,.301,-.31,.202),outline(.345,.276,-.278,.134),glass,white);
  tier(outline(.345,.336,-.35,.161),outline(.366,.328,-.343,.153),white,teak);
  tier(outline(.366,.245,-.187,.118),outline(.426,.229,-.17,.100),ivory,ivory);
  tier(outline(.426,.227,-.17,.100),outline(.48,.201,-.154,.058),glass,white);
  tier(outline(.48,.251,-.209,.079),outline(.497,.233,-.205,.070),white,white);

  const meters=new Vector3(8.14,15.526,40);
  function tube(from:V3,to:V3,radius:number,color:string) {
    const axis=new Vector3().fromArray(to).sub(new Vector3().fromArray(from)).multiply(meters).normalize();
    const u=new Vector3().crossVectors(axis,Math.abs(axis.y)>.9 ? new Vector3(0,0,1) : new Vector3(0,1,0)).normalize();
    const v=new Vector3().crossVectors(axis,u);
    const ring=(p:V3)=>Array.from({length:6},(_,i)=>{
      const a=i*Math.PI/3;
      return u.clone().multiplyScalar(radius*Math.cos(a)).addScaledVector(v,radius*Math.sin(a))
        .divide(meters).add(new Vector3().fromArray(p)).toArray() as V3;
    });
    const a=ring(from),b=ring(to);
    for(let i=0;i<6;i++) { const j=(i+1)%6; quad(a[i],a[j],b[j],b[i],color); }
  }
  for(const side of [-1,1]) {
    // A break on each side leaves the midships guest boarding route open.
    for(const run of [[0,1,2],[4,5,6,7,8]]) {
      const rail=run.map(i=>{
        const [z,w,,top]=stations[i];
        return [side*w*.96,top+.047,z] as V3;
      });
      for(const [i,p] of rail.entries()) {
        tube([p[0],p[1]-.047,p[2]],p,.041,metal);
        if(i>0) tube(rail[i-1],p,.045,metal);
      }
    }
    tube([side*.18,.49,-.096],[side*.108,.566,-.142],.12,ivory);
    // Uprights separate each long band of side windows.
    for(const z of [-.215,-.094,.026]) tube([side*.301,.258,z],[side*.276,.345,z-.014],.075,ivory);
  }
  tier(outline(.558,.153,-.168,-.099),outline(.576,.146,-.165,-.100),white,white);
  tube([0,.572,-.14],[0,.699,-.145],.077,metal);
  tube([-.124,.634,-.143],[.124,.634,-.143],.065,ivory);
  const mesh=new BufferGeometry();
  mesh.setAttribute("position",new Float32BufferAttribute(positions,3));
  mesh.setAttribute("color",new Float32BufferAttribute(colors,3));
  mesh.computeVertexNormals();
  return mesh;
}
