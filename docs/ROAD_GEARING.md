# Road gearing and engine sound

The server pins [avenlab-physics 0.1.7](https://github.com/Avensky/avenlab-physics/pull/9).
Each road model has a six-speed game calibration. The BRZ and FR-S share
one chassis. Factory wheel radius, redline and top speed set the final drive
once, before garage upgrades. The server estimates shaft RPM from forward
speed plus driven rotor slip, tire circumference, gear, final drive and range.
Launch slip, idle, shift response and the limiter bound the result. The tach
and engine voices use the same server RPM. Pedal load controls loudness and
filtering. The idle recording remains one layer. The clutch is assisted.
There is no independent clutch axis, free turbine or per-model recording bank.

## Selecting a transmission

Road cars start in Automatic. In **Pause → Cockpit → Drive** choose **Manual**
to hold the current ratio. Leave Park first. Select a slot on the H gate,
tap the touch shifter, or use the [driving bindings](DRIVING_CONTROLS.md).
The selector layout preference only sets the appearance in Automatic.
A numbered tap in Automatic requests a temporary gear. D and switching
back to Automatic release the ratio to the automatic shift schedule.

In regional Free Drive, releasing the gas keeps the current forward gear
while the shaft turns in its normal working range. A progressive lift gets
a 180 ms allowance between pedal samples. A steady partial pedal resumes
the cruise schedule. Powered slides keep their existing shift timing.
Braking, low-speed downshifts and redline protection remain available.

The server checks forced forward ratios against both road speed and the
slipping axle, including the installed final drive and reduction. A request
above redline leaves the confirmed gear in place. Acknowledging the refused
request prevents a subsequent light, parking or menu command from replaying it.
On a manual forward engagement the server cuts positive throttle and eases it
back over the configured shift duration. Brake demand stays available.
The visual hand and pedal stroke follows confirmed gear changes independently
of packet timing. The animation does not generate a second driving input.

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

## Starter coupe audio

The local AE86, BRZ, FR-S and GT86 mix the existing recorded idle with two
synthesized steady four-cylinder loops at 2,400 and 4,800 reference RPM.
Above 1,050 RPM the idle fades to a background texture. Both loops follow
server RPM continuously. Pedal demand changes level and filtering. The blend
moves toward the brighter loop between 3,000 and 5,400 RPM. These loops
share one filter, volume control and spatial route. Each context caches
96 KB of mono PCM. Each local recorded engine adds two looping sources
and two gain nodes plus a gain for the idle. Remote voices are unchanged.
The garage acceleration take remains a one-shot. If idle decoding fails,
the existing procedural engine still covers the entire drive.

Run `node --test tests/vehicle-audio.test.mjs tests/garage-audio-continuity.test.mjs`
from frontend. Listen for steady pitch at constant RPM, a lower tone on
upshift and silence on mute. Compare the garage handoff on headphones
and phone speakers. The synthesized bands still need listening tests
against the private idle and eventual steady on-load and overrun recordings.
