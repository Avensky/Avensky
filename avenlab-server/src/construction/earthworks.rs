use super::{APRON, PhysicsWorld};
use crate::hauling::{Bay, Claim, Delivery, Order};
use rapier3d::na::DMatrix;
use rapier3d::prelude::*;
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

pub(super) const BUCKET_CAPACITY: f32 = 0.55;
const MAX_SPILLS: usize = 16;
// Gameplay density. Only material actually in the bed counts toward axle load.
const SOIL_KG_PER_M3: f32 = 1200.;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Truck {
    position: [f32; 2],
    bed_center: f32,
    bed_width: f32,
    bed_length: f32,
    bed_floor: f32,
    bed_rim: f32,
    bed_pivot: [f32; 3],
    discharge: [f32; 3],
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

    fn install(&self, world: &mut PhysicsWorld) -> ColliderHandle {
        let half_width = self.bed_width / 2.;
        let half_length = self.bed_length / 2.;
        let half_wall = (self.bed_rim - self.bed_floor) / 2.;
        let rail_y = self.bed_floor + half_wall;
        let bed = self.bed_center;
        let pose = self.pose();
        let boxes = [
            (
                [0., self.bed_floor / 2. + 0.16, -0.1],
                [1.25, self.bed_floor / 2. - 0.16, 3.55],
            ),
            ([0., 2.05, 2.60], [1.24, 1.04, 0.91]),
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
        )
    }
}

#[derive(Deserialize)]
struct Pad {
    center: [f32; 2],
    size: [f32; 2],
    surface: f32,
}

impl Pad {
    fn contains(&self, point: Point<Real>) -> bool {
        (point.x - self.center[0]).abs() < self.size[0] / 2.
            && (point.z - self.center[1]).abs() < self.size[1] / 2.
    }

    fn install(&self, world: &mut PhysicsWorld) {
        world.colliders.insert(
            ColliderBuilder::cuboid(self.size[0] / 2., 0.20, self.size[1] / 2.)
                .translation(vector![self.center[0], self.surface - 0.20, self.center[1]])
                .collision_groups(InteractionGroups::new(
                    super::super::GROUP_GROUND,
                    Group::ALL,
                ))
                .friction(0.9)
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
    connector: Pad,
    yard: Pad,
    #[serde(rename = "dumpBay")]
    dump_bay: Pad,
    #[serde(rename = "bulkBay")]
    bulk_bay: Pad,
}

static LAYOUT: LazyLock<Layout> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../assets/staging-earthworks.json"))
        .expect("valid marina earthworks layout")
});

pub(super) fn excavator_spawn() -> (f32, f32) {
    let [x, z] = LAYOUT.excavator;
    (x, z)
}

