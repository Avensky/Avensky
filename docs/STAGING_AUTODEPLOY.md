# Rapid private staging updates

**Staging is a password-protected internal alpha/test lab, not a production release.** Every push or merge to `main` triggers GitHub Actions to build the frontend and deploy the matching Rust staging server when inputs have changed. The staging receiver accepts the catalog bundled by that build, switches the frontend symlink after the Rust health check, and does **not** require a new verified S3 manifest, root-side per-release approval, or an S3 download/ETag review.

**Private assets remain private.** The existing authenticated Caddy route serves `/__staging-assets/<release-id>/<logical-path>`. The gateway reads only asset URLs in a deployed staging bundle's catalog; it gets matching digest-keyed objects from private Lightsail S3 (with fallback to the existing storage layouts). Missing/unavailable models yield an asset 404/502, **not a blocked website deploy**. Existing manually verified releases and active sessions remain served. Commercial models are still not added to public GitHub or included in the frontend archive.

**One-time host update:** The existing staging SSH key is restricted to the old root-owned receiver, so GitHub cannot install its replacement. The script `deploy/staging-assets/bootstrap-auto-activate.sh` now installs the fast-path receiver and gateway **once**, backs up old binaries, configures gateway access to the existing staging releases directory, verifies that the original release still responds, and rolls back if the gateway doesn't recover. After that, future merges require no per-release terminal commands. The default staging root is `/srv/avensky-staging/frontend`; if installed elsewhere, pass its actual path as the third argument. Production is unchanged.

**Asset policy:** staging accepts test-only and incomplete candidate assets. It does not require purchasing a commercial license or manually approving each new catalog entry to deploy code. Missing/clipping/slow assets are expected outcomes of the test cycle. The original creator's terms still determine what private evaluation and limited browser access are permitted. See [Asset clearance](ASSET_CLEARANCE.md). Company-size or indie license eligibility is checked against the actual source terms only when needed for the intended use. Never automatically promote experimental assets to the separately approved production release.

**What is still checked:** Vite build compilation, catalog path/hash shape, bundle-to-commit consistency, separate staging WebSocket health on a Rust update, and atomic previous-site rollback. The publisher also checks that the new catalog serves the garage, Vesper’s portrait, and the mobile starter dress through the private gateway before it restarts the game or replaces the current site. Staging does not require full private S3 hash/ETag verification or a manual release-ID whitelist. Production retains explicit approval, staged-receipt checks, and its own release workflow.

## Timing staging updates

Measure from the PR merge timestamp to the matching commit in the host's
`Published staging` log. Exclude superseded runs. For a server rebuild, record
the dependency and application steps separately from the full deployment.

