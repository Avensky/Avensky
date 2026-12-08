# Marinas and beaches in the World Editor

Open **Generate → Marinas & Beaches**. Select a style and seed. **Add to this map** previews the new district and any road link. Confirm the preview to place it, or choose **Create separate project** to start a new layout. One undo removes an addition. Docks, boats, terrain and furnishings remain editable.

| Style | Waterfront layout |
| --- | --- |
| Yacht basin | Two stone breakwater arms frame a harbor entrance. Six finger piers serve smaller craft. The superyacht ties alongside the long pontoon. A promenade and a planted park run inland of the slips. |
| Marina cove | A public launch ramp and a shore gangway reach the water separately. A short finger pier serves a dinghy and two kayaks. The curved sand shore faces a picnic park. |
| Dune beach | A gently rolling backdune, marked shore access, coastal grass and scattered windswept pines lead to open water. The sand at the waterline stays clear. |

To furnish a beach or park that already exists, use **Furnish existing shore** and choose a style. **Preview furnishings** covers the selected sand or grass patch. **Preview all shores in this area** finds shoreline patches across the active area and its nested blocks. The preview shows how many patches actually receive new pieces. Apply the preview once or cancel it. One undo restores the whole area.

The tool fits the existing park props and trees to the terrain's collision triangles and checks nearby water, paths, roads, structures and player starts. A small or steep patch may have room for only a few props. Repeating a pass with the same seed preserves occupied slots. Each new piece stays with its patch's group so it can be moved or removed individually afterward.

In a nearly full project, the preview shares the remaining piece and collision-shape capacity across the shores. It admits whole groups (such as a bench and its bin) and reports how many proposed pieces fit before you apply them.

The seed changes shoreline shape and placement within the selected style. To reproduce a new district, copy the **Reusable chunk plan** from the preview and load it with **Generate → Import chunk plan**. Each marina provides two recreational launch markers in open water for worlds that support vessels. When a map already has team berths, the editor preserves them.

On Harbor Loop, the new shore takes its elevation from the existing ocean. Placement replaces the ambient water and its bed inside the district, leaving sheltered water in the slips and open water beyond the entrance. Undo restores the original tiles.

## San Diego references

These are original, editable game layouts. The references informed waterfront use, planting and scale. The generator uses local game coordinates and generates the shoreline from the seed.

- Shelter Island combines a long bayside park with a public ramp, sand, paths and fishing access. Its waterside circulation informed the yacht basin. [Port of San Diego, Shelter Island Shoreline Park](https://www.portofsandiego.org/experiences/where-go/shelter-island/shelter-island-shoreline-park)
- Mission Bay's Bonita Cove combines water access with picnic and barbecue areas. That relation between a sheltered beach and its park informed the marina cove. [City of San Diego, Bonita Cove](https://www.sandiego.gov/park-and-recreation/parks/regional/missionbay/bonitacove)
- Sweetwater Park's dunes, native meadow and paths informed the quieter backdune treatment. [Port of San Diego, Sweetwater Park](https://www.portofsandiego.org/experiences/where-go/chula-vista-bayfront/sweetwater-park)
- Tuna Harbor's documented finger lengths provide a local scale reference. The yacht basin uses fingers 15–24 metres long. [Port of San Diego, Commercial Fishing](https://www.portofsandiego.org/maritime/commercial-fishing)

For a site-specific recreation, trace the surveyed shore within its coverage, match terrain and water to the same vertical datum, and verify modern docks and ramp elevations separately. NOAA documents the acquisition date, coverage and estimated positional accuracy of its Port of San Diego shoreline survey. [NOAA coastal mapping survey metadata](https://www.fisheries.noaa.gov/inport/item/67610/full-list)
