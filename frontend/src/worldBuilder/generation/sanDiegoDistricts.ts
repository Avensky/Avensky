import type { DistrictTypology } from "./cityPlanningPatterns.ts";
export { districtPlanningRules } from "./cityPlanningPatterns.ts";

// Regional reference pins use approximate WGS84 road approaches. A pin locates a
// place for the builder; only authored road geometry can supply a lane or spawn.
export type SanDiegoDistrict = {
  id: string;
  name: string;
  parent: string;
  kind: "neighborhood" | "community" | "city" | "landmark" | "corridor" | "region" | "coastal approach";
  typology: DistrictTypology;
  lat: number;
  lon: number;
  approach: string;
  character: string;
  source: string;
};

const downtown = "https://www.sandiego.gov/citycouncil/cd3/communities/downtown";
const cityMap = "https://www.sandiego.gov/sites/default/files/2025-08/fy26ab_v3communityplanning.pdf";
const downtownPlan = "https://www.sandiego.gov/sites/default/files/2026-06/dcp-2026-clean-facing-page-version-may26.pdf";
const uptown = "https://www.sandiego.gov/planning/community-plans/uptown";

export const sanDiegoDistricts: readonly SanDiegoDistrict[] = [
  {
    id: "sd-little-italy", typology: "downtown-grid", name: "Little Italy", parent: "Downtown San Diego", kind: "neighborhood",
    lat: 32.7230, lon: -117.1684, approach: "India Street at Piazza della Famiglia",
    character: "Restaurant frontages and a pedestrian piazza on West Date Street.",
    source: "https://www.littleitalysd.com/explore/piazza-della-famiglia",
  },
  {
    id: "sd-columbia", typology: "downtown-grid", name: "Columbia", parent: "Downtown San Diego", kind: "neighborhood",
    lat: 32.7161, lon: -117.1693, approach: "West Broadway at Santa Fe Depot",
    character: "Rail platforms, tall buildings and a westward view toward Broadway Pier.", source: downtownPlan,
  },
  {
    id: "sd-marina", typology: "bayfront", name: "Marina", parent: "Downtown San Diego", kind: "neighborhood",
    lat: 32.7090, lon: -117.1689, approach: "West Harbor Drive near Kettner Boulevard",
    character: "Bayfront hotels, green space and access to the convention waterfront.", source: downtownPlan,
  },
  {
    id: "sd-gaslamp", typology: "downtown-grid", name: "Gaslamp Quarter", parent: "Downtown San Diego", kind: "neighborhood",
    lat: 32.7072, lon: -117.1603, approach: "L Street beside the Fifth Avenue arch",
    character: "Historic storefronts and a pedestrian plaza at the southern gateway.",
    source: "https://downtownsandiego.org/explore/neighborhoods/gaslamp-quarter/",
  },
  {
    id: "sd-horton-plaza", typology: "downtown-grid", name: "Horton Plaza", parent: "Downtown San Diego", kind: "neighborhood",
    lat: 32.7155, lon: -117.1616, approach: "Broadway beside Horton Plaza Park",
    character: "A civic plaza and fountain facing Broadway.", source: downtown,
  },
  {
    id: "sd-civic-core", typology: "downtown-grid", name: "Civic Core", parent: "Downtown San Diego", kind: "neighborhood",
    lat: 32.7177, lon: -117.1631, approach: "Third Avenue near the Civic Theatre",
    character: "Office towers and the performing arts plaza in the central grid.", source: downtownPlan,
  },
  {
    id: "sd-cortez-hill", typology: "downtown-grid", name: "Cortez Hill", parent: "Downtown San Diego", kind: "neighborhood",
    lat: 32.7218, lon: -117.1578, approach: "Eighth Avenue near Beech Street",
    character: "Residential blocks climbing the north side of downtown.", source: downtownPlan,
  },
  {
    id: "sd-east-village", typology: "downtown-grid", name: "East Village", parent: "Downtown San Diego", kind: "neighborhood",
    lat: 32.7091, lon: -117.1542, approach: "Park Boulevard beside the Central Library",
    character: "Ballpark streets, converted industrial buildings and high-rise housing.", source: downtownPlan,
  },
  {
    id: "sd-barrio-logan", typology: "working-waterfront", name: "Barrio Logan", parent: "San Diego", kind: "community",
    lat: 32.6991, lon: -117.1433, approach: "Logan Avenue beside Chicano Park",
    character: "Murals beneath the Coronado Bridge approaches and shipyards toward the bay.",
    source: "https://www.sandiego.gov/planning/community-plans/barrio-logan",
  },
  {
    id: "sd-balboa-park", typology: "civic-park", name: "Balboa Park", parent: "San Diego", kind: "community",
    lat: 32.7314, lon: -117.1599, approach: "Sixth Avenue and Laurel Street",
    character: "The Cabrillo Bridge crosses the canyon on the western approach to the museums.",
    source: "https://www.sandiego.gov/digital-archives-photos/cabrillo-bridge-also-known-laurel-street-bridge",
  },
  {
    id: "sd-hillcrest", typology: "neighborhood-main-street", name: "Hillcrest", parent: "Uptown", kind: "neighborhood",
    lat: 32.7480, lon: -117.1603, approach: "University Avenue near Fifth Avenue",
    character: "The Hillcrest sign spans a restaurant and retail corridor west of SR-163.", source: uptown,
  },
  {
    id: "sd-university-heights", typology: "neighborhood-main-street", name: "University Heights", parent: "San Diego", kind: "neighborhood",
    lat: 32.7611, lon: -117.1463, approach: "Park Boulevard near Adams Avenue",
    character: "A neighborhood commercial strip above the Mission Valley canyon rim.",
    source: "https://www.sandiego.gov/citycouncil/cd3/communities/university",
  },
  {
    id: "sd-north-park", typology: "neighborhood-main-street", name: "North Park", parent: "San Diego", kind: "community",
    lat: 32.7485, lon: -117.1300, approach: "30th Street and University Avenue",
    character: "Short shopfronts, a theater and cross streets from the old streetcar grid.",
    source: "https://www.sandiego.gov/sites/default/files/legacy/redevelopment-agency/pdf/opportunities/rfqrfp3076univavedev02.pdf",
  },
  {
    id: "sd-city-heights", typology: "neighborhood-main-street", name: "City Heights", parent: "San Diego", kind: "community",
    lat: 32.7495, lon: -117.1013, approach: "University Avenue and Fairmount Avenue",
    character: "Mixed-use arterial frontages with smaller retail and housing on intersecting streets.",
    source: "https://www.sandiego.gov/planning/community-plans/city-heights",
  },
  {
    id: "sd-old-town", typology: "neighborhood-main-street", name: "Old Town", parent: "San Diego", kind: "community",
    lat: 32.7542, lon: -117.1961, approach: "Wallace Street near the state historic park",
    character: "Low adobe buildings and a historic plaza near the rail interchange.",
    source: "https://www.parks.ca.gov/?page_id=27992",
  },
  {
    id: "sd-mission-valley", typology: "river-valley", name: "Mission Valley", parent: "San Diego", kind: "community",
    lat: 32.7732, lon: -117.1542, approach: "Friars Road near Mission Center Road",
    character: "The river, trolley and freeway run along the valley floor between steep slopes.",
    source: "https://www.sandiego.gov/planning/community-plans/mission-valley",
  },
  {
    id: "sd-ocean-beach", typology: "beach-main-street", name: "Ocean Beach", parent: "San Diego", kind: "community",
    lat: 32.7474, lon: -117.2523, approach: "Newport Avenue near Abbott Street",
    character: "A low-rise business street leading west to the sand.",
    source: "https://www.sandiego.gov/planning/community-plans/ocean-beach",
  },
  {
    id: "sd-mission-beach", typology: "beach-main-street", name: "Mission Beach", parent: "San Diego", kind: "community",
    lat: 32.7714, lon: -117.2492, approach: "Mission Boulevard near West Mission Bay Drive",
    character: "Belmont Park sits on the narrow strip between ocean and bay.",
    source: "https://www.sandiego.gov/lifeguards/beaches/mb",
  },
  {
    id: "sd-pacific-beach", typology: "beach-main-street", name: "Pacific Beach", parent: "San Diego", kind: "community",
    lat: 32.7967, lon: -117.2546, approach: "Garnet Avenue near Crystal Pier",
    character: "A commercial street meets the oceanfront boardwalk and wooden pier.",
    source: "https://www.sandiego.gov/lifeguards/beaches/pb",
  },
  {
    id: "sd-la-jolla", typology: "beach-main-street", name: "La Jolla", parent: "San Diego", kind: "community",
    lat: 32.8497, lon: -117.2708, approach: "Coast Boulevard beside La Jolla Cove",
    character: "A cliff-backed cove below a winding coastal village street.",
    source: "https://www.sandiego.gov/lifeguards/beaches/cove",
  },
  {
    id: "sd-mount-soledad", typology: "hillside", name: "Mount Soledad", parent: "La Jolla", kind: "landmark",
    lat: 32.8395, lon: -117.2460, approach: "Via Capri near La Jolla Scenic Drive",
    character: "A ridge approach above the coastal street grid with long ocean views.",
    source: "https://www.soledadmemorial.org/visit-the-memorial",
  },
  {
    id: "sd-rancho-penasquitos", typology: "hillside", name: "Rancho Peñasquitos", parent: "San Diego", kind: "community",
    lat: 32.9707, lon: -117.1194, approach: "Oviedo Way at Hilltop Community Park",
    character: "Residential roads follow ridges at the foot of Black Mountain.",
    source: "https://www.sandiego.gov/citycouncil/cd5/communities/ranchopenasquitos",
  },
  {
    id: "sd-penasquitos-canyon", typology: "canyon-open-space", name: "Los Peñasquitos Canyon Preserve", parent: "San Diego", kind: "landmark",
    lat: 32.9384, lon: -117.1260, approach: "Black Mountain Road at Mercy Road",
    character: "The east trailhead meets the canyon at the public road.",
    source: "https://www.sandiego.gov/park-and-recreation/parks/osp/lospenasquitos/penasq2",
  },
  {
    id: "sd-coronado", typology: "bayfront", name: "Coronado", parent: "San Diego County", kind: "city",
    lat: 32.6903, lon: -117.1685, approach: "Mullinix Drive at Tidelands Park",
    character: "Bayfront parkland beside the Coronado Bridge approach.",
    source: "https://www.portofsandiego.org/experiences/where-go/coronado/coronado-tidelands-park",
  },
  {
    id: "sd-national-city", typology: "civic-park", name: "National City", parent: "San Diego County", kind: "city",
    lat: 32.6731, lon: -117.1008, approach: "East 12th Street beside Kimball Park",
    character: "A civic park and low street grid inland from the working waterfront.",
    source: "https://www.nationalcityca.gov/Home/Components/FacilityDirectory/FacilityDirectory/16/804",
  },
  {
    id: "sd-chula-vista", typology: "neighborhood-main-street", name: "Chula Vista", parent: "San Diego County", kind: "city",
    lat: 32.6420, lon: -117.0795, approach: "Third Avenue and F Street",
    character: "The historic Third Avenue business district anchors the South Bay city.",
    source: "https://www.chulavistaca.gov/DocumentCenter/View/2754/IV---Existing-Conditions-PDF",
  },
  {
    id: "sd-imperial-beach", typology: "beach-main-street", name: "Imperial Beach", parent: "San Diego County", kind: "city",
    lat: 32.5801, lon: -117.1317, approach: "Seacoast Drive at Evergreen Avenue",
    character: "A wooden fishing pier faces the Pacific, with estuary wetlands to the south.",
    source: "https://www.imperialbeachca.gov/35/Visiting",
  },
  {
    id: "sd-san-ysidro", typology: "border-transit", name: "San Ysidro", parent: "San Diego", kind: "community",
    lat: 32.5449, lon: -117.0301, approach: "East San Ysidro Boulevard at the transit center",
    character: "The Blue Line terminus and commercial frontages meet the international port of entry.",
    source: "https://www.sdmts.com/san-ysidro-transit-center",
  },
  {
    id: "sd-otay-mesa", typology: "industrial-freight", name: "Otay Mesa", parent: "San Diego", kind: "community",
    lat: 32.5533, lon: -116.9401, approach: "Otay Mesa Transit Center on Roll Drive",
    character: "Broad industrial streets and warehouses surround the eastern crossing.",
    source: "https://www.sdmts.com/sites/default/files/routes/pdf/905.pdf",
  },
  {
    id: "sd-point-loma", typology: "bayfront", name: "Point Loma", parent: "Peninsula", kind: "neighborhood",
    lat: 32.7225, lon: -117.2267, approach: "Rosecrans Street near Shelter Island Drive",
    character: "The marina fronts a peninsula that shields the bay from the Pacific.", source: cityMap,
  },
  {
    id: "sd-el-cajon-boulevard", typology: "neighborhood-main-street", name: "El Cajon Boulevard", parent: "Mid-City San Diego", kind: "corridor",
    lat: 32.7552, lon: -117.1301, approach: "El Cajon Boulevard at 30th Street",
    character: "A long commercial boulevard with neighborhood centers at major cross streets.",
    source: "https://www.sandiego.gov/sites/default/files/2_land_use.pdf#page=12",
  },
  {
    id: "sd-convoy", typology: "neighborhood-main-street", name: "Convoy Street", parent: "Kearny Mesa", kind: "corridor",
    lat: 32.8233, lon: -117.1556, approach: "Convoy Street between Dagget Street and Engineer Road",
    character: "The gateway sign marks the restaurant and retail corridor of the Convoy Pan Asian Cultural District.",
    source: "https://www.sandiego.gov/sites/default/files/2024-10/9-30-2024-mayor-gloria-city-councilmembers-and-community-leaders-flip-the-switch-on-new-convoy-district-gateway-sign_0.pdf",
  },
  {
    id: "sd-eastlake", typology: "planned-lakeside-neighborhood", name: "Eastlake", parent: "Chula Vista", kind: "neighborhood",
    lat: 32.6535, lon: -116.9793, approach: "Lakeshore Drive at Eastlake Shores",
    character: "A lake, neighborhood parks and curving residential streets in eastern Chula Vista.",
    source: "https://www.chulavistaca.gov/335/SPA-Plan",
  },
  {
    id: "sd-encinitas", typology: "neighborhood-main-street", name: "Encinitas", parent: "San Diego County", kind: "city",
    lat: 33.0458, lon: -117.2933, approach: "South Coast Highway 101 at D Street",
    character: "Historic buildings, cafés and surf shops line the coastal highway.",
    source: "https://www.encinitasca.gov/community/about-encinitas",
  },
  {
    id: "sd-camp-pendleton-coast", typology: "bayfront", name: "Camp Pendleton coast", parent: "Northern San Diego County", kind: "coastal approach",
    lat: 33.2060, lon: -117.3901, approach: "Oceanside Harbor Village on Harbor Drive South",
    character: "The public Oceanside marina and beach mark the coastal approach south of Camp Pendleton.",
    source: "https://metrolinktrains.com/explore/orange-county/oceanside-harbor/",
  },
  {
    id: "sd-east-county", typology: "civic-park", name: "East County", parent: "San Diego County", kind: "region",
    lat: 32.7950, lon: -116.9595, approach: "East Main Street at East County Regional Center in El Cajon",
    character: "El Cajon's civic center is the reference point for the wider inland region and its mountain communities.",
    source: "https://www.sandiegocounty.gov/hhsa/regional_admin/east/",
  },
];
