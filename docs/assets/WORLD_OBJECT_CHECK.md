# World object inventory

Run `npm --prefix frontend ci`, then `node --test scripts/world-object-check.test.mjs` and `node scripts/world-object-check.mjs` from the repository root with Node 24. The workflow provides the same `world-objects.json` report as the world-object-inventory artifact.

The export covers the app item catalog, including garage bindings, source nodes, required files, optional texture paths, LOD references, collider role counts, finishes and scene kit members. Scene positions are template offsets in metres with Y up and yaw in degrees. They precede site snapping, waterline correction and placement. Two objects can share a file and still refer to different nodes or use different collision policies.

Use the logical ID and art ID together when joining a private inspection to an export. Compare the LOD digest and node before transferring measurements. A new digest requires another inspection. Never assign scale based on an object name. Keep original model files, material payloads, exact vendor meshes, placement drafts and working manifests private.

The catalog audit catches missing bindings and references. A listed dependency does not establish remote delivery. A collision count does not establish floor support or a clear doorway. Verify measured contacts, traversable space and device performance separately before a live placement.
