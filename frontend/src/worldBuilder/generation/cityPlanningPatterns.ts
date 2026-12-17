// Reusable game-authoring guidance derived from the named local plan or study.
// A pattern describes the area around the reference pin, not a zoning entitlement.
export const districtPlanningRules = {
  "downtown-grid": {
    label: "Downtown mixed-use grid",
    street: "Carry the short rectangular blocks across the district and keep views open along streets to the bay.",
    frontage: "Give narrow parcels separate entrances along the sidewalk. Allow larger buildings to span adjoining lots.",
    reserve: "Keep public rights-of-way and pedestrian plazas clear of the building envelope.",
    source: "https://www.sandiego.gov/sites/default/files/2026-06/dcp-2026-clean-facing-page-version-may26.pdf#page=44",
  },
  "neighborhood-main-street": {
    label: "Neighborhood main street",
    street: "Run one continuous commercial street through the local grid with regular cross streets.",
    frontage: "Line the main street with small shops and put residential frontage on adjoining blocks.",
    reserve: "Keep sidewalk access continuous between shop entrances and the intersection.",
    source: "https://www.sandiego.gov/sites/default/files/2025-04/final-mmp_april-2025-w-app_1.pdf#page=50",
  },
  "beach-main-street": {
    label: "Beach main street",
    street: "Bring the neighborhood street to the shore and end the driving network at the beach approach.",
    frontage: "Use short retail frontages and keep a public walking route past the last storefront.",
    reserve: "Keep the beach access and ocean sightline open at the end of the street.",
    source: "https://www.sandiego.gov/planning/community-plans/ocean-beach",
  },
  "bayfront": {
    label: "Bayfront and marina",
    street: "Follow the bay with a waterfront street and connect inland blocks to shoreline access points.",
    frontage: "Face the water with public paths, park entrances and marina uses.",
    reserve: "Place buildings inland of the public waterfront path.",
    source: "https://www.sandiego.gov/sites/default/files/2026-06/dcp-2026-clean-facing-page-version-may26.pdf",
  },
  "working-waterfront": {
    label: "Working waterfront",
    street: "Connect shipyard service streets to the freight corridor and retain access to the neighborhood grid.",
    frontage: "Group maritime loading by the waterfront and small commercial frontage along neighborhood streets.",
    reserve: "Keep public parkland beneath the bridge approaches and buffer residential blocks from industry.",
    source: "https://www.sandiego.gov/planning/community-plans/barrio-logan",
  },
  "civic-park": {
    label: "Civic park and plaza",
    street: "Approach the park from the surrounding grid and terminate secondary access beside entrances.",
    frontage: "Face civic buildings and gathering places onto public walks.",
    reserve: "Keep park walks and shared open space clear of through traffic and building placement.",
    source: "https://www.sandiego.gov/planning/work/park-planning/bpcmpp",
  },
  "river-valley": {
    label: "River valley",
    street: "Follow the valley with longitudinal corridors and connect the banks at designated crossings.",
    frontage: "Group development on sites fronting the approaches to the river.",
    reserve: "Retain the open river corridor and space for continuous paths along it.",
    source: "https://www.sandiego.gov/planning/community-plans/mission-valley",
  },
  "planned-lakeside-neighborhood": {
    label: "Planned lakeside neighborhood",
    street: "Connect local residential streets to a neighborhood collector.",
    frontage: "Group homes around neighborhood parks with village services nearby.",
    reserve: "Keep designated recreation and open-space parcels linked to the street network.",
    source: "https://www.chulavistaca.gov/335/SPA-Plan",
  },
  "hillside": {
    label: "Hillside neighborhood",
    street: "Follow contours on the hillside and connect ridge streets to the lower collector.",
    frontage: "Place housing on graded benches beside the road.",
    reserve: "Leave steep slopes, canyons and open-space connections between developed ridges.",
    source: "https://www.sandiego.gov/planning/community-plans/rancho-penasquitos",
  },
  "canyon-open-space": {
    label: "Canyon open space",
    street: "End the motor-vehicle approach at an existing trailhead.",
    frontage: "Use a trail entrance and staging area at the public road.",
    reserve: "Keep the canyon interior open for habitat and designated trails.",
    source: "https://www.sandiego.gov/park-and-recreation/parks/osp/lospenasquitos/penasq2",
  },
  "border-transit": {
    label: "Border transit village",
    street: "Connect the neighborhood's commercial boulevard with the transit center.",
    frontage: "Put walkable commercial frontage along the approach to bus and trolley transfers.",
    reserve: "Keep the public transit platforms, transfer paths and pickup areas accessible.",
    source: "https://www.sandiego.gov/planning/community-plans/san-ysidro",
  },
  "industrial-freight": {
    label: "Industrial freight district",
    street: "Feed industrial approaches from the designated truck routes.",
    frontage: "Give warehouses a service yard with access from the industrial street.",
    reserve: "Use buffers between heavy loading and nearby housing, and keep transit walks continuous.",
    source: "https://www.sandiego.gov/sites/default/files/2026-04/otay-mesa-community-plan.pdf#page=85",
  },
} as const;

export type DistrictTypology = keyof typeof districtPlanningRules;
