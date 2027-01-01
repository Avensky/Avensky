import survey from "./coronadoIsland.json" with {type:"json"};

export type IslandDirection = "toBridge" | "fromBridge";
type Point = [number, number];

export const islandStreets = survey.streets;
const edges = new Map(islandStreets.map(street => [street.tlid, street]));

type Junction = {
  id:string;
  name:string;
  streets:string[];
  // Edge arriving at this junction in each direction. Zero is the departure.
  toBridge?:number;
  fromBridge?:number;
  signal?:true;
  note?:string;
};

// Controls are included only where separately documented. Census edge splits
// at unnamed alleys and at the other side of a median are not extra stops.
const orange = (id:string, side:string, toBridge:number|undefined, fromBridge:number,
  details:Pick<Junction,"note"|"signal"> = {}, other:string[] = []):Junction =>
  ({id:"orange-"+id,name:"Orange & "+side,streets:["Orange Avenue",side,...other],toBridge,fromBridge,...details});
const fourth = (id:string, side:string, toBridge:number, fromBridge?:number):Junction =>
  ({id:"fourth-"+id,name:"4th & "+side,streets:["4th Street",side],toBridge,fromBridge});

const junctions:Junction[] = [
  orange("del-sol","Avenida del Sol",0,195344284,{signal:true,
    note:"Silver Strand meets Orange Avenue beside the Hotel del Coronado grounds."}),
  orange("pomona","Pomona Avenue",636006926,195344283,{signal:true}),
  orange("glorietta","Glorietta Boulevard",636006923,612889066),
  orange("adella","Adella Avenue",636006917,195344220,{signal:true,
    note:"R.H. Dana Place serves the ocean side of the hotel frontage."},["R.H. Dana Place"]),
  orange("b","B Avenue",636006566,195344216,{},["Churchill Place","Loma Avenue"]),
  orange("c","C Avenue",636006845,195682674),
  orange("10th","10th Street",636006841,195344195,{signal:true,
    note:"Orange bends beside Rotary Park. Isabella Avenue and Park Place join on the west side."},["Isabella Avenue","Park Place"]),
  orange("9th","9th Street",636006819,195344225),
  orange("8th","8th Street",636006786,195344223,{signal:true}),
  orange("7th","7th Street",636006766,195344063),
  orange("6th","6th Street",636006748,195344060,{signal:true}),
  orange("5th","5th Street",636006739,195414592),
  orange("4th","4th Street",636006701,195344068,{signal:true}),
  orange("3rd","3rd Street",undefined,636006674,{signal:true,
    note:"Turn left from westbound 3rd onto southbound Orange toward the hotel and Silver Strand."}),
  fourth("c","C Avenue",612864297),
  fourth("b","B Avenue",612889281),
  fourth("a","A Avenue",612864307),
  fourth("adella","Adella Lane",195344545),
  {...fourth("pomona-south","Pomona Avenue",195698881),
    name:"4th & Pomona · south leg", note:"Pomona meets 4th in two offset legs."},
  {...fourth("pomona-north","Pomona Avenue",195701050,195344561),
    name:"4th & Pomona · north leg"},
  fourth("escondido","Escondido Lane",195344561,195701084),
  fourth("glorietta","Glorietta Boulevard",195749450,195709842),
  {id:"bridge-plaza",name:"Glorietta Plaza",streets:["State Route 75","Glorietta Plaza"],toBridge:195753092,fromBridge:195709843},
  {id:"bridge-landing",name:"Coronado Bridge landing",streets:["State Route 75"],toBridge:195709847,fromBridge:0,
    note:"The island approach meets the curved bay crossing here."},
  {id:"pomona-glorietta",name:"Pomona & Glorietta Place",streets:["Pomona Avenue","Glorietta Place"],fromBridge:195344549},
  {id:"pomona-a",name:"Pomona & A Avenue",streets:["Pomona Avenue","A Avenue"],fromBridge:195344547},
  {id:"third-pomona",name:"3rd & Pomona Avenue",streets:["3rd Street","Pomona Avenue"],fromBridge:195747100,
    note:"Follow the one-way connection onto westbound 3rd."},
  {id:"third-b",name:"3rd & B Avenue",streets:["3rd Street","B Avenue"],fromBridge:195747099},
  {id:"third-c",name:"3rd & C Avenue",streets:["3rd Street","C Avenue"],fromBridge:612862567},
];
export type IslandStop = Pick<Junction,"id"|"name"|"streets"|"signal"|"note"> & {point:Point;distanceM:number};

export function buildCoronadoIslandRoute(direction:IslandDirection) {
  const points:Point[] = [], stops:IslandStop[] = [];
  const stopAt = new Map(junctions.filter(j => j[direction] !== undefined).map(j => [j[direction]!,j]));
  let lengthM = 0;
  function visit(edge:number) {
    const stop = stopAt.get(edge);
    if (!stop) return;
    let note = stop.note;
    if (stop.id === "orange-4th") note = direction === "toBridge"
      ? "Turn right onto eastbound 4th Street for the bridge." : "Continue south on Orange past eastbound 4th Street.";
    if (stop.id === "fourth-pomona-north") note = direction === "fromBridge"
      ? "Turn right onto Pomona Avenue toward westbound 3rd Street." : "Continue east on 4th toward Glorietta Boulevard.";
    const {id,name,streets,signal} = stop;
    stops.push({id,name,streets,signal,note,point:points.at(-1)!,distanceM:lengthM});
  }
  for (const ref of survey[direction]) {
    const street = edges.get(Math.abs(ref))!;
    const line = ref > 0 ? street.points : street.points.slice().reverse();
    const [x,z] = line[0], tail = points.at(-1);
    if (!tail) {
      points.push([x,z]);
      visit(0);
    } else if (tail[0] !== x || tail[1] !== z) throw Error("Review disconnected island street "+street.tlid);
    for (let i=1; i<line.length; i++) {
      const [a,b] = line[i];
      lengthM += Math.hypot(a-line[i-1][0], b-line[i-1][1]);
      points.push([a,b]);
    }
    visit(street.tlid);
  }
  return {direction,points,stops,lengthM};
}
