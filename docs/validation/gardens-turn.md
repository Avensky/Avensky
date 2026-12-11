# Gardens to the inner viaduct

Validation parent `d71e975359800ef026019bd512df5f9719a5e15d`.
The course uses the same [supported approach](gardens-braking.md) as the
braking test. It follows the lower-Z incoming lane onto the lower-Z
outgoing lane and continues 8 m along ring-0. It is 44.538 m long.
The 14 waypoints and their incoming and outgoing deck quads match with
ring-1 open and with ring-1 closed in GPS. The source document is
unchanged. A missing ring-1 collider or missing destination deck fails
the fixture.

Run `node --test scripts/validation/gardens-turn-course.test.mjs`.
The shared lane pilot recognizes both the stationary start and the far
finish. This is a route construction test only. It cannot establish
vehicle contact along the turn.

The preceding braking replay repeated all four stop measurements on
validation parent `e7598eb2`. The inbound static control again had
54 four-wheel, 20 three-wheel and 16 two-wheel poses out of 90 on turn 3
after removing ring-0. This outbound course exercises the separate
ring-1 closure. Check road, direction and closure ID when comparing them.

Next, run the server BRZ with observed poses feeding the shared lane
pilot, then replay the same inputs with ring-1 removed. Record the first
wheel loss, station and nearby fixed collider, separately from GPS reachability.
