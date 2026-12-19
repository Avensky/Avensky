import {industrialModel,industryGroup} from "../industry/catalog.ts";

// Original node numbers are stable in saved layouts, even where artists gave
// two different props the same name. Group by use independently of the source.
const city:Record<string,number[]>={
  "Source collections":[1,2,3,4,5,32,42,94],
  "Transit and curbside":[6,7,12,13,21,31,37,43,47,48,60,86,97,98,139,152,161,162,176,187,214,219],
  "Parks and recreation":[9,10,22,23,24,38,55,56,59,63,90,125,156,164,166,178,179,180,181,203,204,205,208,224,225],
  "Signs and advertising":[28,29,61,65,118,119,138,140,165,206],
  "Shops and services":[39,40,41,87,88,116,117,120,121,122,123,124,127,128,136,210,212,215],
  "Homes and gardens":[30,57,96,126,171,220,234,243],
  "Access and construction":[11,14,15,16,17,25,26,27,35,36,46,49,50,51,52,53,54,91,92,111,112,130,153,154,170,237,240,241,242],
  "Power and utilities":[8,33,44,45,62,66,67,109,110,114,115,129,131,151,157,158,174,175,182,183,184,185,188,190,193,197,200,201,213,244,245],
  "Lighting and communications":[18,19,20,64,148,149,163,167,172,177,186,189,209],
  "Roadworks and barriers":[58,137,141,150,155,159,160,191,192,196,226,227,228,230,231],
  "Freight and cranes":[68,69,70,71,72,73,74,75,89,93,95,99,100,101,108,133,144,145,146,168,169,198,199,202,221,222,229],
  "Waste and recycling":[34,76,77,78,79,80,81,82,83,84,85,113,173,195,246],
  "Workshop equipment":[102,103,104,105,106,107,147,194,207,211,217,218,223,232,233,238],
  "Scene details":[132,134,135,142,143,216,235,236,239],
};
const useById=new Map(Object.entries(city).flatMap(([use,ids])=>ids.map(n=>["stage-prop-"+n,use] as const)));
export const propUses=Array.from(new Set([...Object.keys(city),"Communications","Site access","Storage and tanks",
  "Factory buildings","Processing and extraction","Transport structures"])).sort();
const aliases:Record<number,string>={
  11:"container house office shipping construction",14:"cherry picker aerial platform lift",24:"exercise monkey bars",
  29:"billboard ad poster",38:"skateboard ramps rails",43:"railroad railway train trolley crossing arm barrier",
  63:"gazebo park pavilion",65:"street signs",109:"transformer",116:"donation shoes",117:"donation clothing",
  118:"advertising ads",119:"billboard advertising ads",121:"gumball candy",126:"clothes line",140:"freeway highway sign",
  152:"fire hydrant tow zone",156:"picnic table",164:"picnic table",177:"stadium lights",202:"dolly pallet truck",
  207:"tool wall",219:"bicycle bike parking",
};
const groups: [string,string,string[]][]=[
  ["fountain","Water fountain",["55","10","208"]],
  ["bus-shelter","Bus stop",["139","187"]],
  ["ladder","Access ladder",["works-access-ladder","91","92","237"]],
  ["shipping-container","Shipping container",["works-043","works-044","108","works-042"]],
  ["container-crane","Container crane",["works-045","city-container-crane"]],
  ["harbour-crane","Harbor crane",["works-076","city-harbour-crane"]],
  ["oil-pump","Oil pump",["works-087","city-oilpump"]],
  ["street-power","Utility cabinet",["213","129","works-094","works-095"]],
  ["donation-bin","Donation bin",["117","116"]],
  ["park-bench","Park bench",["166","224","225"]],
  ["parking-meter","Parking meter",["86","97","98"]],
  ["waste-bin","Waste bin",["81","78","79","80","82","83","84","85","246"]],
  ["mailbox","Mailbox",["220","234"]],
  ["bus-ad","Advertising display",["118","119","29"]],
  ["subway-entrance","Subway entrance",["162","161"]],
  ["grill","Outdoor grill",["90","9","125"]],
  ["phone-booth","Public phone",["128","123","127"]],
  ["rail-track","Railway track",["city-railway01","city-railway02"]],
];
const families=new Map(groups.flatMap(([family,role,ids])=>ids.map((id,index)=>
  [/^\d+$/.test(id)?"stage-prop-"+id:id,{family,role,index}] as const)));
export function propUse(id:string){
  const group=useById.get(id);
  const model=industrialModel(id);
  const use=group??(id==="works-access-ladder"?"Site access":model?industryGroup(model.label):undefined);
  const n=Number(id.replace("stage-prop-",""));
  const family=families.get(id);
  const manual=use==="Source collections"||use==="Scene details"||[148,149,163,178,179].includes(n);
  const status=manual?"Manual only":family?.index?"Variant":"Preferred";
  const note=[148,149,163].includes(n)?"Legacy lighting. Use the working street fixtures on generated roads."
    :[5,178,179].includes(n)?"Legacy planting. Prefer the Planting collection and Helios palms."
    :use==="Source collections"?"Keep the original grouping for saved scenes. Place individual parts for new builds."
    :manual?"Place deliberately. Excluded from automatic selection."
    :family?.index?"Keep for alternate dimensions or style.":family?"Default for new layouts.":undefined;
  return {use,status,note,family,aliases:aliases[n]??""};
}
