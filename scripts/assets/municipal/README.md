# Aerial fire engine and street sweeper

The [Tevy Fire Engine](https://tevy.dev/models/fire-engine) and [Mint Street Sweeper Truck](https://mint.gg/free-3d-models/street-sweeper-truck) are published under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Both are separate chassis. The existing Fire Marshal SUV and waste collection trucks keep their current jobs.

Run `RUNNER_TEMP="$(mktemp -d)" bash scripts/assets/municipal/build.sh` from a clean Linux x64 checkout with Node 24 and Python 3.12. The build installs locked frontend dependencies, checks both input files against the reviewed digests, and validates both exports with the staging uploader. Any source change or output mismatch stops the batch. Keep the originals and the converted models out of Git.

The pull request runs the build without cloud credentials. A qualifying push to main reruns the build, writes only the two approved immutable objects using the established staging role, and compares each full readback to the validated file. See the publisher job summary for the byte counts and digest keys. The pending manifest is outside the live fleet. Register the matching entries only after both readbacks pass.

## Model checks

The origin is at ground height, with +Z forward and negative X on the left. The fire engine retains its six hubs, four doors, four stabilizer feet, two lift rams and three telescoping sections. Its front steps and bumper clear the steered tires. The four wheels on the sweeper rotate about X, while the two brushes rotate about their own Y axes. Its 2 m sweeping width is an estimate. The donor's cab has opaque windows and no modeled interior.

Before enabling driving, check the asset receipts, fit the colliders and wheel contacts, exercise an occupied departure, and verify the retraction interlocks in the staging world. A successful upload alone makes no change to admissions or equipment state.