| Run | Server dependency build | Server application build | Merge to host |
| --- | ---: | ---: | ---: |
| [491](https://github.com/Avensky/Avensky/actions/runs/48469489921/job/148891871345) | 199.4 s | 148.9 s | 11m 50s |
| [493](https://github.com/Avensky/Avensky/actions/runs/48473432894/job/148905509447) | Cached | 155.0 s | 9m 22s |
| [494](https://github.com/Avensky/Avensky/actions/runs/48481607316) | Unchanged | Unchanged | 2m 16s |
| [496](https://github.com/Avensky/Avensky/actions/runs/48483583897) | Unchanged | Unchanged | 109.8 s |
| [498](https://github.com/Avensky/Avensky/actions/runs/48485649774) | Cached | 163.4 s | 313.2 s |
| [499](https://github.com/Avensky/Avensky/actions/runs/48486386071) | Unchanged | Unchanged | 108.9 s |
| [500](https://github.com/Avensky/Avensky/actions/runs/48486658968) | Cached | 147.1 s | 306.5 s |
| [501](https://github.com/Avensky/Avensky/actions/runs/48487390054) | Unchanged | Unchanged | 92.6 s |

### Rust staging image

Runs 498 and 500 built the same server sources on the staging host. Transfer
and queue times vary independently of compilation. The Docker recipe passes
optimization level 1 only to the application binary and keeps the dependencies
at release settings. The locked dependency layer, single codegen unit and
normal Cargo release profile stay intact. Build the image with
`--build-arg SERVER_OPT_LEVEL=3` to compare with full optimization.

The [same-runner comparison](https://github.com/Avensky/Avensky/actions/runs/48485181068)
used the staging archive and two three-player rooms for 600 ticks on Harbor.
The application compiled in 98.6 s at level 1 and 114.1 s at level 3. Wall
time per tick at the 95th percentile increased from 2.80 ms to 2.87 ms.
Neither run exceeded the 60 Hz budget. The headless test covers physics and
snapshot serialization. Measure networked gameplay and client frame times
separately. The image comparison runs only for Dockerfile or benchmark
workflow PRs.

### Frontend releases

The staging TypeScript job uses incremental metadata and waits for both
smoke suites and the compiler. Each failure blocks publication. To measure a
warm build, check for both the TypeScript and React cache restores. Check the
host's session preservation message and the receipt for the same SHA.

The isolated publisher retrieves a single ZIP by the build's artifact ID.
Up to six byte ranges share the download. If the endpoint ignores ranges,
the publisher takes the full response. If the ranges fail, it retries one
complete download. The SHA-256 from the upload step and the single expected
ZIP member are mandatory on every path. The regional receipt and branch tip
must still match before the SSH transfer.

## React compiler cache

The staging build on main sets `AVENSKY_REACT_CACHE` to a temporary runner
directory. It stores the React plugin's compiled code and source maps for
plain TypeScript modules under the public `frontend/src` tree. Keep private
inputs and generated releases outside that cache. All other build modes
continue through the original plugin.

Each lookup checks the module path and source, Node runtime, Babel environment,
dependency lockfile, Vite configuration and cache implementation. A missing or
damaged entry runs Babel again. A compiler error fails the build. Vite still
applies the current release settings and builds the complete module graph.
Check the `React transforms` log for actual reuse. A partial Actions cache
restore can supply unchanged modules when editing one file. To diagnose a
suspected stale transform, unset the variable and compare both snapshots from
the same revision, checkout path and staging settings with `diff -qr`.

## Open tabs across frontend updates

The atomic site switch used to remove the old release's hashed `/assets/` URLs
from the served tree. A tab opened before that switch could still display the
garage, then fail when it first requested a lazy module such as
`driveIntoOpenWorld`. Keeping old release directories on disk did not keep their
URLs reachable through the `current` site.

The staging build now runs `deploy/frontend/retain_assets.py` before packaging.
It copies the original hashed frontend assets from up to **three actually
published releases** into the new bundle. This includes sibling JS chunks, CSS
and bundled dependencies at their original URLs. Each release carries an
original-only `frontend-assets.json` inventory; inherited chunks are excluded
from that inventory so later builds do not renew an unlimited history. A
publication receipt distinguishes a real deployment from a successful workflow
that skipped a superseded commit. Older runs must contain the receiver's exact
successful publication line.

Retention is bounded: 128 MiB of inherited assets, the latest 20 successful main
runs, a 180-second history lookup budget with per-command timeouts, and the
workflow's seven-day artifact lifetime. Missing or corrupt history produces a
warning and less coverage. Path traversal, symlinks, GLBs and private payloads
are rejected; an immutable URL collision fails the build. The current build's
HTML, catalogs and public unversioned files always remain its own. This prevention
travels in the ordinary frontend archive and requires no receiver replacement.

### Faster release history checks

The staging build caches up to 20 original asset inventories by GitHub artifact ID
outside the release directory. Each inventory lists hashed URLs, byte counts and
SHA-256 digests. The build first verifies the successful main run, unexpired
artifact and publication receipt or legacy publish log. It then checks the
inventory against the current bundle, already retained files and remaining
receiver limits. Matching files need no copy. If the entire release cannot fit,
the search continues with older candidates.

On a cache miss, an invalid inventory, a possible URL conflict or a need for
additional files, the build reads the published archive and checks its actual
contents before copying anything. The cache never supplies file bytes. New
uploads are indexed before publication, but an unpublished artifact cannot
qualify for retention.

TypeScript and the frontend and access tests run on a separate runner. They
must pass along with receiver checks and regional delivery before publication.
While Vite builds, the staging job verifies receipts in batches of four.
Each batch finishes before selection resumes in newest-first order. The job
can also fill up to eight missing inventories with three download workers.
Any successful download stays in this job's temporary directory for reuse.
Selection still runs newest first after the fresh snapshot passes validation.

On run [493](https://github.com/Avensky/Avensky/actions/runs/48473432894),
history alone took 192 seconds for seven inventory hits and six archive reads.
Measure the full delay from merge to the receiver's `Published staging` line
for the same commit. Use `Staging frontend ready` for build and overlap times
and `Staging history` for the final planner's hits and archive reads. A hit
can include an inventory filled during this run. Compare releases with an
unchanged game server separately from server rebuilds. Reproduce output parity with
`python3 deploy/frontend/test_retain_assets.py -k warm_plan`. The fixture reads
four archives cold and only the one with missing files warm. Both runs retain
the same three releases and produce identical bytes.

For a failed world-entry module request, the client presents **Reload game** as
an explicit recovery action. It does not reload automatically or claim that
every network failure proves a new deployment. Garage entry preserves the
chosen career/car, bounds the code-loading wait and fences canceled or late
attempts. Normal world-admission failures retain their ordinary retry path.
Very old tabs and temporary network failures can still require that recovery.
