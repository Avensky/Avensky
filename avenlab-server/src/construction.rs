//! The saved staging marina owns these training loads and equipment poses.
use super::PhysicsWorld;
use crate::hauling::{Claim, Delivery, Order};
use rapier3d::parry::query::ShapeCastOptions;
use rapier3d::prelude::*;
use serde::Serialize;

#[path = "construction/earthworks.rs"]
mod earthworks;
use earthworks::{BUCKET_CAPACITY, Earthworks};

pub(crate) const FORKLIFT: &str = "stage-forklift";
pub(crate) const EXCAVATOR: &str = "stage-zbl-excavator";
pub(crate) const TATRA: &str = "stage-tatra-815";

const RAISE: u16 = 1 << 6;
const LOWER: u16 = 1 << 7;
const RETRACT: u16 = 1 << 8;
const EXTEND: u16 = 1 << 9;
const CURL: u16 = 1 << 10;
const DUMP: u16 = 1 << 11;
const GRIP: u16 = 1 << 12;
const SWING_LEFT: u16 = 1 << 13;
const SWING_RIGHT: u16 = 1 << 14;
const COMMANDS: u16 =
    RAISE | LOWER | RETRACT | EXTEND | CURL | DUMP | GRIP | SWING_LEFT | SWING_RIGHT;
const APRON: f32 = 0.12;
const LIFT_MAX: f32 = 1.72;
const FORK_Y: f32 = 0.07 - 1.42;
const PAYLOAD: [f32; 3] = [0.58, 0.52, 0.49];
const DUMP_ANGLE: f32 = -0.25;

#[derive(Clone, Copy, Eq, PartialEq)]
enum Machine {
    Forklift,
    Excavator,
    Tatra,
}

impl Machine {
    fn from_id(id: &str) -> Option<Self> {
        match id {
            FORKLIFT => Some(Self::Forklift),
            EXCAVATOR => Some(Self::Excavator),
            TATRA => Some(Self::Tatra),
            _ => None,
        }
    }

    fn id(self) -> &'static str {
        match self {
            Self::Forklift => FORKLIFT,
            Self::Excavator => EXCAVATOR,
            Self::Tatra => TATRA,
        }
    }
}

pub(crate) fn is_construction_vehicle(id: &str) -> bool {
    Machine::from_id(id).is_some()
}

struct Cargo {
    body: RigidBodyHandle,
    collider: ColliderHandle,
}

struct Load {
    index: usize,
    offset: Isometry<Real>,
}

#[derive(Clone, Copy, Default, PartialEq)]
struct ExcavatorPose {
    boom: f32,
    stick: f32,
    bucket: f32,
    swing: f32,
}

struct Equipment {
    machine: Machine,
    body: RigidBodyHandle,
    lift: f32,
    excavator: ExcavatorPose,
    bucket_soil: f32,
    commands: Option<u16>,
    grip_held: bool,
    load: Option<Load>,
    status: &'static str,
}

impl Equipment {
    // Only accepted motion moves the payload. Empty forks and beds are free.
    fn load_pose(&self, soil: &Earthworks) -> Option<f32> {
        match self.machine {
            Machine::Forklift if self.load.is_some() => Some(self.lift),
            Machine::Tatra if soil.soil_mass() > 0. => Some(soil.bed_angle),
            _ => None,
        }
    }
}

pub(crate) struct Site {
    cargo: Vec<Cargo>,
    equipment: Option<Equipment>,
    earthworks: Earthworks,
}

#[derive(Clone, Debug, Serialize)]
pub struct CargoPose {
    id: usize,
    position: [f32; 3],
    rotation: [f32; 4],
}

