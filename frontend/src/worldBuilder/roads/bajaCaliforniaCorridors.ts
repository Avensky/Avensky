import reference from "./bajaCaliforniaCenterlines.json" with { type: "json" };

/** Longitude first (WGS 84), using the same axis order as the Caltrans atlas. */
export type BajaPoint = [longitude: number, latitude: number];
export type BajaStructure = "surface" | "viaduct" | "bridge" | "tunnel";
export type BajaSection = {
  id: string;
  name: string;
  points: BajaPoint[];
  structure: BajaStructure;
  lanes: number;
  profile: string;
  laneBasis: "authoring preset" | "as-built";
  alignment: "federal-centerline" | "illustrative";
  source: keyof typeof bajaSources;
  from: string;
  to: string;
};
export type BajaCorridor = { id: string; name: string; description: string; sections: BajaSection[]; visualReference?: keyof typeof bajaSources };
export type BajaDistrict = { id: string; name: string; point: BajaPoint; character: string };

export const bajaSources = {
  federal: { name: "IMT federal road centerlines · SICT", url: reference.source.item },
  metropolitan: { name: "IMPLAN · Programa Metropolitano de Tijuana, table 59", url: "https://www.bajacalifornia.gob.mx/Documentos/coplade/consulta-publica/Programa%20Metropolitano%20de%20Tijuana%2C%20B.C.%20versi%C3%B3n%20Consulta%20P%C3%BAblica.pdf#page=120" },
  viaduct: { name: "Presidencia de México · completed viaduct, March 2026", url: "https://www.gob.mx/presidencia/prensa/presidenta-inaugura-segundo-tramo-del-viaducto-elevado-de-tijuana-bc-reduce-el-recorrido-del-aeropuerto-a-playas-de-34-a-12-minutos" },
  structures: { name: "ACCIONA · as-built El Soler tunnel and Matadero viaduct", url: "https://www.acciona.com/es/actualidad/noticias/acciona-finaliza-construccion-tunel-viaducto-tijuana-mexico" },
  visual: { name: "Wilcer | Crank Hustle · Tijuana viaduct drive", url: "https://www.youtube.com/shorts/iUNnhhtoWzo" },
  districts: { name: "IMPLAN Tijuana · territorial indicators", url: "https://implan.tijuana.gob.mx/indicadores/territorio.aspx" },
};

// City and neighborhood label anchors. Infrastructure below uses independent road junctions.
export const bajaDistricts: BajaDistrict[] = [
  { id: "playas-tijuana", name: "Playas de Tijuana", point: [-117.1225, 32.5253], character: "Pacific beachfront and malecón west of Cañón del Matadero." },
  { id: "el-soler", name: "El Soler", point: [-117.0764, 32.5309], character: "Hillside neighborhood above the vehicular tunnel." },
  { id: "zona-centro", name: "Zona Centro", point: [-117.0391, 32.5335], character: "Avenida Revolución and the historic commercial center near El Chaparral." },
  { id: "zona-rio", name: "Zona Río", point: [-117.0202, 32.5277], character: "Civic and cultural district on Paseo de los Héroes beside the Río Tijuana channel." },
  { id: "mesa-otay", name: "Mesa de Otay", point: [-116.9524, 32.5300], character: "Airport mesa, factories and freight yards along Boulevard Industrial." },
  { id: "rosarito", name: "Playas de Rosarito", point: [-117.0566, 32.3411], character: "Coastal city on the free and toll roads south of Tijuana." },
  { id: "tecate", name: "Tecate", point: [-116.6280, 32.5664], character: "Inland city where the mountain route toward Ensenada leaves the eastbound corridor." },
  { id: "valle-guadalupe", name: "Valle de Guadalupe", point: [-116.6046, 32.0932], character: "Inland vineyard valley on the MEX-3 approach to the coast." },
  { id: "ensenada", name: "Ensenada", point: [-116.6245, 31.8586], character: "Port and waterfront south of El Sauzal, where the inland and coastal drives converge." },
];

const federalLines = reference.corridors;
type FederalId = keyof typeof federalLines;
function line(id: FederalId): BajaPoint[] {
  return federalLines[id].points.map(([lon, lat]) => [lon, lat]);
}
const coast = line("mex1d"), inland = line("mex2d"), wineRoad = line("mex3");
const city = line("mex1-rosarito"), freeCoast = line("mex1-libre"), port = line("mex1-ensenada");
function federal(id: string, name: string, points: BajaPoint[], from: string, to: string, lanes: number): BajaSection {
  return { id, name, points, from, to, structure: "surface", lanes, profile: `section-freeway-${lanes}`,
    alignment: "federal-centerline", laneBasis: "authoring preset", source: "federal" };
}

