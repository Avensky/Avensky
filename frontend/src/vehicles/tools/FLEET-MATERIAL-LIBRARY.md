# Avensky reusable fleet surfaces v1

The material library owns immutable role presets and shared procedural roughness tiles. The existing neutral wheel and lamp repair paths use it without replacing any authored texture, changing geometry, or altering a vehicle URL. Other presets and the rubber micrograin tile are available for explicit future material selectors, not automatically applied to imported assets.

- Use the original OneDrive source as the quality master. Keep optimized GLBs and derived image payloads private in S3; commit only recipes, manifests and code.
- Preserve material slot identity, UV transforms, sampler state, alpha mode, color space and texture role. An encoded-image SHA-256 match is a storage candidate, not permission to replace a Three.js texture that has different sampling or color-space semantics.
- Share immutable texture objects only where role and sampling are compatible. A vehicle owns its material clones, not the process-wide shared textures. Retain existing wheel geometry and procedural tread treatment.
- Full-detail cockpit and near-view surfaces are the quality reference. Lower LODs may use inexpensive scalar materials where visual checks permit; do not regenerate near/far models from a source that loses geometry or transparency.
- Before changing imports, audit image dimensions, roles and encoded SHA-256; inspect normal, roughness, clear coat, paint, rim, glass and lettering under the same lighting at near and driving distances.
- Reclaim embedded duplicate image bytes only in a new derived, checksum-addressed export. Verify material bindings, GLB validity, and staging and local hydration before retiring the old representation. Never purge Git history or the source archive as part of this process.

The v1 alloy tile preserves the existing 64×64 recipe; the optional 128×128 mipmapped rubber tile is an original, non-directional roughness micrograin, not a tire tread or normal map. No new texture is applied to the original fleet automatically.