#[derive(Clone, Debug, Serialize)]
pub struct EquipmentPose {
    vehicle: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    player: Option<String>,
    lift: f32,
    boom: f32,
    stick: f32,
    bucket: f32,
    swing: f32,
    #[serde(rename = "bucketSoil")]
    bucket_soil: f32,
    #[serde(rename = "dumpAligned")]
    dump_aligned: bool,
    loaded: bool,
    status: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub struct View {
    cargo: Vec<CargoPose>,
    equipment: Option<EquipmentPose>,
    earthworks: earthworks::View,
}

fn cargo_groups() -> InteractionGroups {
    // Pallets collide with the yard and vehicles. Vehicle tire rays already
    // ignore chassis-group shapes, including these small movable obstacles.
    super::vehicle_collision_groups(false)
}

fn axis(mask: u16, positive: u16, negative: u16) -> f32 {
    i32::from(mask & positive != 0) as f32 - i32::from(mask & negative != 0) as f32
}

impl PhysicsWorld {
    // Unlike bucket or bed soil, a pallet is a second body whose swept
    // path is outside the chassis clearance check used for righting.
    pub(crate) fn holding_construction_pallet(&self, body: RigidBodyHandle) -> bool {
        self.construction
            .as_ref()
            .and_then(|site| site.equipment.as_ref())
            .is_some_and(|tool| tool.body == body && tool.load.is_some())
    }

    pub(crate) fn hauling_operator(&self, player: &str) -> bool {
        self.construction
            .as_ref()
            .and_then(|site| site.equipment.as_ref())
            .is_some_and(|tool| {
                matches!(tool.machine, Machine::Excavator | Machine::Tatra)
                    && self
                        .body_to_player
                        .get(&tool.body)
                        .is_some_and(|owner| owner == player)
            })
    }

    pub(crate) fn check_construction_claim(
        &self,
        player: &str,
        vehicle: &str,
    ) -> Result<(), String> {
        if is_construction_vehicle(vehicle)
            && self
                .construction
                .as_ref()
                .is_some_and(|site| site.earthworks.claimed_by_other(player))
        {
            return Err(
                "Another driver is using the shared loading bay. Try again when it clears.".into(),
            );
        }
        Ok(())
    }

    pub(crate) fn claim_haul(&mut self, claim: Claim) {
        if self.hauling_operator(&claim.player)
            && let Some(site) = &mut self.construction
            && !site.earthworks.claimed_by_other(&claim.player)
        {
            site.earthworks.claim(claim);
        }
    }

    pub(crate) fn release_haul(&mut self, player: &str) {
        if let Some(site) = &mut self.construction {
            site.earthworks.release_claim(player);
        }
    }

    pub(crate) fn reassign_haul(&mut self, previous: &str, player: &str) {
        if let Some(site) = &mut self.construction {
            site.earthworks.reassign_claim(previous, player);
        }
    }

    pub(crate) fn pending_haul_delivery(&self) -> Option<&Delivery> {
        self.construction.as_ref()?.earthworks.pending_delivery()
    }

    pub(crate) fn haul_delivery_committing(&self, order: &str) -> bool {
        self.construction
            .as_ref()
            .is_some_and(|site| site.earthworks.delivery_committing(order))
    }

    pub(crate) fn acknowledge_haul(&mut self, delivery: &Delivery, active: Option<Order>) {
        if let Some(site) = &mut self.construction {
            site.earthworks.acknowledge(delivery, active);
        }
    }

    pub(super) fn construction_replaced_collider(&self, vehicle: &str) -> Option<ColliderHandle> {
        self.construction
            .as_ref()
            .filter(|_| vehicle == TATRA)
            .map(|site| site.earthworks.parked_truck)
    }