// The local alignments are illustrative WGS84 control points. Keep their provenance separate from
// the IMT road polylines. Junctions are explicit so crossings of two decks do not create a turn.
const chaparral: BajaPoint = [-117.0296, 32.5396];
const airport: BajaPoint = [-116.9978, 32.5420];
const otay: BajaPoint = [-116.9390, 32.5456];
const mataderoWest = coast[3], mataderoEast: BajaPoint = [-117.0756, 32.5334];
const solerWest: BajaPoint = [-117.0748, 32.5337], solerEast: BajaPoint = [-117.0665, 32.5387];
// The elevated reference follows the surface road over the Avenida Internacional reach.
const avenidaLongitude = -117.0632;
const avenida: BajaPoint = [avenidaLongitude, coast[0][1] + (coast[1][1] - coast[0][1]) * (avenidaLongitude - coast[0][0]) / (coast[1][0] - coast[0][0])];
const centroStreet: BajaPoint = [-117.0345, 32.5401];
const zapata: BajaPoint = [-117.0044, 32.5412];
const downtown: BajaPoint = city[0];
const sauzalLongitude = wineRoad.at(-1)![0];
// This intermediate point is on the surveyed straight between vertices 2 and 3. The MEX-3
// reference ends about 100 m away. Model the local connector explicitly, retaining both ends.
const [portA, portB] = [port[2], port[3]];
const ensenadaJunction: BajaPoint = [sauzalLongitude, portA[1] + (portB[1] - portA[1]) * (sauzalLongitude - portA[0]) / (portB[0] - portA[0])];

function local(id: string, name: string, points: BajaPoint[], from: string, to: string,
  structure: BajaStructure = "surface", family: "street" | "freeway" | "viaduct" = "freeway",
  source: BajaSection["source"] = "metropolitan", lanes = 4): BajaSection {
  return { id, name, points, from, to, structure, lanes, profile: `section-${family}-${lanes}`,
    alignment: "illustrative", laneBasis: source === "structures" ? "as-built" : "authoring preset", source };
}

export const bajaPortApproaches = {
  sanYsidro: [-117.03245, 32.54449] as BajaPoint,
  otayMesa: [-116.93901, 32.55019] as BajaPoint,
};

