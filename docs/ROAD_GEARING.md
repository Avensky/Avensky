# Road gearing and engine sound

The server pins [avenlab-physics 0.1.7](https://github.com/Avensky/avenlab-physics/pull/9).
Each road model has a six-speed game calibration. The BRZ and FR-S share
one chassis. Factory wheel radius, redline and top speed set the final drive
once, before garage upgrades. The server estimates shaft RPM from forward
speed plus driven rotor slip, tire circumference, gear, final drive and range.
Launch slip, idle, shift response and the limiter bound the result. The tach
and engine voices use the same server RPM. Pedal load controls loudness and
filtering. The starter recording is still a single loop. There is no simulated
clutch pedal, free turbine or per-model recording bank.

## Trying a build

Use Garage → Upgrades, then enter a fresh practice or free-drive room.
Engine and chassis stages use the server part catalog and class limits.
Stock, Sport and Low are mutually exclusive. Sport shortens the shift torque
interruption by 45% and raises second through fifth ratios by 8/6/4/2%.
High-speed gearing divides final drive by 1 + 0.04 × stage, with the
catalog's launch force tradeoff. Low gives the Fortuner, Land Cruiser and
Sierra 1.8× reduction with a corresponding powered speed limit. Grip can
still cap wheel force. The sixth-gear RPM readout assumes no slip.

Builds are free device-local presets per car. Restore Stock clears all stages,
gearbox and ride settings. Export Build remains the editor mod-stage format.
The shifter and paddle preview is separate from the installed ratios.
Reconnecting retains the existing car. Matches ignore player tuning.
A future economy needs account ownership checks before paid parts ship.

## Regression drive

Compare the FR-S at a steady 72 km/h, a passing request and a climb. Check
for repeated shifts at constant demand. The automatic uses the forward
contact tangent, bounds grade influence at launch and downshifts under load.
Brake to rest facing uphill, release the brake and launch within 1.3 seconds.
Throttle or lost support releases the hold. On a 12% descent from 18 m/s,
the simulated car reached 18.56 m/s in Drive and 19.57 m/s in Neutral
after 115 ticks. Engine braking acts on the driven patches inside their
combined grip budget. It does not control descent speed by itself.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- frs_cruise road_assists frs_grade_cost garage_builds garage_ride road_jump_lab_brz_crosses --nocapture`
and `node --test tests/hero-hold-ui.test.mjs tests/vehicle-audio.test.mjs`
from the frontend directory for the client checks. Follow up on a phone
and controller with repeated hill launches, crest transitions, wet
switchbacks and listening comparisons at equal RPM under different loads.

## FR-S ramp measurements

With the same 12 m/s start, 45% throttle and two-second run, the new
shift schedule gives 17.720 m/s down a 10% grade, 15.563 m/s on level
pavement, 14.061 m/s up 10% and 12.479 m/s up 20%. These results replace
the older ramp measurements in the Harbor plan. All four wheels stayed
grounded. At 72 km/h the stock car settles at 2,854 RPM in fourth and
the stage-two final drive gives 2,642 RPM in fourth. At 35% pedal the
stock car shifts to third at 3,632 RPM when the forward tangent rises
from zero to 0.20.
