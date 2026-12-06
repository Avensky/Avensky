# Driving Three Cities

From **Explore → Sandbox**, select **Three Cities · Downtown, West Ridge & Eastbank** in the map selector, choose **Continue**, and complete vehicle selection. Solo Sandbox starts in the eastbound lane beside West Ridge’s Library Square. In a shared world the red team starts there, while the blue team starts in the westbound lane beside Eastbank’s Works Plaza. Both lanes lead toward Downtown and the outer viaduct.

In Eastbank, follow Works Plaza’s boulevard east to the next intersection, turn north, and take the eastbound entrance to the P1 garage. The 42 m ramp descends to a floor at −5.94 m with 48 marked spaces. The plaza deck crosses overhead at the bottom. The ridge tunnel, Bay Bridge and North Gate underpass connect to the outer viaduct.

## Detail and editing

The installed layout contains 2,985 objects across 174 editing groups. Its 765 individual building placements use 31 distinct building designs and each has its own damage ID. Fifteen equipment and fixture placements use another nine designs. The reusable catalog includes all 46 building and prop designs, including six building designs available for additional placements. The exterior colliders cover the floor, walls and roof.

For the original textured models on this device, choose **Load detailed city models** while this map is selected and pick the American Cities ZIP or its extracted GLBs. This uses a regular file picker. Driving also works with the bundled building exteriors. To rearrange a block, select this map under **Explore → World Editor**, open the district and block, then select an individual placement. The Eastbank garage is under block **C3-D2 → Works Plaza · underground parking P1**.

## Verification

From the repository root, run the following checks with Node 24 and the frontend dependencies installed.

```sh
node scripts/sync-world-builder-map.mjs --check --preserve-extras
node --test frontend/tests/three-cities-drive.test.mjs
```

The road test constructs Rapier colliders from the installed map and registered model envelopes. It compares both wheel tracks to an independent road survey at intervals of up to six metres across 25 regional and district routes. It also samples both district spawns, 16 destinations, the entire open garage ramp, and the lower parking level. The test checks 8,920 vertical contacts, including the height and slope under each wheel. Steering, tire forces and frame rate require a driven playtest.

With the Rust toolchain installed, run `cargo test --release --locked --manifest-path avenlab-server/Cargo.toml three_cities` to check selected road contacts and the per-building damage IDs against the authoritative server loader.

The hosted World Builder placement workflow also starts a real staging-capable server, selects the stock map in solo Sandbox, and drives two BRZs at least 16 m from the opposite district spawns in a shared world. Each route reports elapsed server ticks, wall time, speed and distance seen by both clients. To run it locally, build the same release profile as staging and pass its absolute path to the fixture.

```sh
cargo build --release --locked --manifest-path avenlab-server/Cargo.toml
AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/release/avenlab-server" node --test deploy/staging-access/three-cities-drive.test.mjs
```