export const bajaCorridors: BajaCorridor[] = [
  { id: "tijuana-viaduct", visualReference: "visual", name: "Viaducto Elevado de Tijuana", description: "Four-lane study from the Playas approach over Cañón del Matadero, through El Soler and above Avenida Internacional to El Chaparral and the airport road. Horizontal geometry and deck heights are illustrative.", sections: [
    local("matadero-bridge", "Viaducto Matadero", [mataderoWest, [-117.0821, 32.5323], [-117.0788, 32.5328], mataderoEast], "matadero", "matadero-east", "bridge", "viaduct", "structures"),
    local("soler-cut", "El Soler west approach", [mataderoEast, solerWest], "matadero-east", "soler-west", "surface", "freeway", "viaduct"),
    local("soler-tunnel", "Túnel El Soler", [solerWest, [-117.0718, 32.5355], [-117.0691, 32.5372], solerEast], "soler-west", "soler-east", "tunnel", "freeway", "structures"),
    local("internacional-approach", "Avenida Internacional approach", [solerEast, avenida], "soler-east", "internacional", "surface", "freeway", "viaduct"),
    local("internacional-deck", "Upper deck over Avenida Internacional", [avenida, coast[0], centroStreet, chaparral], "internacional", "chaparral", "viaduct", "viaduct", "viaduct"),
    local("aeropuerto-deck", "El Chaparral to Cañón Zapata", [chaparral, [-117.0247, 32.5406], [-117.0183, 32.5409], [-117.0116, 32.5407], zapata], "chaparral", "zapata", "viaduct", "viaduct", "viaduct"),
    local("aeropuerto-approach", "Airport road approach", [zapata, [-117.0015, 32.5415], airport], "zapata", "airport-road", "surface", "freeway", "viaduct"),
  ] },
  { id: "mex-1d", name: "MEX-1D · Carretera Escénica", description: "Federal toll-road centerline from Tijuana through the Playas approach and Rosarito to San Miguel at the entrance to Ensenada.", sections: [
    federal("1d-internacional", "Avenida Internacional to Matadero", coast.slice(0, 4), "internacional-westbound", "matadero", 4),
    federal("1d-playas", "Matadero to Playas", coast.slice(3, 7), "matadero", "playas-road", 4),
    federal("1d-rosarito", "Playas to Popotla via Rosarito", coast.slice(6, 33), "playas-road", "popotla", 4),
    federal("1d-ensenada", "Popotla to San Miguel", coast.slice(32), "popotla", "san-miguel", 4),
  ] },
  { id: "mex-1", name: "MEX-1 · Carretera Libre", description: "Free road through Rosarito to San Miguel, with the common coastal approach to El Sauzal and Ensenada.", sections: [
    federal("1-tijuana", "Tijuana to Rosarito", city, "centro", "rosarito-libre", 4),
    federal("1-libre", "Rosarito to San Miguel", freeCoast, "rosarito-libre", "san-miguel", 2),
    federal("1-sauzal", "San Miguel to El Sauzal", [...port.slice(0, 3), ensenadaJunction], "san-miguel", "sauzal-coast", 4),
    federal("1-port", "El Sauzal to Ensenada", [ensenadaJunction, ...port.slice(3)], "sauzal-coast", "ensenada", 4),
  ] },
  { id: "mex-2d", name: "MEX-2D · Tijuana–Tecate", description: "Eastbound toll-road corridor from Boulevard Industrial on Mesa de Otay to the Tecate area.", sections: [
    federal("2d-industrial", "Otay to Corredor 2000", inland.slice(0, 10), "otay-industrial", "2000-north", 4),
    federal("2d-tecate", "Inland hills to Tecate", inland.slice(9), "2000-north", "tecate-cuota", 4),
  ] },
  { id: "mex-3", name: "MEX-3 · Tecate–El Sauzal", description: "Inland road through Valle de Guadalupe to El Sauzal on the Ensenada coast.", sections: [
    local("tecate-transfer", "Tecate local road connection", [inland.at(-1)!, [-116.6223, 32.5487], [-116.6249, 32.5437], wineRoad[0]], "tecate-cuota", "tecate-libre", "surface", "street", "metropolitan", 2),
    federal("3-valle", "Tecate to El Sauzal via Valle de Guadalupe", wineRoad, "tecate-libre", "sauzal-inland", 2),
    local("sauzal-transfer", "El Sauzal coastal junction", [wineRoad.at(-1)!, ensenadaJunction], "sauzal-inland", "sauzal-coast", "surface", "street", "metropolitan", 2),
  ] },
  { id: "corredor-2000", name: "Corredor Tijuana–Rosarito 2000", description: "Cross-regional shortcut between the eastern industrial corridor and the Popotla coastal approach. Its schematic alignment follows the named road destinations.", sections: [
    local("2000-popotla", "Boulevard 2000 to Popotla", [inland[9], [-116.8562, 32.5310], [-116.8370, 32.5060], [-116.8480, 32.4710], [-116.8860, 32.4310], [-116.9357, 32.3986], [-116.9710, 32.3610], [-116.9800, 32.3170], [-117.0070, 32.2890], coast[32]], "2000-north", "popotla"),
  ] },
  { id: "mesa-otay-access", name: "Aeropuerto–Mesa de Otay", description: "A schematic public perimeter road curves south of the airfield before turning northeast toward Mesa de Otay and Boulevard Industrial.", sections: [
    local("airport-otay", "Airport road to Mesa de Otay", [airport, [-116.991813, 32.539816], [-116.986422, 32.538580], [-116.979225, 32.537761], [-116.970668, 32.537273], [-116.963089, 32.536183], [-116.957197, 32.535319], [-116.953698, 32.535069], [-116.951988, 32.535426], [-116.950122, 32.537080], [-116.948575, 32.539803], [-116.946390, 32.540388], [-116.944010, 32.541095], otay], "airport-road", "otay", "surface", "street"),
    local("otay-industrial", "Otay to Boulevard Industrial", [otay, [-116.9390, 32.5390], [-116.9445, 32.5351], inland[0]], "otay", "otay-industrial", "surface", "street"),
  ] },
  { id: "san-ysidro-access", name: "San Ysidro–El Chaparral", description: "Schematic public port approach connecting the I-5 survey to the Tijuana network, followed by the Centro connector.", sections: [
    local("ysidro-port", "San Ysidro port approach", [bajaPortApproaches.sanYsidro, [-117.0327, 32.5424], [-117.0317, 32.5411], chaparral], "i5-san-ysidro", "chaparral", "surface", "street"),
    local("chaparral-centro", "El Chaparral to Centro", [chaparral, [-117.0308, 32.5368], [-117.0296, 32.5337], downtown], "chaparral", "centro", "surface", "street"),
  ] },
  { id: "otay-port-access", name: "Otay Mesa–Garita de Otay", description: "Schematic public port approach between California SR 905 and the Mesa de Otay road network.", sections: [
    local("otay-port", "Garita de Otay approach", [bajaPortApproaches.otayMesa, [-116.9393, 32.5483], otay], "sr905-otay", "otay", "surface", "street"),
  ] },
  { id: "avenida-internacional", name: "Avenida Internacional · lower street", description: "The surface street follows its own grade beneath the viaduct and turns toward Centro.", sections: [
    local("internacional-below", "Avenida Internacional below the upper deck", [coast[0], centroStreet, [-117.0326, 32.5381], downtown], "internacional-westbound", "centro", "surface", "street", "viaduct"),
  ] },
  { id: "zona-rio-boulevard", name: "Zona Río · Paseo de los Héroes", description: "From the central area, follow the surface boulevard into the cultural and financial district beside the river.", sections: [
    local("paseo-heroes", "Zona Río cultural district", [downtown, [-117.0255, 32.5318], [-117.0217, 32.5300], [-117.0183, 32.5276], [-117.0123, 32.5239]], "centro", "zona-rio", "surface", "street", "districts", 6),
  ] },
];
