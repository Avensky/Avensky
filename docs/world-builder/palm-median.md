# Palm Avenue median and side-street study

Use the [D24 setup and source record](palm-d24.md) and open /previews/palm-d24.html. The 9th turn camera looks west. Emory and 10th look down on their respective approaches. Select Median and drag the station slider to inspect both noses. Turn the overlay off to compare with the unchanged bare-earth reconstruction.

## Center strip

The owner's local observation guides the design. On Palm the center space carries landscaping and opens for left turns at lights. Never count it as a general through lane. The [city's 9th Street update](https://imperialbeachca.gov/193/9th-Street-Enhancement-Project) confirms signal poles at Palm. The [corridor response to comments](https://files.ceqanet.lci.ca.gov/334184-2/attachment/is7yNAdagQ-7Kl0I8iR2uOiwxzKtDk4Mexqs2NNzen5-SWACEl5-Sx7t0UQvs9efWOb59JFIC3t_5rjs0#page=30) discusses a traffic signal at 10th. Installation and permitted movements there remain unverified.

| Station from 9th, metres | Preview decision |
| --- | --- |
| 0–15 | 9th crossing, stop bar and westbound signal study |
| 15–61 | Westbound left pocket on the north side of the median. Two arrows turn south. Low planting opposite. |
| 61–91 | 30 m taper. The island widens eastward as the turn pocket closes. |
| 91–105 | Full island with rounded end |
| 105–127 | Emory planting gap with dashed bicycle treatment. No inferred through movement. |
| 127–217 | Second planted island over the raised center profile |
| 217–231.5 | 10th approach reserved for field verification |

The 5.8 m island envelope, 3.25 m pocket, 46 m storage, 3 m nose, 14 cm curb, landscaping and arrows are editable design assumptions. At station 152 the 2024 DEM center is 7.002 m NAVD88, about 0.22 m above the mean of the two 8 m offsets. At station 48 it is about 0.12 m below that mean. This contrast supports checking each section individually. Neither measurement identifies current turn permissions or exact curb edges. The overlay follows the terrain and can exaggerate an existing raised feature. Verify the actual curb reveal before adding collision.

## Reuse and evidence

The generator in frontend/src/worldBuilder/generation/medianPlan.ts mirrors start and end pockets and limits planting to the remaining island. Split a corridor at confirmed crossings before using it. The script scripts/city-surveys/palm_d24.py also emits six side-street stubs and two end aprons from the pinned D24 grid. Width assumptions are 18 m at 9th and 10th and 12 m at Emory. The 24 m extensions beyond the main strip illustrate elevation and opening placement only. No curb ramp design or complete junction geometry is implied.

The first pass used 25,156 shapes. Keep fine sampling at the rounded ends, coarsen straight runs, and follow the sidewalk columns at side-street openings. Close exposed curb and separator ends. The result uses 18,172 authored shapes across 242 objects. A vertical cap has a nonzero editor bounding box, so the gap test examines actual vertices.

Node 24 tests from frontend: node --test tests/palm-d24.test.mjs tests/street-block-pilot.test.mjs (11 passed). Focused preview TypeScript and standalone Vite build passed. jsdom checked seven camera selections and the overlay control. Blender renders use generated meshes and approximate signal and lamp fixtures. Live WebGL, signal timing, legal turns, vehicle paths, native contacts, staging and phone checks remain pending. The design layer stays non-solid and does not change the shared map.


## Planting review at e47aa28d

The two street references guide the proportions and colors. The DEM still supplies the road surface. Individual trees, species, prop locations and palm heights are estimates. The earlier Blender stills predate this pass.

1. Reuse the median plan with a 10 m end setback and 3.5 m spacing. Allocate wide slots to palms and attach 58 chamise and laurel sumac instances to the beds in the preview. These batches regenerate separately from the saved layout.
2. Keep 14 coastal palms and eight animated birch placements. The shared layout renderer resolves old street-tree and scenic-pine slots to animated birch and pine without rewriting their IDs or contacts. Staging and installed sources depend on availability. The offline version uses the wind-driven foliage atlas. Distance tiers and reduced motion can stop animation. The former static loading trees have been removed.
3. Use the existing aggregate shader on pavement and green bike paint. Place four Harbor bins and four newspaper boxes at the rear sidewalk edge. Keep the fixtures decorative until collision and accessible walking routes are reviewed.
4. Run node --test tests/palm-d24.test.mjs tests/street-block-pilot.test.mjs in frontend. All 12 passed in the isolated copy using a Node TypeScript loader. Focused tsc and Vite build passed with a large chunk warning. jsdom exercised eight controls. It cannot verify WebGL, texture appearance or tree animation.
5. In the authenticated release verify the actual tree source, shadows, wind and reduced motion, check the two street directions and the westbound pocket, and measure phone frame times. Hold map publication pending those checks and the existing road gates.
