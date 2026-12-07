use super::{APRON, PhysicsWorld};
use rapier3d::na::DMatrix;
use rapier3d::prelude::*;
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

pub(super) const BUCKET_CAPACITY: f32 = 0.55;
const MAX_SPILLS: usize = 16;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Truck {
    position: [f32; 2],
    bed_center: f32,
    bed_width: f32,
    bed_length: f32,
    bed_floor: f32,
    bed_rim: f32,
}

impl Truck {
    fn pose(&self) -> Isometry<Real> {
        Isometry::new(
            vector![self.position[0], APRON, self.position[1]],
            Vector::y() * std::f32::consts::FRAC_PI_2,
        )
    }

    fn over_bed(&self, position: Point<Real>) -> bool {
        let local = self.pose().inverse_transform_point(&position);
        local.x.abs() < self.bed_width / 2. - 0.07
            && (local.z - self.bed_center).abs() < self.bed_length / 2. - 0.07
    }

    fn capacity(&self) -> f32 {
        self.bed_width * self.bed_length * (self.bed_rim - self.bed_floor) * 0.89
    }

    fn install(&self, world: &mut PhysicsWorld) {
        let half_width = self.bed_width / 2.;
        let half_length = self.bed_length / 2.;
        let half_wall = (self.bed_rim - self.bed_floor) / 2.;
        let rail_y = self.bed_floor + half_wall;
        let bed = self.bed_center;
        let pose = self.pose();
        let boxes = [
            (
                [0., self.bed_floor / 2. + 0.14, 0.],
                [half_width + 0.12, self.bed_floor / 2. - 0.14, 2.7],
            ),
            ([0., 1.53, 0.76], [half_width, 0.58, 0.68]),
            (
                [-half_width - 0.06, rail_y, bed],
                [0.06, half_wall, half_length + 0.12],
            ),
            (
                [half_width + 0.06, rail_y, bed],
                [0.06, half_wall, half_length + 0.12],
            ),
            (
                [0., rail_y, bed - half_length - 0.06],
                [half_width, half_wall, 0.06],
            ),
            (
                [0., rail_y, bed + half_length + 0.06],
                [half_width, half_wall, 0.06],
            ),
        ];
        world.colliders.insert(
            ColliderBuilder::compound(
                boxes
                    .into_iter()
                    .map(|([x, y, z], [w, h, l])| {
                        (Isometry::translation(x, y, z), SharedShape::cuboid(w, h, l))
                    })
                    .collect(),
            )
            .position(pose)
            .collision_groups(InteractionGroups::new(
                super::cargo_groups().memberships,
                Group::ALL,
            ))
            .build(),
        );
    }
}

#[derive(Deserialize)]
struct Pile {
    center: [f32; 2],
    grid: usize,
    spacing: f32,
}

impl Pile {
    fn span(&self) -> f32 {
        (self.grid - 1) as f32 * self.spacing
    }

    fn coords(&self, point: Point<Real>) -> (f32, f32) {
        let [x, z] = self.center;
        let half = self.span() / 2.;
        (
            (point.x - x + half) / self.spacing,
            (point.z - z + half) / self.spacing,
        )
    }

    fn triangle_height(&self, heights: &[f32], point: Point<Real>) -> f32 {
        let (x, z) = self.coords(point);
        let last = self.grid - 1;
        if x < 0. || z < 0. || x >= last as f32 || z >= last as f32 {
            return 0.;
        }
        let (col, row) = (x as usize, z as usize);
        let (dx, dz) = (x.fract(), z.fract());
        let a = heights[row * self.grid + col];
        let b = heights[row * self.grid + col + 1];
        let c = heights[(row + 1) * self.grid + col];
        let d = heights[(row + 1) * self.grid + col + 1];
        if dx + dz <= 1. {
            a * (1. - dx - dz) + b * dx + c * dz
        } else {
            b * (1. - dz) + c * (1. - dx) + d * (dx + dz - 1.)
        }
    }
}

#[derive(Deserialize)]
struct Layout {
    excavator: [f32; 2],
    pile: Pile,
    truck: Truck,
}

