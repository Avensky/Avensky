//! The saved staging marina owns these training loads and equipment poses.
use super::PhysicsWorld;
use rapier3d::parry::query::ShapeCastOptions;
use rapier3d::prelude::*;
use serde::Serialize;

pub(crate) const FORKLIFT: &str = "stage-forklift";
pub(crate) const EXCAVATOR: &str = "stage-zbl-excavator";

const RAISE: u16 = 1 << 6;
const LOWER: u16 = 1 << 7;
const RETRACT: u16 = 1 << 8;
const EXTEND: u16 = 1 << 9;
const CURL: u16 = 1 << 10;
const DUMP: u16 = 1 << 11;
const GRIP: u16 = 1 << 12;
const COMMANDS: u16 = RAISE | LOWER | RETRACT | EXTEND | CURL | DUMP | GRIP;
const APRON: f32 = 0.12;
const LIFT_MAX: f32 = 1.72;
const FORK_Y: f32 = 0.07 - 1.42;
const PAYLOAD: [f32; 3] = [0.58, 0.52, 0.49];

#[derive(Clone, Copy, Eq, PartialEq)]
enum Machine {
    Forklift,
    Excavator,
}

impl Machine {
    fn from_id(id: &str) -> Option<Self> {
        match id {
            FORKLIFT => Some(Self::Forklift),
            EXCAVATOR => Some(Self::Excavator),
            _ => None,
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

struct Equipment {
    machine: Machine,
    body: RigidBodyHandle,
    lift: f32,
    boom: f32,
    stick: f32,
    bucket: f32,
    commands: Option<u16>,
    grip_held: bool,
    load: Option<Load>,
    status: &'static str,
}

pub(crate) struct Site {
    cargo: Vec<Cargo>,
    equipment: Option<Equipment>,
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
    lift: f32,
    boom: f32,
    stick: f32,
    bucket: f32,
    loaded: bool,
    status: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub struct View {
    cargo: Vec<CargoPose>,
    equipment: Option<EquipmentPose>,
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
        self.construction = Some(Site {
            cargo,
            equipment: None,
        });
        self.synchronize_queries();
    }

    pub(super) fn construction_spawn_pose(
        &self,
        id: &str,
        handle: RigidBodyHandle,
        config: crate::vehicle_state::VehicleConfig,
    ) -> Option<Result<(Isometry<Real>, Real), String>> {
        self.construction.as_ref()?;
        let (x, z) = match Machine::from_id(id)? {
            Machine::Forklift => (-415., -294.),
            Machine::Excavator => (-411., -286.),
        };
        let pose = [0., -3., 3.].into_iter().find_map(|offset| {
            let pose = Isometry::new(
                vector![x, config.spawn_height(APRON), z + offset],
                vector![0., std::f32::consts::FRAC_PI_2, 0.],
            );
            (self.vehicle_pose_clear(handle, config, pose)
                && self.vehicle_recovery_support(config, pose, APRON))
            .then_some((pose, APRON))
        });
        Some(
            pose.ok_or_else(|| {
                "The construction bay is occupied. Clear the bay and try again.".into()
            }),
        )
    }

    pub(super) fn select_construction_machine(&mut self, id: &str, body: RigidBodyHandle) {
        self.release_construction_machine(body);
        if let (Some(site), Some(machine)) = (&mut self.construction, Machine::from_id(id)) {
            site.equipment = Some(Equipment {
                machine,
                body,
                lift: 0.,
                boom: 0.,
                stick: 0.,
                bucket: 0.,
                commands: None,
                grip_held: false,
                load: None,
                status: "",
            });
        }
    }

    pub(crate) fn release_construction_machine(&mut self, body: RigidBodyHandle) {
        let Some(site) = &mut self.construction else {
            return;
        };
        if site.equipment.as_ref().is_none_or(|tool| tool.body != body) {
            return;
        }
        if let Some(load) = site.equipment.take().and_then(|tool| tool.load) {
            Self::drop_construction_load(
                &mut self.bodies,
                &mut self.colliders,
                &site.cargo[load.index],
            );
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
            self.select_construction_machine(
                match machine {
                    Machine::Forklift => FORKLIFT,
                    Machine::Excavator => EXCAVATOR,
                },
                body,
            );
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

    pub(super) fn advance_construction(&mut self, dt: f32) {
        let Some(mut site) = self.construction.take() else {
            return;
        };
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
            if tool.machine == Machine::Forklift {
                self.advance_forklift(&site.cargo, &mut tool, mask, dt);
            } else {
                self.advance_excavator(&mut tool, mask, dt);
            }
            site.equipment = Some(tool);
        }
        self.construction = Some(site);
    }

    fn advance_excavator(&self, tool: &mut Equipment, mask: u16, dt: f32) {
        let boom = (tool.boom + axis(mask, RAISE, LOWER) * 0.5 * dt).clamp(-0.16, 0.72);
        let stick = (tool.stick + axis(mask, RETRACT, EXTEND) * 0.7 * dt).clamp(-0.55, 0.6);
        let bucket = (tool.bucket + axis(mask, CURL, DUMP) * 0.95 * dt).clamp(-0.85, 1.05);
        if (boom, stick, bucket) == (tool.boom, tool.stick, tool.bucket) {
            return;
        }
        let body = self.bodies[tool.body].position();
        // Check the lower cutting edge against fixed geometry at the same
        // pivots as the art rig. Allow motion that retreats from an overlap.
        let old = bucket_clearance(tool.boom, tool.stick, tool.bucket, body, self);
        let next = bucket_clearance(boom, stick, bucket, body, self);
        if next >= 0.03 || next >= old {
            tool.boom = boom;
            tool.stick = stick;
            tool.bucket = bucket;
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
            vehicle: match tool.machine {
                Machine::Forklift => FORKLIFT,
                Machine::Excavator => EXCAVATOR,
            },
            lift: tool.lift,
            boom: tool.boom,
            stick: tool.stick,
            bucket: tool.bucket,
            loaded: tool.load.is_some(),
            status: tool.status,
        });
        Some(View { cargo, equipment })
    }
}

// Pivots measured from the exported joints in the rig's +Z convention.
fn bucket_clearance(
    boom: f32,
    stick: f32,
    curl: f32,
    body: &Isometry<Real>,
    world: &PhysicsWorld,
) -> f32 {
    let turn = |a| Rotation::from_axis_angle(&Vector::x_axis(), a);
    let from_boom = point![0.0759, 2.05246 - 1.88, -0.08029];
    let to_stick = vector![0., 2.55883, 5.78714];
    let to_bucket = vector![0., -3.05325, -0.09127];
    let hinge = from_boom + turn(-boom) * (to_stick + turn(stick) * to_bucket);
    let rotation = turn(-boom + stick + curl);
    [
        vector![-0.66, -1.02, 1.54],
        vector![0.59, -1.02, 1.54],
        vector![0., -0.95, 0.63],
    ]
    .into_iter()
    .map(|lip| {
        let tip = body * (hinge + rotation * lip);
        let ray = Ray::new(tip + Vector::y() * 0.9, -Vector::y());
        world
            .query_pipeline
            .cast_ray(
                &world.bodies,
                &world.colliders,
                &ray,
                1.8,
                false,
                QueryFilter::only_fixed(),
            )
            .map_or(1.0, |(_, travel)| travel - 0.9)
    })
    .fold(f32::INFINITY, f32::min)
}
