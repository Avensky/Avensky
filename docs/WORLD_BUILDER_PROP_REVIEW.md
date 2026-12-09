# World Builder planting and park props

Reviewed on 9 December 2026 against the roundabout branch at `988a593`. Keep existing object IDs so saved districts still open. Exclude mismatched silhouettes from automatic placement before removing any source assets.

| Object or family | Automatic use | Reason and alternative |
| --- | --- | --- |
| Old rounded street canopy | Retired in the street-tree renderer | Existing `street-tree` objects now use branching foliage with wind and a lower detail distance tier. Keep the trunk collision. |
| `plant-Garden111_1` through `_4` | Formal borders only | The clipped edges look artificial in scatter. Stretch `plant-hedge-row` along local Z. It overlaps tiles of variant 2 by 12% and preserves one editable footprint. |
| `stage-prop-5` Plants | Manual only in these kits | A 69 m strip. Keep for wide setbacks and existing saves. Use individual shrubs or Mixed verge on smaller lots. |
| `stage-prop-4` kids | Manual only in these kits | The 74 m collection needs an open site. Neighborhood parks supplies independent bars, slide and striped pavilion with collisions. |
| `stage-prop-10` and `stage-prop-166` | Park fountain and benches | Use the installed art when available. Built-in shapes stand in when the collection is unavailable. Keep `stage-prop-24` Park Gym for longer recreation sites. |
| `plant-Gardenp06_1`, `p12_1`, `p13_1` | Low palms in beds | The meshes have shrub proportions. Color remains provisional. Use the wind-animated `coastal-feather-palm` for avenue height. |
| Garden 9 and 110 | Individually placed shrubs and park perimeter planting | Four shapes per volume. Volume 9 uses the supplied OBJ with leaf opacity masks and opaque bark. The matching Volume 110 FBX restores the bark and leaf slots lost in the gray OBJ export. |
| Garden 191 | Provisional color | Still needs the original matching texture set. Keep separate from 9 and 110. |
| Garden 164, 166 and 193 | Approximate materials | Review against original material assignments before close-up use. |
| Swamp Forest | Mixed beds and individual placement | Use grass and flowers for verges. Reserve reeds and wetland plants for water edges. |

## Installation and review

Choose the complete private Planting ZIP in Generate → Planting. The original 100 models keep their original hashes. The expanded ZIP includes those same files and eight shrubs, each made of 18 angled cutout planes (36 triangles) with baked color and opacity. Normal maps remain source art. Look for layering at very close range. Neither archive belongs in the public repository.

Use Parks and lake drives in the scene kit selector on clear, level ground. The two 56 × 40 m park layouts include a fountain court, paths, six benches and a perimeter garden. The lake kit needs 210 × 170 m. Its shallow decorative water, level promenade and hilly two-way road form an isolated scene. It does not cut an existing hillside, create a swimming basin or automatically connect to the district.

Verify the rotated kits with `node --test tests/planting.test.mjs tests/park-kits.test.mjs tests/geo-roundabouts.test.mjs` from the frontend. Local browser captures use the game renderer with the private planting pack, a review ground plane and, for the roundabout, extra roadside dressing. Mobile performance, multiplayer and live staging still need review.
