# I-5 to Palm Avenue, lane 4922

Independent Validation, parent `52337de5af8088539db6e23aedfa538746f0de26`.
The validation fixture in `scripts/validation/palm-approach-clearance.test.mjs`
uses Road Integration's audit at `1fb33281b629a2b25ff16337b269f8e23d584900`
and the binational_practice navigation graph at `f786ff72879b2acc134aae3755ae703cfd0e4f34`.

All six feeder lanes explicitly connect to lane 4922. Projecting the displacement
from each feeder end to the ramp start onto the incoming horizontal unit vector
puts the start 10.96 m ahead of lanes 3624–3626 and 1.95 m behind lanes
10745–10747 (0.01 m tolerance). This measures lane centerline endpoints.
Physical pavement and vehicle clearance require separate measurements.

Two offline tests passed on Node 24. The matched synthetic sign record passed
for lane 3624. Substituting the opposite approach ID or a sibling lane's receipt
blocked it. A receipt matching lane 10745 still triggered the backward-entry
blocker. Road Integration owns classification and review of that approach
before assigning a public arrow. Independent Validation awaits the measured
placement evidence and effective room revision. The independent Coronado
native repeat still requires the replay trace and an authorized runner.

```sh
git fetch origin 1fb33281b629a2b25ff16337b269f8e23d584900 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/palm-approach-clearance.test.mjs
```