    pub(crate) fn install_construction_yard(&mut self) {
        if self.construction.is_some() {
            return;
        }
        let cargo = [(-411.35, -294.), (-406.5, -299.), (-404.5, -292.)]
            .into_iter()
            .map(|(x, z)| {
                let position = vector![x, APRON + PAYLOAD[1] + 0.02, z];
                let body = self.bodies.insert(
                    RigidBodyBuilder::dynamic()
                        .translation(position)
                        .rotation(Vector::y() * std::f32::consts::FRAC_PI_2)
                        .linear_damping(1.4)
                        .angular_damping(2.5)
                        .ccd_enabled(true)
                        .build(),
                );
                let collider = self.colliders.insert_with_parent(
                    ColliderBuilder::cuboid(PAYLOAD[0], PAYLOAD[1], PAYLOAD[2])
                        .collision_groups(cargo_groups())
                        .mass(180.)
                        .friction(1.0)
                        .build(),
                    body,
                    &mut self.bodies,
                );
                Cargo { body, collider }
            })
            .collect();
        let earthworks = Earthworks::install(self);
        self.construction = Some(Site {
            cargo,
            equipment: None,
            earthworks,
        });
        self.synchronize_queries();
    }

    pub(super) fn construction_spawn_pose(
        &self,
        id: &str,
        handle: RigidBodyHandle,
        config: crate::vehicle_state::VehicleConfig,
    ) -> Option<Result<(Isometry<Real>, Real), String>> {
        let site = self.construction.as_ref()?;
        let machine = Machine::from_id(id)?;
        let (x, z) = match machine {
            Machine::Forklift => (-415., -294.),
            Machine::Excavator => earthworks::excavator_spawn(),
            Machine::Tatra => earthworks::truck_spawn(),
        };
        let taking_truck = machine == Machine::Tatra;
        if taking_truck && site.earthworks.incoming_truck_load() {
            return Some(Err(
                "Wait for the dirt to land before taking the truck.".into()
            ));
        }
        let ignored = self.construction_replaced_collider(id);
        let offsets: &[f32] = if taking_truck { &[0.] } else { &[0., -3., 3.] };
        let pose = offsets.iter().find_map(|offset| {
            let pose = Isometry::new(
                vector![x, config.spawn_height(APRON), z + offset],
                vector![0., std::f32::consts::FRAC_PI_2, 0.],
            );
            (self.vehicle_pose_clear_at(handle, config, pose, ignored)
                && self.vehicle_recovery_support_at(config, pose, APRON, ignored))
            .then_some((pose, APRON))
        });
        Some(
            pose.ok_or_else(|| {
                "The construction bay is occupied. Clear the bay and try again.".into()
            }),
        )
    }

    pub(super) fn select_construction_machine(&mut self, id: &str, body: RigidBodyHandle) {
        let machine = Machine::from_id(id);
        let previous = self
            .construction
            .as_ref()
            .and_then(|site| site.equipment.as_ref());
        let released_body = previous
            .filter(|tool| machine.is_some() || tool.body == body)
            .map(|tool| tool.body);
        if let Some(previous) = released_body {
            self.release_construction_machine(previous);
        }
        if let (Some(site), Some(machine)) = (&mut self.construction, machine) {
            if machine == Machine::Tatra {
                site.earthworks.driving(true, &mut self.colliders);
            } else if machine == Machine::Excavator {
                site.earthworks.open_next_load(&mut self.colliders);
            }
            site.equipment = Some(Equipment {
                machine,
                body,
                lift: 0.,
                excavator: ExcavatorPose::default(),
                bucket_soil: 0.,
                commands: None,
                grip_held: false,
                load: None,
                status: "",
            });
            if machine == Machine::Tatra && site.earthworks.soil_mass() > 0. {
                self.sync_construction_load(true);
            }
        }
    }

    pub(crate) fn release_construction_machine(&mut self, body: RigidBodyHandle) {
        let Some(site) = &mut self.construction else {
            return;
        };
        if site.equipment.as_ref().is_none_or(|tool| tool.body != body) {
            return;
        }
        let tool = site
            .equipment
            .take()
            .expect("selected construction equipment");
        if tool.machine == Machine::Tatra {
            site.earthworks.driving(false, &mut self.colliders);
        }
        if tool.bucket_soil > 0. {
            site.earthworks.return_to_pile(tool.bucket_soil);
            site.earthworks.sync_soil(&mut self.colliders);
        }
        let loaded = tool.load_pose(&site.earthworks).is_some();
        if let Some(load) = tool.load {
            Self::drop_construction_load(
                &mut self.bodies,
                &mut self.colliders,
                &site.cargo[load.index],
            );
        }
        if loaded {
            self.set_construction_load(body, None);
        }
    }

