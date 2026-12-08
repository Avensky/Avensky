# Rook medieval bind-pose accessory contact review

**Review only, not a clearance certification or staging approval.** Linked to wardrobe issue #512 and private refit PRs #529 and #533.

The original approved GLBs and the first private candidate GLBs were compared directly in their shared authored Y-up mesh coordinate frame. Counts are candidate vertices whose closest **companion garment vertex** is less than 5 mm away. This is not exact triangle-to-triangle distance, signed penetration, or animated skeletal collision. Source and candidates were compared to the same original companion mesh. Private assets remain outside Git.

| Trial piece | Companion original | Original vertices < 5 mm | Trial vertices < 5 mm | Review |
| --- | --- | ---: | ---: | --- |
| Chevron flap bag | Chevron Outfit 01 | 0 | 0 | No added 5mm proximity signal |
| Chevron flap bag | Chevron hip belt | 18 | 0 | Improved source-level spacing |
| Chevron hip belt | Chevron Outfit 01 | 0 | 0 | No added 5mm proximity signal |
| Chevron gorget | Chevron Outfit 01 | 479 | 656 | **HOLD: close contact increased** |
| Vest 04 | Outfit 04 | 240 | 519 | **HOLD: close contact increased** |
| Vest 05 | Outfit 05 | 321 | 712 | **HOLD: close contact increased** |
| Drawstring pouch | Belt 01 | 4 | 4 | No added 5mm proximity signal |
| Satchel | Belt 02 | 24 | 20 | Reduced close contact count |
| Kaftan belt 01 | Kaftan 01 | 0 | 0 | No added 5mm proximity signal |
| Kaftan belt 02 | Kaftan 02 | 0 | 0 | No added 5mm proximity signal |

### Required response to these findings
1. **Do not release Vest 04 / Vest 05 / Chevron gorget trial GLBs.** They are visually narrower but produce substantially more vertices close to their own companion garments. Redesign their fit with per-surface clearance and pose review before any replacement; reducing width is not sufficient.
2. The **Chevron bag trial** may proceed to actor-specific motion testing because its bind-pose source-level proximity to the hip belt improved. No claim yet about thigh or coat movement.
3. Other accessory trial GLBs remain **unapproved**, even when their 5mm proximity count does not increase.
4. Check against the real Rook actor rig in walking, running, seated driving and BRZ boarding. Test neck, hair, shoulders, cuffs, rear waist, buttocks, hamstrings and lower hems; use triangle collision and visual frames, not only nearest-vertex distances.
5. Compare PBR appearance and ensure original source SHA-256 hashes, skin weights, UVs, joints, indices and normals remain intact.

The reproducible **source-safe** test is `review_medieval_contact.py`, checked by `test_review_medieval_contact.py` in CI. Usage for private files:

```sh
python scripts/characters/rook/review_medieval_contact.py \
  --original /private/vest-outfit-05.glb \
  --candidate /private/trials/vest-outfit-05.trial.glb \
  --companion /private/outfit-05.glb \
  --output /private/reports/vest05-contact.json
```

The per-piece JSON and CSV report are provided as private, conversation-local artifacts. Never commit the commercial GLBs to the public repository.