static LAYOUT: LazyLock<Layout> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../assets/staging-earthworks.json"))
        .expect("valid marina earthworks layout")
});

pub(super) fn excavator_spawn() -> (f32, f32) {
    let [x, z] = LAYOUT.excavator;
    (x, z)
}

pub(super) fn over_truck(point: Point<Real>) -> bool {
    LAYOUT.truck.over_bed(point) && point.y >= APRON + LAYOUT.truck.bed_rim
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    heights: Vec<u16>,
    revision: u32,
    truck_load: f32,
    truck_capacity: f32,
    spills: Vec<Spill>,
    falling: Option<FallingView>,
}

#[derive(Clone, Copy, Debug, Serialize)]
struct Spill {
    x: f32,
    z: f32,
    volume: f32,
}

impl Spill {
    fn radius(self) -> f32 {
        0.9 * self.volume.cbrt()
    }
}

struct Falling {
    origin: Point<Real>,
    height: f32,
    speed: f32,
    volume: f32,
    truck: bool,
    impact_y: f32,
}

#[derive(Clone, Debug, Serialize)]
struct FallingView {
    origin: [f32; 3],
    height: f32,
    volume: f32,
}

pub(super) struct Earthworks {
    pub(super) soil: ColliderHandle,
    heights: Vec<f32>,
    revision: u32,
    truck_load: f32,
    spills: Vec<Spill>,
    falling: Option<Falling>,
}

impl Earthworks {
    pub(super) fn install(world: &mut PhysicsWorld) -> Self {
        let pile = &LAYOUT.pile;
        let middle = (pile.grid - 1) as f32 / 2.;
        let heights = (0..pile.grid * pile.grid)
            .map(|index| {
                let x = (index % pile.grid) as f32 - middle;
                let z = (index / pile.grid) as f32 - middle;
                let profile = (1. - (x * x * 0.90 + z * z * 1.10).sqrt() / 3.65).max(0.);
                profile * (1.27 + 0.08 * (x + z).sin())
            })
            .collect::<Vec<_>>();
        let soil = world.colliders.insert(
            ColliderBuilder::new(Self::shape(&heights))
                .translation(vector![pile.center[0], APRON + 0.008, pile.center[1]])
                .collision_groups(InteractionGroups::new(
                    super::super::GROUP_GROUND,
                    Group::ALL,
                ))
                .friction(0.9)
                .build(),
        );
        LAYOUT.truck.install(world);
        Self {
            soil,
            heights,
            revision: 0,
            truck_load: 0.,
            spills: Vec::new(),
            falling: None,
        }
    }

    fn shape(heights: &[f32]) -> SharedShape {
        let pile = &LAYOUT.pile;
        SharedShape::heightfield(
            DMatrix::from_fn(pile.grid, pile.grid, |row, col| {
                heights[row * pile.grid + col]
            }),
            vector![pile.span(), 1., pile.span()],
        )
    }

    pub(super) fn sync_soil(&self, colliders: &mut ColliderSet) {
        colliders[self.soil].set_shape(Self::shape(&self.heights));
    }

    pub(super) fn scoop(&mut self, tip: Point<Real>, limit: f32) -> f32 {
        if limit <= 0. || tip.y < APRON {
            return 0.;
        }
        let pile = &LAYOUT.pile;
        let height = pile.triangle_height(&self.heights, tip);
        if height > 0.035 && tip.y <= APRON + height + 0.035 {
            let (x, z) = pile.coords(tip);
            let cell_area = pile.spacing.powi(2);
            let mut removed = 0.;
            for (index, entry) in self.heights.iter_mut().enumerate() {
                let dx = (index % pile.grid) as f32 - x;
                let dz = (index / pile.grid) as f32 - z;
                let weight = (1. - (dx * dx + dz * dz) / 5.76).max(0.);
                let amount = (limit * weight / 8.)
                    .min(*entry * cell_area)
                    .min(limit - removed);
                *entry -= amount / cell_area;
                removed += amount;
            }
            if removed > 0. {
                self.revision = self.revision.wrapping_add(1);
            }
            return removed;
        }
        let spill = self.spills.iter_mut().find(|spill| {
            (tip.x - spill.x).hypot(tip.z - spill.z) < spill.radius()
                && tip.y <= APRON + 0.52 * spill.radius()
        });
        if let Some(spill) = spill {
            let removed = limit.min(spill.volume);
            spill.volume -= removed;
            self.spills.retain(|spill| spill.volume > 0.);
            return removed;
        }
        0.
    }

