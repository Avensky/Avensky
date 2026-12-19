# Outward pavement reach on the 4291 → 3608 return

The independent cross-section reader found that rows **33 through 67 inclusive**
exceed a 3% mean descent from edge 1 of the inactive taper to the first boundary
of solid receiver `bi-i5-1-0`. It measured 49 rows through the terminal row 81.
The 3% comparison uses the fit envelope from the return study. It applies to a
hypothetical lateral connection along each sampled section. The authored taper
does not include this connection.

| Row | Taper lift over receiver (m) | Outward run on receiver (m) | Mean grade to boundary |
| ---: | ---: | ---: | ---: |
| 33 | 0.37735 | 2.95629 | −12.86518% |
| 67 | 0.10156 | 3.35032 | −3.03143% |
| 68 | 0.08944 | 3.35030 | −2.66954% |
| 81 | 0.00000 | 3.35009 | approximately 0% |

**Inputs.** Road tooling `4cc87116fff6cf5a1321de18706d28502c982a1a`,
`binational_practice` source `e5538aceb9724de52be45b7444d93a65ec425bff`,
taper triangles SHA-256 `0a253bd7abd0edbcaf4975922f34c68d3b107595a639b229a149948613f281e1`.
The reader checks the emitted triangle digest, reads the pinned navigation and
collision blobs, resolves the receiver via lane 3608, extracts its exterior
edges and intersects each outward section with the nearest boundary. It
computes the elevation there by interpolation along that boundary. The
producer's summary values are excluded from the calculation.

**Reproduce with Node 24.** With the pinned world commit available in both
checkouts, run the first command from the pinned road-tool checkout. Run the
remaining commands from the validation checkout.

```sh
node frontend/scripts/i5-sr905-return-taper.mjs > /tmp/i5-taper.json
node --test scripts/validation/i5-return-{lateral-section,corner-support,axle-heights,directional-grade}.test.mjs
node scripts/validation/i5-return-lateral-section.mjs /tmp/i5-taper.json
node scripts/validation/i5-return-lateral-section.mjs /tmp/i5-taper.json --require-3pct
```

**Checkpoint.** On validation parent `e9fb56b3de4265192ce9a24a23919c5ac8e2d190`,
the new reader, its synthetic regression tests and this document are the three
changed files. All eight focused tests passed. The last command exited 1 for
the 35 listed sections. This result measures source geometry. Road Integration
owns the lateral refit, including the transition between rows 67 and 68.
Independent Validation can repeat the profile once the replacement geometry
digest is pinned. Original-input Coronado replay, native wheel contact and
effective-room acceptance remain open.