    pub(super) fn reset_construction_machine(&mut self, body: RigidBodyHandle) {
        let machine = self
            .construction
            .as_ref()
            .and_then(|site| site.equipment.as_ref())
            .filter(|tool| tool.body == body)
            .map(|tool| tool.machine);
        if let Some(machine) = machine {
            self.select_construction_machine(machine.id(), body);
        }
    }

    pub(super) fn construction_input(&mut self, body: RigidBodyHandle, mask: u16) {
        if let Some(tool) = self
            .construction
            .as_mut()
            .and_then(|site| site.equipment.as_mut())
            && tool.body == body
        {
            tool.commands = Some(mask & COMMANDS);
        }
    }

    fn drop_construction_load(
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        cargo: &Cargo,
    ) {
        let body = &mut bodies[cargo.body];
        body.set_body_type(RigidBodyType::Dynamic, true);
        body.set_linvel(Vector::zeros(), true);
        body.set_angvel(Vector::zeros(), true);
        colliders[cargo.collider].set_collision_groups(cargo_groups());
    }

    fn set_construction_load(&mut self, handle: RigidBodyHandle, load: Option<MassProperties>) {
        let Some(driver) = self
            .body_to_player
            .get(&handle)
            .and_then(|id| self.vehicles.get(id))
        else {
            return;
        };
        // Rebuild from the active chassis, never from the last loaded inertia.
        // A transfer may already have reused this handle for a different vehicle.
        let base = driver.config.delivery_mass(driver.delivery_pallet);
        let body = &mut self.bodies[handle];
        body.set_additional_mass_properties(load.map_or(base, |cargo| base + cargo), true);
        body.recompute_mass_properties_from_colliders(&self.colliders);
    }

    fn sync_construction_load(&mut self, moved: bool) {
        let Some(site) = &self.construction else {
            return;
        };
        let Some(tool) = &site.equipment else { return };
        let kg = match tool.machine {
            Machine::Forklift => tool.load.as_ref().map_or(0., |load| {
                self.colliders[site.cargo[load.index].collider].mass()
            }),
            Machine::Tatra => site.earthworks.soil_mass(),
            Machine::Excavator => return,
        };
        if kg == 0. {
            if moved {
                self.set_construction_load(tool.body, None);
            }
            return;
        }
        let Some(driver) = self
            .body_to_player
            .get(&tool.body)
            .and_then(|id| self.vehicles.get(id))
        else {
            return;
        };
        // Reapply after a chassis rebuild, but avoid waking a stationary load.
        let base_kg = if driver.delivery_pallet {
            driver.config.delivery_mass(true).mass()
        } else {
            driver.config.mass
        };
        if !moved && (self.bodies[tool.body].mass() - base_kg - kg).abs() < 0.02 {
            return;
        }
        let payload = if let Some(load) = &tool.load {
            let local = Isometry::translation(0., tool.lift, 0.) * load.offset;
            self.colliders[site.cargo[load.index].collider]
                .mass_properties()
                .transform_by(&local)
        } else {
            site.earthworks
                .soil_properties(driver.config.nominal_chassis_y(0.))
        };
        self.set_construction_load(tool.body, Some(payload));
    }

