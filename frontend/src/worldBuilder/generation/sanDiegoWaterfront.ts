/** Geographic reference pins for the regional atlas. Coordinates locate an approximate facility
 * frontage in WGS84; the playable builder determines its own landings and dock geometry. */
const visitorGuide = 'https://sailing.sdyc.org/visitor/upon-arrival';
const harborWest = 'https://harborislandwest.com/slip-rates/';
const hotelMarina = 'https://www.marriott.com/en-us/hotels/sandt-marriott-marquis-san-diego-marina/overview/san-diego-marina/';
const cruiseOperations = 'https://www.portofsandiego.org/maritime/cruise-operations';
const pavilion = 'https://www.portofsandiego.org/experiences/where-go/embarcadero/port-pavilion';
const publicRamps = 'https://www.portofsandiego.org/coming-and-going/boating-san-diego-bay/boat-launching-ramps';

const tidelands = 'https://www.portofsandiego.org/experiences/where-go/coronado/coronado-tidelands-park';

export const waterfrontPlanningRules = {
  'shoreline-viewpoint': {
    label: 'Shoreline park and bridge viewpoint',
    shore: 'Connect the park entrance to the bayside bicycle and pedestrian paths.',
    water: 'Leave the small beach and its view across the bay open.',
    reserve: 'Keep a sightline from the path to the curved bridge and leave the playing fields clear.',
    source: tidelands,
  },
  'yacht-club': {
    label: 'Clubhouse and member docks',
    shore: 'Face the clubhouse toward the basin and bring the street to the club entrance.',
    water: 'Connect the clubhouse to floating docks with fingers on either side of the fairway.',
    reserve: 'Keep the guest check-in and member dock entrance distinct from public shore access.',
    source: visitorGuide,
  },
  'guest-marina': {
    label: 'Marina with guest slips',
    shore: 'Place the marina office near the street entrance and gangway.',
    water: 'Place guest berths along a dock spine with open water between opposing slips.',
    reserve: 'Keep the access aisle between the office and the docks clear of stored boats.',
    source: harborWest,
  },
  'hotel-marina': {
    label: 'Hotel and marina promenade',
    shore: 'Face the hotel and marina office toward the waterside walk.',
    water: 'Use several parallel dock fingers to suggest the scale of the hotel basin.',
    reserve: 'Keep pedestrian circulation along the waterfront continuous past the dock gates.',
    source: hotelMarina,
  },
  'public-launch': {
    label: 'Public launch ramp',
    shore: 'Connect a trailer staging area and parking to the ramp at the edge of the park.',
    water: 'Put boarding floats beside the launch lanes.',
    reserve: 'Leave room for a trailer to reverse and for people to reach the park independently.',
    source: publicRamps,
  },
  'cruise-terminal': {
    label: 'Passenger terminal pier',
    shore: 'Separate the passenger drop-off and terminal entrance from the waterfront walk.',
    water: 'Keep long uninterrupted berth faces on the wide terminal pier.',
    reserve: 'Reserve space for passenger boarding and baggage handling alongside the ship.',
    source: cruiseOperations,
  },
  'public-pavilion': {
    label: 'Pier pavilion and public forecourt',
    shore: 'Continue the Embarcadero walk into the forecourt at the head of the pier.',
    water: 'Set the pavilion along a narrow pier with a clear ship berth and a bay-facing view court.',
    reserve: 'Keep the forecourt distinct from the passenger operations and event space.',
    source: pavilion,
  },
} as const;

export type WaterfrontTypology = keyof typeof waterfrontPlanningRules;
export type WaterfrontSite = {
  id: string; name: string; area: string;
  kind: 'yacht club' | 'marina' | 'public launch' | 'cruise pier' | 'waterfront park';
  typology: WaterfrontTypology; lon: number; lat: number; address: string; approach: string;
  character: string; access: string;
  accessClass: 'members-and-guests' | 'managed-slips' | 'public-launch' | 'ticketed-terminal' | 'public-forecourt' | 'public-park';
  source: string; sourceName: string; locationSource?: string;
  landmark?: { name: string; source: string };
  dimensions?: { pierLengthM: number; pierWidthM: number; source: string };
};