    pub(super) fn return_to_pile(&mut self, volume: f32) {
        if volume <= 0. {
            return;
        }
        let pile = &LAYOUT.pile;
        let middle = pile.grid / 2;
        for z in middle - 1..=middle + 1 {
            for x in middle - 1..=middle + 1 {
                self.heights[z * pile.grid + x] += volume / (9. * pile.spacing.powi(2));
            }
        }
        self.revision = self.revision.wrapping_add(1);
    }

    pub(super) fn dump(&mut self, origin: Point<Real>, volume: &mut f32) {
        if *volume <= 0. || self.falling.is_some() {
            return;
        }
        let truck = &LAYOUT.truck;
        let above_bed = over_truck(origin);
        let impact_y = if above_bed {
            APRON + truck.bed_floor + self.truck_load / (truck.bed_width * truck.bed_length)
        } else {
            APRON + LAYOUT.pile.triangle_height(&self.heights, origin)
        };
        self.falling = Some(Falling {
            origin,
            height: origin.y,
            speed: 0.,
            volume: std::mem::take(volume),
            truck: above_bed,
            impact_y,
        });
    }

    pub(super) fn step(&mut self, dt: f32) -> Option<&'static str> {
        let drop = self.falling.as_mut()?;
        drop.speed += 9.81 * dt;
        drop.height -= drop.speed * dt;
        if drop.height > drop.impact_y {
            return None;
        }
        let drop = self.falling.take().expect("active soil drop");
        let truck = &LAYOUT.truck;
        if drop.truck {
            let loaded = drop
                .volume
                .min((truck.capacity() - self.truck_load).max(0.));
            self.truck_load = (self.truck_load + loaded).min(truck.capacity());
            let remainder = drop.volume - loaded;
            if remainder > 0.00001 {
                self.spill(
                    truck.position[0] + truck.bed_center,
                    truck.position[1] + truck.bed_width / 2. + 0.7,
                    remainder,
                );
                return Some("Truck full. Extra dirt spilled beside it.");
            }
            return Some("Dirt loaded into the truck.");
        }
        let (x, z) = (drop.origin.x, drop.origin.z);
        if drop.impact_y > APRON {
            self.return_to_pile(drop.volume);
        } else {
            self.spill(x, z, drop.volume);
        }
        Some("Dirt spilled. Center the bucket above the truck bed before dumping.")
    }

    fn spill(&mut self, x: f32, z: f32, volume: f32) {
        let full = self.spills.len() >= MAX_SPILLS;
        let nearest = self
            .spills
            .iter_mut()
            .map(|spill| ((x - spill.x).hypot(z - spill.z), spill))
            .min_by(|(a, _), (b, _)| a.total_cmp(b));
        if let Some((distance, spill)) = nearest
            && (distance < 0.75 || full)
        {
            spill.volume += volume;
        } else {
            self.spills.push(Spill { x, z, volume });
        }
    }

    pub(super) fn revision(&self) -> u32 {
        self.revision
    }

    pub(super) fn view(&self) -> View {
        View {
            heights: self
                .heights
                .iter()
                .map(|h| (h * 1000.).round() as u16)
                .collect(),
            revision: self.revision,
            truck_load: self.truck_load,
            truck_capacity: LAYOUT.truck.capacity(),
            spills: self.spills.clone(),
            falling: self.falling.as_ref().map(|drop| FallingView {
                origin: [drop.origin.x, drop.origin.y, drop.origin.z],
                height: drop.height,
                volume: drop.volume,
            }),
        }
    }
}