    pub(super) fn advance_construction(&mut self, dt: f32) {
        let Some(mut site) = self.construction.take() else {
            return;
        };
        let revision = site.earthworks.revision();
        let mut moved = false;
        let drop_status = site.earthworks.step(dt);
        if let Some(mut tool) = site.equipment.take() {
            let command = tool.commands.take();
            if command.is_none()
                && let Some(id) = self.body_to_player.get(&tool.body)
                && let Some(vehicle) = self.vehicles.get_mut(id)
            {
                vehicle.throttle = 0.;
                vehicle.steer = 0.;
                vehicle.brake = 1.;
            }
            let mask = command.unwrap_or(0);
            if let Some(status) = drop_status.filter(|_| tool.machine != Machine::Forklift) {
                tool.status = status;
            }
            let before = tool.load_pose(&site.earthworks);
            match tool.machine {
                Machine::Forklift => self.advance_forklift(&site.cargo, &mut tool, mask, dt),
                Machine::Excavator => {
                    self.advance_excavator(&mut site.earthworks, &mut tool, mask, dt)
                }
                Machine::Tatra => self.advance_tatra(&mut site.earthworks, &mut tool, mask, dt),
            }
            moved = before != tool.load_pose(&site.earthworks);
            site.equipment = Some(tool);
        }
        if site.earthworks.revision() != revision {
            site.earthworks.sync_soil(&mut self.colliders);
        }
        self.construction = Some(site);
        self.sync_construction_load(moved);
    }

    fn advance_tatra(
        &mut self,
        earthworks: &mut Earthworks,
        tool: &mut Equipment,
        mask: u16,
        dt: f32,
    ) {
        let body = &self.bodies[tool.body];
        let Some(id) = self.body_to_player.get(&tool.body) else {
            return;
        };
        let Some(vehicle) = self.vehicles.get_mut(id) else {
            return;
        };
        let ground_pose =
            *body.position() * Isometry::translation(0., -vehicle.config.spawn_height(0.), 0.);
        let outlet = earthworks.truck_discharge(ground_pose);
        let mut input = axis(mask, RAISE, LOWER);
        if input > 0. && earthworks.pending_delivery().is_some() {
            tool.status = "Recording the last delivery.";
            input = 0.;
        } else if input > 0. && body.linvel().norm() > 0.55 {
            tool.status = "Stop before raising the dump bed.";
            input = 0.;
        }
        let previous = earthworks.bed_angle;
        earthworks.bed_angle = (previous + input * 0.53 * dt).clamp(0., 0.78);
        if earthworks.bed_angle > 0.035 {
            vehicle.throttle = 0.;
            vehicle.brake = 1.;
        }
        if input < 0. || (input > 0. && previous == 0.) {
            tool.status = "";
        }
        if previous < 0.55 && earthworks.bed_angle >= 0.55 {
            let ground_y = self
                .query_pipeline
                .cast_ray(
                    &self.bodies,
                    &self.colliders,
                    &Ray::new(outlet, -Vector::y()),
                    12.,
                    true,
                    QueryFilter::only_fixed().exclude_collider(earthworks.parked_truck),
                )
                .map_or(APRON, |(_, travel)| outlet.y - travel);
            earthworks.tip_truck(outlet, ground_y);
        }
    }

    fn advance_excavator(&self, soil: &mut Earthworks, tool: &mut Equipment, mask: u16, dt: f32) {
        let old = tool.excavator;
        let next = ExcavatorPose {
            boom: (old.boom + axis(mask, RAISE, LOWER) * 0.5 * dt).clamp(-0.16, 0.72),
            stick: (old.stick + axis(mask, RETRACT, EXTEND) * 0.7 * dt).clamp(-0.55, 0.6),
            bucket: (old.bucket + axis(mask, CURL, DUMP) * 0.95 * dt).clamp(-0.85, 1.05),
            swing: (old.swing + axis(mask, SWING_RIGHT, SWING_LEFT) * 0.72 * dt).clamp(-1.35, 1.35),
        };
        if next == old {
            return;
        }
        let body = self.bodies[tool.body].position();
        let from = bucket_pose(old, body);
        let to = bucket_pose(next, body);
        // Only the loose pile permits the cutting edge to enter. The pavement
        // and parked truck still catch the edge and heel of the bucket.
        let clearance = bucket_clearance(&to, self, soil.soil);
        if clearance < 0.03 && clearance < bucket_clearance(&from, self, soil.soil) {
            return;
        }
        tool.excavator = next;
        let lip = cutting_edge(&to);
        if next.bucket > old.bucket {
            let amount = soil.scoop(lip, (BUCKET_CAPACITY - tool.bucket_soil).min(2.8 * dt));
            if amount > 0. {
                tool.bucket_soil += amount;
                tool.status = "";
            }
        }
        if old.bucket > DUMP_ANGLE && next.bucket <= DUMP_ANGLE {
            soil.dump(lip, &mut tool.bucket_soil);
        }
    }

