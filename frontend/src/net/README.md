# Rust transport

rustSocket.ts validates and routes setup messages and snapshots and handles reconnect, ping, vehicle/service requests. inputSender.ts is the single bounded 60 Hz input writer with congestion checks.

## How to edit

Add a wire field in Rust and validate it here before stores consume it. The sender reads current input and debug flags from shared state. Keep one timer across reconnects. Gauges and panels read the resulting telemetry.

## Movement delivery before a driving frame

The driving screen publishes the newest queued movement snapshot in Fiber’s
pre-render callback. The socket’s animation-frame callback still handles a
paused canvas or a callback that runs before Fiber. The first callback to
publish invalidates the other. Receipt time, immediate lifecycle events,
interpolation and the server’s physics clock are unchanged.

Run `node --test tests/snapshot-delivery.test.mjs tests/network-snapshot-delivery.test.mjs`
from `frontend`. The replay uses a simulated WebSocket, a 9 ms input
acknowledgement and the game’s interpolator. When the first frame after a
stall occurs at 80 ms, the old callback order shows motion at 96 ms or
113 ms for frame intervals of 16 ms or 33 ms. The pre-render callback
shows motion on the 80 ms frame in both cases, with one publication per
packet burst. These are deterministic clock tests. They do not measure
phone rendering speed or diagnose a particular live connection.
