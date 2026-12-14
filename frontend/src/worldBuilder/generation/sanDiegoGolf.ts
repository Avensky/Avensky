/** WGS84 reference pins. The approach describes the specific point marked at
 * each venue. Hole counts cover all courses at the named facility. */
export type GolfSite = {
  id: string; name: string; area: string; lon: number; lat: number; holes: number;
  address: string; approach: string; character: string; access: string;
  source: string; sourceName: string; locationSource: string;
};

export const sanDiegoGolf: readonly GolfSite[] = [
  {
    id: 'torrey-pines-golf-course', name: 'Torrey Pines Golf Course', area: 'San Diego · La Jolla',
    lon: -117.24534, lat: 32.90450, holes: 36, address: '11480 North Torrey Pines Road, La Jolla',
    approach: 'Clubhouse frontage, reached from North Torrey Pines Road', character: 'The North and South courses each have 18 holes on coastal bluffs above the Pacific.',
    access: 'City-operated public golf facility with tee-time reservations.',
    source: 'https://www.sandiego.gov/park-and-recreation/golf/torreypines/course', sourceName: 'City of San Diego',
    locationSource: 'https://commons.wikimedia.org/wiki/File:Torrey_Pines_Golf_Course_clubhouse.jpg',
  },
  {
    id: 'mission-bay-golf-course', name: 'Mission Bay Golf Course and Practice Center', area: 'San Diego · Pacific Beach',
    lon: -117.21621, lat: 32.79966, holes: 18, address: '2702 North Mission Bay Drive, San Diego',
    approach: 'Café and practice facility off North Mission Bay Drive', character: 'A compact executive course and practice grounds sit near the northeast shore of Mission Bay.',
    access: 'City-operated public course and practice center.',
    source: 'https://www.sandiego.gov/park-and-recreation/golf/mbgolf', sourceName: 'City of San Diego',
    locationSource: 'https://www.sandiego.gov/sites/default/files/2026-04/addendum-a-to-mb-restaurant-rfp.pdf#page=120',
  },
  {
    id: 'balboa-park-golf-course', name: 'Balboa Park Golf Course', area: 'San Diego · Golden Hill',
    lon: -117.13757, lat: 32.72485, holes: 27, address: '2600 Golf Course Drive, San Diego',
    approach: 'Clubhouse restaurant on Golf Course Drive', character: 'The 18-hole course and nine-hole executive course occupy the hilly east side of Balboa Park overlooking downtown.',
    access: 'City-operated public golf facility with tee-time reservations.',
    source: 'https://www.sandiego.gov/park-and-recreation/golf/bpgolf', sourceName: 'City of San Diego',
    locationSource: 'https://tobeys19thhole.com/',
  },
  {
    id: 'mission-trails-golf-course', name: 'Mission Trails Golf Course', area: 'San Diego · San Carlos',
    lon: -117.03782, lat: 32.80146, holes: 18, address: '7380 Golfcrest Place, San Diego',
    approach: 'Golfcrest Place street frontage', character: 'The front nine follows the valley below Cowles Mountain. The back nine runs along Lake Murray.',
    access: 'Public course with tee times booked through the operator.',
    source: 'https://www.missiontrailsgc.com/', sourceName: 'Mission Trails Golf Course',
    locationSource: 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=7380+Golfcrest+Place%2C+San+Diego%2C+CA+92119&benchmark=Public_AR_Current&format=json',
  },
  {
    id: 'coronado-golf-course', name: 'Coronado Golf Course', area: 'Coronado · Glorietta Bay',
    lon: -117.16840, lat: 32.68502, holes: 18, address: '2000 Visalia Row, Coronado',
    approach: 'Entrance at Glorietta Boulevard and Visalia Row', character: 'An 18-hole municipal course lines the bay south of the San Diego–Coronado Bridge.',
    access: 'City of Coronado public golf facility with tee-time reservations.',
    source: 'https://www.golfcoronado.com/', sourceName: 'Coronado Golf Course',
    locationSource: 'https://californiacoastaltrail.org/info-point/coronado-municipal-golf-course/',
  },
  {
    id: 'chula-vista-golf-course', name: 'Chula Vista Golf Course', area: 'South Bay · Bonita',
    lon: -117.03178, lat: 32.66121, holes: 18, address: '4475 Bonita Road, Bonita',
    approach: 'Bonita Road street frontage', character: 'The Sweetwater River and the course’s water hazards shape this 18-hole South Bay venue.',
    access: 'Public golf course with tee times booked through the operator.',
    source: 'https://chulavistagc.com/course-details/', sourceName: 'Chula Vista Golf Course',
    locationSource: 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=4475+Bonita+Road%2C+Bonita%2C+CA+91902&benchmark=Public_AR_Current&format=json',
  },
];