    fn advance_forklift(&mut self, cargo: &[Cargo], tool: &mut Equipment, mask: u16, dt: f32) {
        let truck = &self.bodies[tool.body];
        let pose = *truck.position();
        let slow = truck.linvel().norm() < 0.8;
        let grip = mask & GRIP != 0;
        if grip && !tool.grip_held {
            if !slow {
                tool.status = "Stop before handling cargo.";
            } else if let Some(load) = tool.load.take() {
                Self::drop_construction_load(
                    &mut self.bodies,
                    &mut self.colliders,
                    &cargo[load.index],
                );
                tool.status = "Cargo released.";
            } else {
                self.grab_construction_load(cargo, tool, pose);
            }
        }
        tool.grip_held = grip;

        let lift = (tool.lift + axis(mask, RAISE, LOWER) * 0.9 * dt).clamp(0., LIFT_MAX);
        if let Some(load) = &tool.load {
            let pallet = &cargo[load.index];
            let target = pose * Isometry::translation(0., lift, 0.) * load.offset;
            // The held pallet is kinematic. Sweep its conservative envelope
            // separately to avoid pushing the carrier or tunneling into a wall.
            let shape = Cuboid::new(Vector::from(PAYLOAD) - Vector::repeat(0.025));
            let old = *self.bodies[pallet.body].position();
            let delta = target.translation.vector - old.translation.vector;
            let filter = QueryFilter::default()
                .exclude_rigid_body(tool.body)
                .exclude_collider(pallet.collider);
            let occupied = self
                .query_pipeline
                .intersection_with_shape(&self.bodies, &self.colliders, &target, &shape, filter)
                .is_some()
                || (delta.norm_squared() > 0.000001
                    && self
                        .query_pipeline
                        .cast_shape(
                            &self.bodies,
                            &self.colliders,
                            &old,
                            &delta,
                            &shape,
                            ShapeCastOptions::with_max_time_of_impact(1.),
                            filter,
                        )
                        .is_some());
            if occupied {
                self.bodies[tool.body].set_linvel(Vector::zeros(), true);
                tool.status = "Cargo blocked. Back away or raise the forks.";
                return;
            }
            // Set position, not next pose, because this runs at the outer
            // tick and the carrier uses two physics substeps.
            self.bodies[pallet.body].set_position(target, true);
            tool.status = "";
        }
        tool.lift = lift;
    }

    fn grab_construction_load(
        &mut self,
        cargo: &[Cargo],
        tool: &mut Equipment,
        pose: Isometry<Real>,
    ) {
        let mut candidates = cargo.iter().enumerate().filter_map(|(index, cargo)| {
            let body = &self.bodies[cargo.body];
            let local = pose.inverse_transform_point(&Point::from(*body.translation()));
            let difference = local - point![-0.10, FORK_Y + tool.lift + PAYLOAD[1], 1.47];
            // Keep lift sockets close to the two fork blades and allow approach
            // from either end of the pallets. Sideways grabs do not engage.
            let parallel = (pose.rotation * Vector::z())
                .dot(&(body.rotation() * Vector::z()))
                .abs()
                > 0.90;
            ((difference.x.abs() < 0.44 && difference.z.abs() < 0.50 && difference.y.abs() < 0.24)
                && parallel
                && body.linvel().norm() < 0.7)
                .then_some((difference.norm_squared(), index))
        });
        let closest = candidates
            .next()
            .map(|first| candidates.fold(first, |a, b| if a.0 <= b.0 { a } else { b }));
        let Some((_, index)) = closest else {
            tool.status = "Slide the lowered forks under a pallet, then grip.";
            return;
        };
        let pallet = &cargo[index];
        let body = &mut self.bodies[pallet.body];
        let mut offset = pose.inverse() * *body.position();
        offset.translation.y -= tool.lift;
        body.set_body_type(RigidBodyType::KinematicPositionBased, true);
        body.set_next_kinematic_position(*body.position());
        self.colliders[pallet.collider].set_collision_groups(InteractionGroups::none());
        tool.load = Some(Load { index, offset });
        tool.status = "";
    }

