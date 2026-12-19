# Loft Interior 13 host assignments

Planning review: December 12, 2026 (America/Los_Angeles). Source catalog snapshot:
`f378be1f1cfec1f882e5052c2dd353e16c881935`.

The owner's **Downtown-Plans.pdf** contains 43 proposed building-use assignments.
It labels `DT-B04-02` as Lofts on page 8, but does not identify or fit the purchased
Loft Interior 13 module. The separate private **Avensky-Loft-Host-Review.pdf** and
**Avensky-Loft-Host-Study.zip** contain a newer Corner Hotel facade-conversion
pilot. This register reconciles those studies without changing an installed world.

The full module needs approximately **25.46 × 10.01 m** in plan and **6.83 m**
outside height including its subfloor. Its mezzanine floor is **3.30 m** above
the ground-floor surface. Gross building bounds are not clear room dimensions;
building height is not available ceiling height.

## Whole-module candidates

| Priority | Building / existing model ID | Gross X × Z envelope (m) | Evidence and next work |
| --- | --- | --- | --- |
| 1 | Corner Hotel / `tricities-corneroffice` | 32.00 × 31.11 | Private measured facade-conversion pilot. Finish common circulation, second exit, converted-host collision and runtime traversal before installing it. |
| 2 | Glass-fronted Tower / `tricities-retailtower` | 22.30 × 29.14 | Prior backup. Survey a two-level void, support, facade openings and common access. |
| 3 | Storefront Tower / `tricities-tower` | 28.36 × 19.80 | New gross-envelope candidate. Test a loft above retained retail after locating floors, columns, core and windows. |
| 4 | Midblock Offices / `tricities-office` | 16.20 × 31.01 | New gross-envelope candidate. Test a deep live/work unit with a separate common route. |
| 5 | Game Station / `tricities-arcade` | 22.00 × 28.88 | Prior backup. Resolve the entertainment program and actual two-level interior before conversion. |

The Corner Hotel pilot uses a finished floor 7.205 m above street and aligns six
real loft window openings with its street facade. Its local review derivative
replaces conflicting facade portions and retains the loft arches. Two lifts,
two stairs, common corridors and a basement garage remain reservations rather
than finished navigable building components. That derivative is not the current
runtime building asset, and the original host collider cannot be treated as a
validated collider for the modified facade.

All other rows are gross-envelope screening. The rectangles can contain a
rotated module in plan, but do not establish slab/column clearance, headroom,
window alignment, structure or an accessible entrance. Do not shrink the module
arbitrarily or copy it across floors based on those bounds.

## Downtown assignments and furniture reuse

| Plan record | PDF page | Proposed treatment | Remaining identity / fit gate |
| --- | --- | --- | --- |
| `DT-B04-02` | 8 | Investigate the building already assigned a Lofts program. | `B4_Building2` is only a name cross-reference. Map and measure the detached geometry; preserve exterior galleries and escape routes. |
| `DT-B01-07` | 5 | Reuse selected living/dining pieces in the existing apartment study. | `Building7` does not establish a specific measured unit. Preserve the shared stair and fit each room. |
| `DT-B05-06` | 9 | Compact single-level studio variant using selected pieces. | Resolve `B5_Building6` to its actual room geometry and preserve circulation. |
| `DT-B06-03` | 10 | Independently fitted studio furnishing variant. | Resolve `B6_Building3`, supported floor and door/window positions. |

The original kit has 19 movable furniture placements backed by 13 distinct
furniture resources. The fixed kitchen, mezzanine, stairs and fixed fittings are
part of the shell. Separate and fit that fixed kitchen before offering it as an
independent furniture kit. The current shared furniture metadata is described in
[the app item catalog](../ITEM_CATALOG.md).

## Placement and acceptance

Each accepted host needs an exact model revision and placement transform,
supported finished floor, facade openings, shared access, room-specific furniture
transforms and matching collision. Save/reload, collision contacts, stair travel,
shared-client state and physical-device performance are independent acceptance
checks. The 48-detail-placement loft limit is not a budget for 48 complete lofts.

The [JSON register](loft-host-assignments.json) preserves all nine assignments and
their evidence stage. It is intentionally outside active world layouts. Private
model delivery remains gated by exact object byte counts and full SHA-256
readbacks before the pending loft release is registered.

## Source records

- Owner-supplied **Downtown-Plans.pdf**, pages 5, 8, 9 and 10; SHA-256
  `448cec30877e2f53d206d0697baebbc0ed8a3176c7c2ccb1e4f8b0b8eddb2201`.
- Private **Avensky-Loft-Host-Review.pdf**, pages 1 and 5, and
  **Avensky-Loft-Host-Study.zip**; archive SHA-256
  `813941c2e482b5a6544c8db258e1e87ca4fdb63d3ba6944bd0c607392c56d1ee`.
- [Current Three Cities source-safe model catalog](../../avenlab-server/src/assets/models/tricity-buildings.json).
- [Loft conversion specification and measured collision limits](LOFT_INTERIOR_13.md).

No commercial model, texture, drawing or private download URL is stored in this
register.
