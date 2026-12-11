# Historical deck returns at the I-5 and SR 905 interchange

The four Caltrans structure numbers can now be matched to historical
airborne lidar near the inventory markers. The [October 2018 District 11
bridge log](https://dot.ca.gov/-/media/dot-media/programs/maintenance/documents/f0009158-logd11-a11y.pdf)
also independently identifies SR 905 above I-5 at the two separation
structures. It lists SR 905 postmile 3.17 on each deck and different I-5
postmiles below them, 3.12 at 57 0784L and 3.08 at 57 0784R.
These route-relative entries help distinguish the structures. They do
not locate a lane centre, give an absolute elevation or authorize a turn.

## Source and limits

NOAA distributes the [QL1](https://www.fisheries.noaa.gov/inport/item/53856)
and [QL2](https://www.fisheries.noaa.gov/inport/item/53857) collections
from the USGS-contracted San Diego lidar survey. Both records identify
class 17 as bridge deck. They permit online access and caution that
surface conditions may have changed. The bulk indexes for
[QL1](https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/laz/geoid18/8610/index.html)
and [QL2](https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/laz/geoid18/8611/index.html)
describe their delivery in NAD83(2011) / UTM 11N, with orthometric
NAVD88 heights in metres using GEOID18. Use those delivery units.
The original acquisition metadata describes a different representation.

Five QL1 and four QL2 indexed tile footprints intersected the pilot
envelope. Only the two tiles named below intersected the 24 m marker
windows. The check pins both tile digests and independently verifies
horizontal EPSG:6340 and vertical EPSG:5703 in each COPC header. It
excludes withheld, overlap and synthetic returns. Each tile and marker
has its own result, including empty windows.

| Caltrans marker | Usable class-17 returns in the QL2 window | Observed min / median / max (m NAVD88) |
| --- | ---: | --- |
| 57 0782L | 244 | 20.43 / 20.75 / 21.51 |
| 57 0783F | 293 | 27.82 / 28.55 / 29.52 |
| 57 0784L | 297 | 19.59 / 19.95 / 20.55 |
| 57 0784R | 475 | 20.15 / 20.32 / 20.90 |

The QL1 file returned no points in these windows. The table describes the
November 2014 QL2 returns inside a square centred on each March 2024
inventory marker. A window can include multiple lanes or a neighbouring
structure. The median is unsuitable as a grade-line station, and a deck
return cannot provide the soffit or the vertical clearance below it.
No points, coordinates or plan sheets are redistributed here.

## Reproduce locally

Use Node 24 and Python 3.11+ with NumPy, laspy 2.7, lazrs and pyproj.
Run from the repository root. The following reads only public inputs
and keeps the downloads outside the checkout.

```sh
set -eu
scratch=$(mktemp -d)
export scratch
node --input-type=module <<'JS'
import {writeFileSync} from "node:fs";
import {structureURL} from "./scripts/gis/review-interchange.mjs";
const u=structureURL();
u.searchParams.set("returnGeometry","true");
u.searchParams.set("outSR","6340");
const r=await fetch(u,{signal:AbortSignal.timeout(45000)});
if (!r.ok) throw Error("Caltrans HTTP " + r.status);
writeFileSync(process.env.scratch+"/markers.json", await r.text());
JS
base=https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/laz/geoid18
for f in 8610/20141204_SanDiegoQL1_307785.copc.laz 8611/20141125_SanDiegoQL2_305785.copc.laz
do
  curl --fail --max-time 120 --max-filesize 150000000 "$base/$f" -o "$scratch/${f#*/}"
done
python -m unittest discover -s scripts/gis -p test_review_deck_returns.py
python scripts/gis/review_deck_returns.py "$scratch/markers.json" "$scratch"
```

The four selected marker positions hashed to
`44c5a30a8c2de102e69eb4b9b05eb351022c4ed4d5dedadb481312adaf528d44`
for the December 10, 2026 review. A different hash calls for checking
changed marker positions and the matching tile footprints again.
The next survey step is to identify structure-specific station lines and
cross-sections using permissible geometry, verify that each sample follows
one continuous deck, and review post-survey changes before binding heights
to a lane or collider. Do not import this table into the road generator.

## Which road lines are near the markers?

Run `node scripts/gis/review-structure-roads.mjs --pilot`. It reads the same
Caltrans marker points and the existing bounded Roads_All pilot in EPSG:6340.
It calculates the shortest planar distance to each surveyed polyline part,
keeping separate road IDs, endpoints and levels. The 12 m radius is a
search setting. A road outside it still appears as the nearest candidate if
none are inside. The tool makes no direction or deck assignment.

| Structure | Nearest line in the queried road set | Horizontal distance | Records within 12 m |
| --- | --- | ---: | ---: |
| 57 0782L | SR-905 WB | 4.4 m | 1 |
| 57 0783F | SR-905 EB ON RA | 13.7 m | 0 |
| 57 0784L | SR-905 WB | 4.1 m | 3 |
| 57 0784R | SR-905 EB | 1.4 m | 1 |

These distances compare two datasets. They are not survey accuracy
estimates. In particular, Caltrans lists the facility of 57 0784R as
westbound, while the nearest road line carries an eastbound label.
The 57 0784L window has multiple plausible lines. Proximity cannot
select the owner in either case. Keep the lidar heights out of the
graph until the deck footprints and individual carriageways can be
identified independently.

[California Open Data](https://publish.data.ca.gov/dataset/state-highway-bridges)
lists Caltrans as the inventory publisher and the licence as Creative
Commons Attribution. This covers the inventory; it does not give reuse
rights for road lines or design plans. Review the
[SanGIS end-user notice](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf)
before any derived map release. It warns about precision at scales
finer than 1:24,000, sets attribution conditions and restricts presenting
modified data as an original SanGIS product. The comparison above is a
source review. It distributes neither geometry nor a licensed road map.