    pub(crate) fn construction_view(&self) -> Option<View> {
        let site = self.construction.as_ref()?;
        let cargo = site
            .cargo
            .iter()
            .enumerate()
            .map(|(id, cargo)| {
                let body = &self.bodies[cargo.body];
                let p = body.translation();
                let q = body.rotation();
                CargoPose {
                    id,
                    position: [p.x, p.y, p.z],
                    rotation: [q.i, q.j, q.k, q.w],
                }
            })
            .collect();
        let equipment = site.equipment.as_ref().map(|tool| EquipmentPose {
            vehicle: tool.machine.id(),
            player: self.body_to_player.get(&tool.body).cloned(),
            lift: tool.lift,
            boom: tool.excavator.boom,
            stick: tool.excavator.stick,
            bucket: tool.excavator.bucket,
            swing: tool.excavator.swing,
            bucket_soil: tool.bucket_soil,
            dump_aligned: tool.machine == Machine::Excavator
                && earthworks::over_truck(cutting_edge(&bucket_pose(
                    ExcavatorPose {
                        bucket: DUMP_ANGLE,
                        ..tool.excavator
                    },
                    self.bodies[tool.body].position(),
                ))),
            loaded: tool.load.is_some(),
            status: tool.status,
        });
        Some(View {
            cargo,
            equipment,
            earthworks: site.earthworks.view(),
        })
    }
}

// Pivots measured from the exported joints in the rig's +Z convention.
fn bucket_pose(pose: ExcavatorPose, body: &Isometry<Real>) -> Isometry<Real> {
    let ExcavatorPose {
        boom,
        stick,
        bucket,
        swing,
    } = pose;
    let turn = |a| Rotation::from_axis_angle(&Vector::x_axis(), a);
    let from_boom = vector![0.0759, 2.05246 - 1.88, -0.08029];
    let to_stick = vector![0., 2.55883, 5.78714];
    let to_bucket = vector![0., -3.05325, -0.09127];
    let hinge = from_boom + turn(-boom) * (to_stick + turn(stick) * to_bucket);
    let turret = Rotation::from_axis_angle(&Vector::y_axis(), swing);
    body * Isometry::from_parts(
        (turret * hinge).into(),
        turret * turn(-boom + stick + bucket),
    )
}

fn cutting_edge(pose: &Isometry<Real>) -> Point<Real> {
    pose * point![0., -1.02, 1.54]
}

fn bucket_clearance(bucket: &Isometry<Real>, world: &PhysicsWorld, soil: ColliderHandle) -> f32 {
    [
        point![-0.66, -1.02, 1.54],
        point![0.59, -1.02, 1.54],
        point![0., -0.95, 0.63],
    ]
    .into_iter()
    .map(|lip| {
        let tip = bucket * lip;
        let ray = Ray::new(tip + Vector::y() * 0.9, -Vector::y());
        world
            .query_pipeline
            .cast_ray(
                &world.bodies,
                &world.colliders,
                &ray,
                1.8,
                false,
                QueryFilter::only_fixed().exclude_collider(soil),
            )
            .map_or(1.0, |(_, travel)| travel - 0.9)
    })
    .fold(f32::INFINITY, f32::min)
}

#[cfg(test)]
#[path = "construction/payload_test.rs"]
mod payload_test;