pub(super) fn truck_spawn() -> (f32, f32) {
    let [x, z] = LAYOUT.truck.position;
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
    haul: HaulView,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct HaulView {
    driving: bool,
    bed_angle: f32,
    in_bay: bool,
    delivered: f32,
    bay: Bay,
    payable_liters: u32,
    payment_pending: bool,
}

#[derive(Clone, Copy, Debug, Serialize)]
struct Spill {
    x: f32,
    z: f32,
    y: f32,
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
    recipient: Recipient,
    impact_y: f32,
    loaded_for: Option<String>,
    delivery: Option<Delivery>,
}

#[derive(Copy, Clone, PartialEq)]
enum Recipient {
    Truck,
    Yard,
    Pile,
    Ground,
    Offsite,
}

#[derive(Clone, Debug, Serialize)]
struct FallingView {
    origin: [f32; 3],
    height: f32,
    volume: f32,
}

pub(super) struct Earthworks {
    pub(super) soil: ColliderHandle,
    pub(super) parked_truck: ColliderHandle,
    pub(super) truck_driving: bool,
    pub(super) bed_angle: f32,
    pub(super) in_bay: bool,
    delivered: f32,
    refill_pile: bool,
    heights: Vec<f32>,
    revision: u32,
    truck_load: f32,
    spills: Vec<Spill>,
    falling: Option<Falling>,
    claim: Option<Claim>,
    payable_load: f32,
    pending_delivery: Option<Delivery>,
}

impl Earthworks {
    pub(super) fn install(world: &mut PhysicsWorld) -> Self {
        let pile = &LAYOUT.pile;
        let heights = Self::starting_heights();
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
        let parked_truck = LAYOUT.truck.install(world);
        LAYOUT.connector.install(world);
        LAYOUT.yard.install(world);
        Self {
            soil,
            parked_truck,
            truck_driving: false,
            bed_angle: 0.,
            in_bay: false,
            delivered: 0.,
            refill_pile: false,
            heights,
            revision: 0,
            truck_load: 0.,
            spills: Vec::new(),
            falling: None,
            claim: None,
            payable_load: 0.,
            pending_delivery: None,
        }
    }

    pub(super) fn claimed_by_other(&self, player: &str) -> bool {
        self.claim
            .as_ref()
            .is_some_and(|claim| claim.player != player)
    }

    pub(super) fn claim(&mut self, claim: Claim) {
        if self
            .claim
            .as_ref()
            .is_none_or(|current| current.order.id != claim.order.id)
        {
            self.payable_load = 0.;
        }
        self.claim = Some(claim);
    }

    pub(super) fn reassign_claim(&mut self, previous: &str, player: &str) {
        if let Some(claim) = self.claim.as_mut().filter(|claim| claim.player == previous) {
            claim.player = player.into();
        }
    }

    pub(super) fn release_claim(&mut self, player: &str) {
        if self
            .claim
            .as_ref()
            .is_some_and(|claim| claim.player == player)
        {
            self.claim = None;
            self.payable_load = 0.;
        }
    }

    pub(super) fn pending_delivery(&self) -> Option<&Delivery> {
        self.pending_delivery.as_ref()
    }

    pub(super) fn delivery_committing(&self, order: &str) -> bool {
        self.pending_delivery
            .as_ref()
            .is_some_and(|drop| drop.order == order)
            || self
                .falling
                .as_ref()
                .and_then(|drop| drop.delivery.as_ref())
                .is_some_and(|drop| drop.order == order)
    }

    pub(super) fn acknowledge(&mut self, drop: &Delivery, active: Option<Order>) {
        if self.pending_delivery.as_ref() != Some(drop) {
            return;
        }
        self.pending_delivery = None;
        if let Some(claim) = self
            .claim
            .as_mut()
            .filter(|claim| claim.order.id == drop.order)
        {
            if let Some(order) = active {
                claim.order = order;
            } else {
                self.claim = None;
                self.payable_load = 0.;
            }
        }
    }

    fn bay(&self) -> Bay {
        self.claim
            .as_ref()
            .map_or(Bay::Main, |claim| claim.order.bay)
    }

    fn bay_pad(&self) -> &Pad {
        match self.bay() {
            Bay::Main => &LAYOUT.dump_bay,
            Bay::Bulk => &LAYOUT.bulk_bay,
        }
    }

    fn starting_heights() -> Vec<f32> {
        let pile = &LAYOUT.pile;
        let middle = (pile.grid - 1) as f32 / 2.;
        (0..pile.grid * pile.grid)
            .map(|index| {
                let x = (index % pile.grid) as f32 - middle;
                let z = (index / pile.grid) as f32 - middle;
                let profile = (1. - (x * x * 0.90 + z * z * 1.10).sqrt() / 3.65).max(0.);
                profile * (1.27 + 0.08 * (x + z).sin())
            })
            .collect()
    }

    pub(super) fn open_next_load(&mut self, colliders: &mut ColliderSet) {
        if self.refill_pile && self.truck_load == 0. && self.falling.is_none() {
            self.heights = Self::starting_heights();
            self.refill_pile = false;
            self.revision = self.revision.wrapping_add(1);
            self.sync_soil(colliders);
        }
    }

    pub(super) fn driving(&mut self, driving: bool, colliders: &mut ColliderSet) {
        self.truck_driving = driving;
        self.bed_angle = 0.;
        self.in_bay = false;
        colliders[self.parked_truck].set_enabled(!driving);
    }

    pub(super) fn soil_mass(&self) -> f32 {
        self.truck_load * SOIL_KG_PER_M3
    }

    pub(super) fn soil_properties(&self, chassis_y: f32) -> MassProperties {
        let bed = &LAYOUT.truck;
        let depth = self.truck_load / (bed.bed_width * bed.bed_length);
        let half = vector![bed.bed_width, depth, bed.bed_length] * 0.5;
        let center = vector![0., bed.bed_floor + half.y, bed.bed_center];
        let pivot = Vector::from(bed.bed_pivot);
        // Positive tilt lifts the front of the bed about the rear hinge.
        let mut pose = Isometry::new(pivot, -Vector::x() * self.bed_angle);
        pose.translation.vector += pose.rotation * (center - pivot);
        pose.translation.y -= chassis_y;
        MassProperties::from_cuboid(SOIL_KG_PER_M3, half).transform_by(&pose)
    }

    pub(super) fn incoming_truck_load(&self) -> bool {
        self.falling
            .as_ref()
            .is_some_and(|drop| drop.recipient == Recipient::Truck)
    }

    pub(super) fn truck_discharge(&mut self, bed_to_world: Isometry<Real>) -> Point<Real> {
        let exit = bed_to_world * Point::from(LAYOUT.truck.discharge);
        let bay = self.bay_pad();
        self.in_bay = bay.contains(exit) && (exit.y - bay.surface).abs() < 3.;
        exit
    }

    pub(super) fn tip_truck(&mut self, outlet: Point<Real>, ground_y: f32) {
        if self.truck_load <= 0. || self.falling.is_some() || self.pending_delivery.is_some() {
            return;
        }
        let volume = std::mem::take(&mut self.truck_load);
        let liters = (1000. * std::mem::take(&mut self.payable_load).min(volume)).round() as u32;
        let (recipient, surface) = if self.in_bay {
            (Recipient::Yard, self.bay_pad().surface)
        } else {
            (Recipient::Offsite, ground_y)
        };
        self.start_drop(outlet, volume, recipient, surface);
        if recipient == Recipient::Yard && liters > 0 {
            let delivery = self.claim.as_ref().and_then(|claim| claim.delivery(liters));
            self.falling
                .as_mut()
                .expect("truck drop just started")
                .delivery = delivery;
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
                && tip.y <= spill.y + 0.52 * spill.radius()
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
        let (recipient, surface) = if above_bed && !self.truck_driving {
            (
                Recipient::Truck,
                APRON + truck.bed_floor + self.truck_load / (truck.bed_width * truck.bed_length),
            )
        } else {
            let height = LAYOUT.pile.triangle_height(&self.heights, origin);
            let recipient = if height > 0. {
                Recipient::Pile
            } else {
                Recipient::Ground
            };
            (recipient, APRON + height)
        };
        self.start_drop(origin, std::mem::take(volume), recipient, surface);
    }

    fn start_drop(&mut self, origin: Point<Real>, volume: f32, recipient: Recipient, surface: f32) {
        self.falling = Some(Falling {
            origin,
            height: origin.y,
            speed: 0.,
            volume,
            recipient,
            impact_y: surface,
            loaded_for: if recipient == Recipient::Truck {
                self.claim.as_ref().map(|claim| claim.order.id.clone())
            } else {
                None
            },
            delivery: None,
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
        if drop.recipient == Recipient::Yard {
            self.delivered += drop.volume;
            self.refill_pile = true;
            if let Some(delivery) = drop.delivery {
                self.pending_delivery = Some(delivery);
            }
            self.spill(drop.origin.x, drop.origin.z, drop.impact_y, drop.volume);
            return Some("Load delivered at the aggregate yard.");
        }
        if drop.recipient == Recipient::Truck {
            let loaded = drop
                .volume
                .min((truck.capacity() - self.truck_load).max(0.));
            self.truck_load = (self.truck_load + loaded).min(truck.capacity());
            if drop.loaded_for.as_ref().is_some_and(|tag| {
                self.claim
                    .as_ref()
                    .is_some_and(|claim| &claim.order.id == tag)
            }) {
                self.payable_load += loaded;
            }
            let remainder = drop.volume - loaded;
            if remainder > 0.00001 {
                self.spill(
                    truck.position[0] + truck.bed_center,
                    truck.position[1] + truck.bed_width / 2. + 0.7,
                    APRON,
                    remainder,
                );
                return Some("Truck full. Extra dirt spilled beside it.");
            }
            return Some("Dirt loaded into the truck.");
        }
        let (x, z) = (drop.origin.x, drop.origin.z);
        if drop.recipient == Recipient::Pile {
            self.return_to_pile(drop.volume);
        } else {
            self.spill(x, z, drop.impact_y, drop.volume);
        }
        Some(if drop.recipient == Recipient::Offsite {
            self.refill_pile = true;
            "Load tipped outside the assigned unloading bay."
        } else {
            "Dirt spilled. Center the bucket above the truck bed before dumping."
        })
    }

    fn spill(&mut self, x: f32, z: f32, y: f32, volume: f32) {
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
            self.spills.push(Spill { x, z, y, volume });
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
            haul: HaulView {
                driving: self.truck_driving,
                bed_angle: self.bed_angle,
                in_bay: self.in_bay,
                delivered: self.delivered,
                bay: self.bay(),
                payable_liters: (1000. * self.payable_load).round() as u32,
                payment_pending: self.pending_delivery.is_some(),
            },
        }
    }
}