export const sanDiegoWaterfront: readonly WaterfrontSite[] = [
  {
    id: 'sd-yacht-club', name: 'San Diego Yacht Club', area: 'Point Loma · Shelter Island Yacht Basin', kind: 'yacht club',
    typology: 'yacht-club', lon: -117.2286, lat: 32.7181, address: '1011 Anchorage Lane, San Diego',
    approach: 'Anchorage Lane clubhouse frontage', character: 'Mainland clubhouse on the basin with a guest dock directly in front.',
    accessClass: 'members-and-guests', access: 'Members and eligible reciprocal-club visitors use the facilities. The club assigns visiting slips.',
    source: visitorGuide, sourceName: 'San Diego Yacht Club', locationSource: 'https://ceqanet.lci.ca.gov/2024031051',
  },
  {
    id: 'southwestern-yacht-club', name: 'Southwestern Yacht Club', area: 'Point Loma · La Playa', kind: 'yacht club',
    typology: 'yacht-club', lon: -117.2343, lat: 32.7139, address: '2702 Qualtrough Street, San Diego',
    approach: 'Qualtrough Street club frontage', character: 'A separate club farther southwest in the basin with member slips, dry storage and a hoist.',
    accessClass: 'members-and-guests', access: 'Reciprocal yacht-club members can request a guest dock reservation subject to availability.',
    source: 'https://scya.org/project/southwestern-yacht-club-swyc/', sourceName: 'Southern California Yachting Association',
    locationSource: 'https://ceqanet.lci.ca.gov/2023050656',
  },
  {
    id: 'silver-gate-yacht-club', name: 'Silver Gate Yacht Club', area: 'Shelter Island', kind: 'yacht club',
    typology: 'yacht-club', lon: -117.2257, lat: 32.7151, address: '2091 Shelter Island Drive, San Diego',
    approach: 'Shelter Island Drive clubhouse frontage', character: 'An island-side clubhouse with member berths, a hoist and dry storage.',
    accessClass: 'members-and-guests', access: 'Member docks include guest berths available under reciprocal-club agreements.',
    source: 'https://scya.org/project/silver-gate-yacht-club-sgyc/', sourceName: 'Southern California Yachting Association',
  },
  {
    id: 'mission-bay-yacht-club', name: 'Mission Bay Yacht Club', area: 'San Diego · El Carmel Point, Mission Bay', kind: 'yacht club',
    typology: 'yacht-club', lon: -117.24742, lat: 32.77903, address: '1215 El Carmel Place, San Diego',
    approach: 'Clubhouse on the south side of El Carmel Point', character: 'A sailing club with regatta fleets, junior sailors and docks facing Mission Bay.',
    accessClass: 'members-and-guests', access: 'Member and visitor dock arrangements go through the club’s port captain.',
    source: 'https://mbyc.org/', sourceName: 'Mission Bay Yacht Club', locationSource: 'https://www.openstreetmap.org/way/759614763',
  },
  {
    id: 'oceanside-yacht-club', name: 'Oceanside Yacht Club', area: 'Oceanside · North County coast', kind: 'yacht club',
    typology: 'yacht-club', lon: -117.39567, lat: 33.21098, address: '1950 Harbor Drive North, Oceanside',
    approach: 'North Harbor Drive club frontage inside Oceanside Harbor', character: 'The club overlooks the harbor and receives visiting boats at the end of I Dock.',
    accessClass: 'members-and-guests', access: 'The yacht club arranges reciprocal visits. The Oceanside Harbor District assigns its own guest slips separately.',
    source: 'https://oceansideyc.net/contact/', sourceName: 'Oceanside Yacht Club', locationSource: 'https://boatmap.app/en/place/oceanside-yacht-club',
  },
  {
    id: 'shelter-island-launch', name: 'Shelter Island Boat Launch', area: 'Shelter Island · Shoreline Park', kind: 'public launch',
    typology: 'public-launch', lon: -117.2235, lat: 32.7156, address: '2210 Shelter Island Drive, San Diego',
    approach: 'Shoreline Park trailer staging area', character: 'Public launch lanes, boarding docks and trailer parking on the bay side of Shelter Island.',
    accessClass: 'public-launch', access: 'The Port operates the public launch ramp. The adjoining shoreline park also has a public fishing pier.',
    source: 'https://www.portofsandiego.org/experiences/where-go/shelter-island/shelter-island-shoreline-park', sourceName: 'Port of San Diego',
    locationSource: 'https://www.waterboards.ca.gov/sandiego/water_issues/programs/401_certification/docs/projects/2015/R9-2015-0152.pdf',
  },
  {
    id: 'harbor-island-west-marina', name: 'Harbor Island West Marina', area: 'Harbor Island · west end', kind: 'marina',
    typology: 'guest-marina', lon: -117.2106, lat: 32.7253, address: '2040 Harbor Island Drive, San Diego',
    approach: 'West Harbor Island Drive marina office', character: 'Concrete single slips line the sheltered marina at the west end of the island.',
    accessClass: 'managed-slips', access: 'Guest slip applications go through the marina office. Nightly berths depend on availability.',
    source: harborWest, sourceName: 'Harbor Island West Marina', locationSource: 'https://harborislandwest.com/contact-us/',
  },
  {
    id: 'cabrillo-isle-marina', name: 'Safe Harbor Cabrillo Isle', area: 'Harbor Island', kind: 'marina',
    typology: 'guest-marina', lon: -117.2007, lat: 32.7258, address: '1450 Harbor Island Drive, San Diego',
    approach: 'Harbor Island Drive marina entrance', character: 'Marina with resident slips, transient berths and on-site charter operators.',
    accessClass: 'managed-slips', access: 'Guest berths are bookable through the operator. Charter operators handle their own reservations.',
    source: 'https://safeharbor.com/locations/safe-harbor-cabrillo-isle/', sourceName: 'Safe Harbor Marinas',
  },
  {
    id: 'marriott-marquis-marina', name: 'Marriott Marquis San Diego Marina', area: 'Downtown · Marina District', kind: 'marina',
    typology: 'hotel-marina', lon: -117.1657, lat: 32.7072, address: '333 West Harbor Drive, San Diego',
    approach: 'Hotel-side marina promenade', character: 'The 424-slip hotel marina sits between Seaport Village and the convention waterfront.',
    accessClass: 'managed-slips', access: 'The marina office arranges monthly and overnight slips. Nightly rentals depend on availability.',
    source: hotelMarina, sourceName: 'Marriott Marquis San Diego Marina',
    locationSource: 'https://www.waterboards.ca.gov/sandiego/water_issues/programs/401_certification/docs/projects/2015/R9-2015-0085.pdf',
  },
  {
    id: 'b-street-cruise-pier', name: 'B Street Pier & Cruise Ship Terminal', area: 'Downtown · North Embarcadero', kind: 'cruise pier',
    typology: 'cruise-terminal', lon: -117.1738, lat: 32.7176, address: '1140 North Harbor Drive, San Diego',
    approach: 'North Harbor Drive terminal frontage', character: 'The wider of the two cruise piers has two main ship berths and a passenger terminal.',
    accessClass: 'ticketed-terminal', access: 'Passenger access to the cruise terminal requires ticket and identity checks.',
    source: 'https://www.portofsandiego.org/cruise-terminals-0', sourceName: 'Port of San Diego',
    dimensions: { pierLengthM: 304, pierWidthM: 122, source: cruiseOperations },
  },
  {
    id: 'broadway-pier', name: 'Port Pavilion on Broadway Pier', area: 'Downtown · North Embarcadero', kind: 'cruise pier',
    typology: 'public-pavilion', lon: -117.1738, lat: 32.7157, address: '1000 North Harbor Drive, San Diego',
    approach: 'West Broadway at North Harbor Drive', character: 'A narrower pier south of B Street combines a one-berth cruise terminal, event pavilion and view court.',
    accessClass: 'public-forecourt', access: 'The public can use the forecourt and view court outside cruise operations. Special events may limit access.',
    source: pavilion, sourceName: 'Port of San Diego', dimensions: { pierLengthM: 304, pierWidthM: 41, source: cruiseOperations },
  },
  {
    id: 'coronado-tidelands-park', name: 'Coronado Tidelands Park', area: 'Coronado · San Diego Bay shore', kind: 'waterfront park',
    typology: 'shoreline-viewpoint', lon: -117.1653, lat: 32.6917, address: '2000 Mullinex Drive, Coronado',
    approach: 'Mullinex Drive park entrance and bayside path', character: 'The park’s public shoreline looks across the bay toward the curved San Diego–Coronado Bridge. A small beach and playing fields sit beside the path.',
    accessClass: 'public-park', access: 'The Port provides public bicycle and pedestrian paths, picnic areas and beach access during park hours.',
    source: tidelands, sourceName: 'Port of San Diego', locationSource: 'https://pantheonstorage.blob.core.windows.net/experiences/Coronado-Tidelands-Park-Map.pdf',
    landmark: { name: 'San Diego–Coronado Bridge (SR 75)', source: 'https://dot.ca.gov/-/media/dot-media/district-11/documents/coronado-bridge/20220119-sdcbbsigneddraft.pdf#page=97' },
  },
  {
    id: 'coronado-yacht-club', name: 'Coronado Yacht Club', area: 'Coronado · Glorietta Bay', kind: 'yacht club',
    typology: 'yacht-club', lon: -117.1740, lat: 32.6813, address: '1631 Strand Way, Coronado',
    approach: 'Northern Strand Way club frontage', character: 'A clubhouse and sailing fleet on Glorietta Bay with a longstanding regatta program.',
    accessClass: 'members-and-guests', access: 'Club members, their guests and visitors from reciprocal yacht clubs use the club.',
    source: 'https://www.coronadoyc.org/', sourceName: 'Coronado Yacht Club',
  },
  {
    id: 'coronado-cays-yacht-club', name: 'Coronado Cays Yacht Club', area: 'Coronado · Coronado Cays, Silver Strand', kind: 'yacht club',
    typology: 'yacht-club', lon: -117.13097, lat: 32.62785, address: '30 North Caribe Cay Boulevard, Coronado',
    approach: 'Marina frontage at North Caribe Cay Boulevard', character: 'The clubhouse and its guest berths sit on the South Bay side of the Silver Strand.',
    accessClass: 'members-and-guests', access: 'The club’s dockmaster handles visiting boats and dock access.',
    source: 'https://ccyc.org/our-club/dockmaster', sourceName: 'Coronado Cays Yacht Club', locationSource: 'https://ccyc.org/our-club/contact-us',
  },
  {
    id: 'glorietta-bay-marina', name: 'Glorietta Bay Marina', area: 'Coronado · Glorietta Bay', kind: 'marina',
    typology: 'guest-marina', lon: -117.1731, lat: 32.6782, address: '1715 Strand Way, Coronado',
    approach: 'Strand Way marina office and promenade', character: 'This 100-slip marina has its own waterfront promenade and floating docks south of the yacht club.',
    accessClass: 'managed-slips', access: 'The marina office handles permanent and transient berths. A separately operated public-access dock serves daytime visitors.',
    source: 'https://www.coronado.ca.us/Facilities/Facility/Details/Glorietta-Bay-Marina-1', sourceName: 'City of Coronado',
    locationSource: 'https://www.waterboards.ca.gov/sandiego/water_issues/programs/401_certification/docs/projects/2015/R9-2015-0180.pdf',
  },
  {
    id: 'chula-vista-bayfront-marina', name: 'Safe Harbor Bayfront', area: 'Chula Vista · Bayfront', kind: 'marina',
    typology: 'guest-marina', lon: -117.1022, lat: 32.6260, address: '550 Marina Parkway, Chula Vista',
    approach: 'Marina Parkway office frontage', character: 'A South Bay marina with wet slips, a waterside restaurant and gated vessel access.',
    accessClass: 'managed-slips', access: 'The operator accepts transient slip reservations and provides gated access to vessels.',
    source: 'https://safeharbor.com/locations/safe-harbor-bayfront/', sourceName: 'Safe Harbor Marinas',
  },
  {
    id: 'chula-vista-boat-launch', name: 'Chula Vista Boat Launch', area: 'Chula Vista · Bayfront Park', kind: 'public launch',
    typology: 'public-launch', lon: -117.1035, lat: 32.6211, address: 'Foot of Marina Way, Chula Vista',
    approach: 'Bayfront Park trailer area near J Street', character: 'A public ramp and trailer parking beside the open park shore south of the marina.',
    accessClass: 'public-launch', access: 'The Port operates the public ramp and adjacent park.',
    source: 'https://www.portofsandiego.org/experiences/where-go/chula-vista-bayfront/chula-vista-boat-launch', sourceName: 'Port of San Diego',
  },
];
