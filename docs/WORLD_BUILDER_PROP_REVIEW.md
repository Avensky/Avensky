# World Builder planting and park props

Reviewed on 9 December 2026 on the roundabout branch. Keep existing object IDs so saved districts still open. Exclude mismatched silhouettes from automatic placement before removing any source assets.

| Object or family | Automatic use | Reason and alternative |
| --- | --- | --- |
| Old rounded street canopy | Retired in the street-tree renderer | Existing `street-tree` objects now use branching foliage with wind and a lower detail distance tier. Keep the trunk collision. |
| `plant-Garden111_1` through `_4` | Formal borders only | The clipped edges look artificial in scatter. Stretch `plant-hedge-row` along local Z. It overlaps tiles of variant 2 by 12% and preserves one editable footprint. |
| `stage-prop-5` Plants | Manual only in these kits | A 69 m strip. Keep for wide setbacks and existing saves. Use individual shrubs or Mixed verge on smaller lots. |
| `stage-prop-4` kids | Manual only in these kits | The 74 m collection needs an open site. Neighborhood parks supplies independent bars, slide and striped pavilion with collisions. |
| `stage-prop-10` and `stage-prop-166` | Park fountain and benches | Use the installed art when available. Built-in shapes stand in when the collection is unavailable. Keep `stage-prop-24` Park Gym for longer recreation sites. |
| Helios 06–09, 12 and 13 | Palm shrubs and clusters | Use 12 and 13 in smaller beds and allow nearly 9 m of width for 09. For avenue height choose `coastal-feather-palm`. |
| Garden 9 and 110 | Individually placed shrubs and park perimeter planting | Four shapes per volume. Volume 9 uses the supplied OBJ with leaf opacity masks and opaque bark. The matching Volume 110 FBX restores the bark and leaf slots lost in the gray OBJ export. |
| Garden 191 | Provisional color | Still needs the original matching texture set. Keep separate from 9 and 110. |
| Garden 164, 166 and 193 | Approximate materials | Review against original material assignments before close-up use. |
| Swamp Forest | Mixed beds and individual placement | Use grass and flowers for verges. Reserve reeds and wetland plants for water edges. |

## Installation and review

Choose the entire private **Avensky-Planting-117.zip** under Generate → Planting. The six street models use curved fronds and simplified trunks fitted to Helios geometry. The six garden models use two sets of nine angled planes with the source color and opacity baked in. Both retain one material per model. Normal, translucency and roughness files stay in the source archive. Check alpha edges at driving distance and where the camera gets close to the foliage.

The original 100-, 108- and 111-model installers keep their own file sizes and SHA-256 checksums. Replacing an old pack updates palm instances and portrait cache keys while retaining authored positions and IDs. Keep the private ZIP and the original models out of the public repository.

Use Parks and lake drives in the scene kit selector on clear, level ground. The two 56 × 40 m park layouts include a fountain court, paths, six benches and a perimeter garden. The lake kit needs 210 × 170 m. Its shallow decorative water, level promenade and hilly two-way road form an isolated scene. It does not cut an existing hillside, create a swimming basin or automatically connect to the district.

Verify the rotated kits with `node --test tests/planting.test.mjs tests/park-kits.test.mjs tests/geo-roundabouts.test.mjs` from the frontend. Local browser captures use the game renderer with the private planting pack, a review ground plane and, for the roundabout, extra roadside dressing. Mobile performance, multiplayer and live staging still need review.

## District kits and sports grounds

Open **Kits → Parks and lake drives** on level ground. Pick **Community park with sports annex** to connect the south gate of the 180 × 126 m park to the sports walkway. Allow 180 × 178 m overall. The park itself has about ten times the area of the original 56 × 40 m playground. To extend an existing park, place **Sports park · skate, hoops and tennis** separately and align its north walkway to a park path. It takes 124 × 52 m.

The plaza has banks, ledges, rails and a City skate section. The basketball court has two hoops and the two doubles courts have nets and backstops. The pieces are editable scenery with simplified collisions. There is no skating controller or ball simulation yet.

- With 117 models installed, streets select Helios 01, 02 or 03 from 19 m up, and 04, 05 or 15 below that height. Selection is stable for the same object ID. The 111-model pack keeps its three earlier shapes with provisional colors. The 100- and 108-model packs use the built-in animated street palm.
- Legacy scenic pine placements use branching foliage even in distant batches. Their saved IDs and trunk collisions remain intact. Clipped hedge sections stay in borders. Use the manual filter to find retired City alternatives.
- Import **Avensky-Industry.glb** in the prop or kit panel for the City details, skate section and industrial models. Install both private packs on each review device. Keep commercial files out of source control.
- Other kits place a cargo terminal, refinery, warehouse yard, retail frontage or hospital helipad. The warehouse ladder leads to a deck. The server checks approach direction and clearance while climbing. Cooling vapor is decorative. The regional crossing bell follows the animated crossing state. A loose City crossing prop remains static.

From the frontend, set AVENSKY_SITE_GLB to the path of the private GLB and run `node --test tests/district-props.test.mjs tests/planting.test.mjs` to check the asset package and layout round trips. Run `cargo test --locked hub::ladder` from avenlab-server for the climbing checks.
