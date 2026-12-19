//! Low human barrier vaults share the existing ground movement and fall
//! damage pipeline. Only actual short, fixed collider fences and railings
//! with a clear, stable dry landing can be traversed. No map tags required.
use super::*;

const MAX_TOP: f32 = 1.18;
const MIN_TOP: f32 = 0.48;
const MIN_FRONT: f32 = 0.34;
const MAX_FRONT: f32 = 0.83;
const CROSS_DISTANCE: f32 = 1.62;
const ASCEND_TICKS: u16 = 22;
const CROSS_TICKS: u16 = 25;
const DESCEND_TICKS: u16 = 23;
pub(super) const VAULT_TICKS: u16 = ASCEND_TICKS + CROSS_TICKS + DESCEND_TICKS;
pub(super) const VAULT_SPEED: f32 = CROSS_DISTANCE/(VAULT_TICKS as f32 * SIMULATION_DT);

#[derive(Clone,Copy,Debug)]
pub(super) struct Vault {
    start: Vector<f32>,
    peak_y: f32,
    landing: Vector<f32>,
    /// Normalized geometry metadata for visual pose fitting only. The
    /// animation cannot change the server-owned swept capsule trajectory.
    pub(super) height: f32,
    pub(super) front: f32,
    /// Actual ground-to-ground traversal direction. Neither this nor the
    /// destination are accepted in player network packets.
    direction: Vector<f32>,
    pub(super) step: u16,
}

impl Vault {
    pub(super) fn progress(&self)->f32 {
        (self.step as f32/VAULT_TICKS as f32).clamp(0.0,1.0)
    }
    fn target(&self,step:u16) -> Vector<f32> {
        let step=step.min(VAULT_TICKS);
        if step<=ASCEND_TICKS {
            return Vector::new(self.start.x,
                self.start.y+(self.peak_y-self.start.y)*
                    step as f32/ASCEND_TICKS as f32,
                self.start.z);
        }
        if step<=ASCEND_TICKS+CROSS_TICKS {
            let across=(step-ASCEND_TICKS) as f32/CROSS_TICKS as f32;
            return self.start+self.direction*CROSS_DISTANCE*across
                +Vector::y()*(self.peak_y-self.start.y);
        }
        let down=(step-ASCEND_TICKS-CROSS_TICKS) as f32/DESCEND_TICKS as f32;
        self.start+self.direction*CROSS_DISTANCE
            +Vector::y()*(self.peak_y-self.start.y)*(1.0-down)
            +Vector::y()*(self.landing.y-self.start.y)*down
    }
}

pub(super) enum VaultStep {
    Moving(Vector<f32>),
    Landed(Vector<f32>),
    Blocked,
}

fn without_car(physics:&PhysicsWorld,id:&str)->QueryFilter<'static> {
    let filter=QueryFilter::default().exclude_sensors();
    if let Some(vehicle)=physics.vehicles.get(id) {
        filter.exclude_rigid_body(vehicle.body)
    } else {filter}
}

fn fixed(physics:&PhysicsWorld,handle:ColliderHandle)->bool {
    physics.colliders.get(handle).is_some_and(|c|
        c.parent().is_none_or(|body|physics.bodies[body].is_fixed()))
}

/// A low solid wall must actually block the avatar's shins, have a walkable
/// horizontal top, and leave full standing headroom above it. Raycasts reject
/// decorative rails with no collider or any chest-height/tall building wall.
fn obstacle_top(physics:&PhysicsWorld,id:&str,
    feet:Vector<f32>,dir:Vector<f32>)->Option<(f32,f32)> {
    let filter=without_car(physics,id);
    // A thin horizontal rail can have no solid panel at shin height.
    // Scan from shin to chest height, while retaining the same-collider top
    // requirement, clear headroom and the complete capsule-swept crossing.
    // This scan runs only for a grounded Jump attempt, never per frame.
    for probe_height in [0.45,0.50,0.55,0.60,0.65,0.70,0.75,0.80,0.85,
                         0.90,0.95,1.00,1.05,1.10,1.15] {
        let origin=Point::from(feet+Vector::y()*probe_height);
        let Some((barrier,hit))=physics.query_pipeline.cast_ray_and_get_normal(
            &physics.bodies,&physics.colliders,
            &Ray::new(origin,dir),MAX_FRONT,true,filter) else {continue};
        if !fixed(physics,barrier) ||
            !(MIN_FRONT..=MAX_FRONT).contains(&hit.time_of_impact) ||
            hit.normal.dot(&dir)>-0.7 || hit.normal.y.abs()>0.3 {
            continue
        }
        let upper=Ray::new(Point::from(feet+Vector::y()*1.46),dir);
        if physics.query_pipeline.cast_ray(&physics.bodies,&physics.colliders,
            &upper,hit.time_of_impact+0.4,true,filter).is_some() {
            continue
        }
        // Strike the top slightly inside the very same barrier. A thin
        // disconnected decoration or a second floor cannot invent a vault.
        for penetration in [0.05,0.09,0.13] {
            let across=feet+dir*(hit.time_of_impact+penetration);
            let drop=Point::new(across.x,feet.y+1.62,across.z);
            if let Some((top,impact))=physics.query_pipeline.cast_ray_and_get_normal(
                &physics.bodies,&physics.colliders,
                &Ray::new(drop,-Vector::y()),1.75,true,filter) {
                let rise=drop.y-impact.time_of_impact-feet.y;
                if top==barrier && fixed(physics,top) &&
                    impact.normal.y>=0.70 && (MIN_TOP..=MAX_TOP).contains(&rise) {
                    return Some((feet.y+rise,hit.time_of_impact))
                }
            }
        }
    }
    None
}

fn dry_landing(physics:&PhysicsWorld,id:&str,feet:Vector<f32>,
    dir:Vector<f32>,capsule:&Capsule)->Option<Vector<f32>> {
    let far=feet+dir*CROSS_DISTANCE;
    let filter=without_car(physics,id);
    let tangent=Vector::new(-dir.z,0.0,dir.x);
    let mut floor: Option<f32> = None;
    for (side,ahead) in [(0.0,0.0),(-0.18,0.0),(0.18,0.0),(0.0,0.20)] {
        let target=far+tangent*side+dir*ahead;
        let from=Point::new(target.x,feet.y+1.35,target.z);
        let (handle,hit)=physics.query_pipeline.cast_ray_and_get_normal(
            &physics.bodies,&physics.colliders,&Ray::new(from,-Vector::y()),
            1.9,true,filter)?;
        let top=from.y-hit.time_of_impact;
        if !fixed(physics,handle) || hit.normal.y<0.72 ||
            (top-feet.y).abs()>0.30 {return None}
        if let Some(prior)=floor {
            if (prior-top).abs()>0.13 {return None}
        }else{floor=Some(top)}
    }
    let landing=Vector::new(far.x,floor?+0.025,far.z);
    if swimming::wet_surface(physics,landing).is_some() ||
        physics.query_pipeline.intersection_with_shape(&physics.bodies,
        &physics.colliders,
        &Isometry::translation(landing.x,landing.y+CENTER,landing.z),
        capsule,filter).is_some() {
        return None
    }
    Some(landing)
}

fn sweep(physics:&PhysicsWorld,id:&str,
    controller:&KinematicCharacterController,capsule:&Capsule,
    current:Vector<f32>,target:Vector<f32>)->Option<Vector<f32>> {
    let delta=target-current;
    if delta.norm()>0.17{return None}
    let actual=controller.move_shape(SIMULATION_DT,&physics.bodies,
        &physics.colliders,&physics.query_pipeline,capsule,
        &Isometry::translation(current.x,current.y+CENTER,current.z),
        delta,without_car(physics,id),|_|{});
    let moved=current+actual.translation;
    if (moved-target).norm()>0.055 {return None}
    Some(moved)
}

/// Preflight the full lifted-capsule path. Even a valid waist-high rail is
/// rejected if there is a roof, fence behind it, hole, water, vehicle,
/// another nearby player collider, or insufficient dry landing.
pub(super) fn preview(physics:&PhysicsWorld,id:&str,
    controller:&KinematicCharacterController,capsule:&Capsule,
    feet:Vector<f32>,forward:Vector<f32>)->Option<Vault> {
    let horizontal=Vector::new(forward.x,0.0,forward.z);
    if horizontal.norm()<0.75{return None}
    let direction=horizontal.normalize();
    let (top,front)=obstacle_top(physics,id,feet,direction)?;
    let landing=dry_landing(physics,id,feet,direction,capsule)?;
    let vault=Vault{
        start:feet,peak_y:top+0.17,landing,
        height:top-feet.y,front,direction,step:0,
    };
    let mut at=feet;
    for step in 1..=VAULT_TICKS {
        at=sweep(physics,id,controller,capsule,at,vault.target(step))?;
    }
    // A sweep completing behind the wall must still leave the character on
    // the supported floor; no falling through/over the edge to safety.
    if (at-landing).norm()>0.055 {return None}
    Some(vault)
}

/// Re-check the swept path each physics tick. The endpoint's support is
/// independently validated so a removed floor during the move ends in a
/// genuine fall instead of making a floating "successful landing".
pub(super) fn advance(physics:&PhysicsWorld,id:&str,
    controller:&KinematicCharacterController,capsule:&Capsule,
    current:Vector<f32>,mut vault:Vault)->(VaultStep,Vault) {
    let next_step=vault.step.saturating_add(1).min(VAULT_TICKS);
    let Some(next)=sweep(physics,id,controller,capsule,current,
        vault.target(next_step)) else {
        return (VaultStep::Blocked,vault)
    };
    vault.step=next_step;
    if vault.step==VAULT_TICKS {
        let stable=dry_landing(physics,id,vault.start,vault.direction,capsule);
        if stable.is_some_and(|land| (land-next).norm()<=0.07) {
            (VaultStep::Landed(next),vault)
        } else {
            (VaultStep::Blocked,vault)
        }
    } else {(VaultStep::Moving(next),vault)}
}

#[cfg(test)]
mod tests {
    use super::*;

    fn arena(rail_height:f32,ground:bool,roof:bool)->PhysicsWorld {
        let mut physics=PhysicsWorld::new();
        if ground {
            physics.colliders.insert(ColliderBuilder::cuboid(6.0,0.25,6.0)
                .translation(Vector::new(0.0,-0.25,0.0)).build());
        }
        physics.colliders.insert(ColliderBuilder::cuboid(1.60,rail_height*0.5,0.09)
            .translation(Vector::new(0.0,rail_height*0.5,0.65)).build());
        if roof {
            physics.colliders.insert(ColliderBuilder::cuboid(3.0,0.12,3.0)
                .translation(Vector::new(0.0,1.60,0.9)).build());
        }
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    fn thin_rail_arena(ground:bool)->PhysicsWorld {
        let mut physics=PhysicsWorld::new();
        if ground {
            physics.colliders.insert(ColliderBuilder::cuboid(6.0,0.25,6.0)
                .translation(Vector::new(0.0,-0.25,0.0)).build());
        }
        // A handrail with only a narrow top bar, no knee-high solid panel.
        // Prior shin-height-only casts did not see this common railing shape.
        physics.colliders.insert(ColliderBuilder::cuboid(1.60,0.035,0.06)
            .translation(Vector::new(0.0,0.88,0.65)).build());
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    fn try_plan(physics:&PhysicsWorld)->Option<Vault> {
        preview(physics,"human",&KinematicCharacterController::default(),
            &Capsule::new_y(HALF_SEGMENT,RADIUS),
            Vector::new(0.0,0.025,0.0),Vector::z())
    }

    #[test]
    fn only_real_low_collision_rails_with_a_dry_floor_can_be_vaulted() {
        assert!(try_plan(&arena(0.86,true,false)).is_some(),
            "a low, solid railing and clear far-side landing allow a controlled vault");
        assert!(try_plan(&arena(0.52,true,false)).is_some(),
            "a fence just above the minimum height still has a detectable face");
        assert!(try_plan(&arena(0.30,true,false)).is_none(),
            "a negligible curb is walked/stepped, not forced into a vault");
        assert!(try_plan(&arena(1.65,true,false)).is_none(),
            "a tall concrete wall must use hand climbing");
        assert!(try_plan(&arena(0.86,false,false)).is_none(),
            "cannot vault a low barrier across unsupported empty space");
        assert!(try_plan(&arena(0.86,true,true)).is_none(),
            "a balcony/ceiling obstructing the full capsule must refuse the vault");
    }

    #[test]
    fn thin_horizontal_rails_are_detected_without_inventing_a_solid_fence() {
        let with_floor=thin_rail_arena(true);
        let plan=try_plan(&with_floor).expect("a colliding, reachable thin rail can be vaulted");
        assert!(plan.peak_y>0.90 && plan.peak_y<1.2);
        assert!(plan.height>0.83 && plan.height<0.95,
            "the thin horizontal rail height must come from its real collision top");
        assert!((MIN_FRONT..=MAX_FRONT).contains(&plan.front));
        assert!(try_plan(&thin_rail_arena(false)).is_none(),
            "thin rails must still have stable far-side ground");
    }

    #[test]
    fn vault_is_bounded_and_executes_one_colliding_step_per_server_tick() {
        let physics=arena(0.86,true,false);
        let capsule=Capsule::new_y(HALF_SEGMENT,RADIUS);
        let controller=KinematicCharacterController::default();
        let mut plan=try_plan(&physics).expect("valid low rail");
        let start=plan.start;
        let mut current=start;
        for tick in 1..=VAULT_TICKS {
            let (state,next)=advance(&physics,"human",&controller,&capsule,current,plan);
            plan=next;
            match state {
                VaultStep::Moving(at)=>{
                    assert!(tick<VAULT_TICKS);
                    assert!((at-current).norm()<0.17);
                    current=at;
                }
                VaultStep::Landed(at)=>{
                    assert_eq!(tick,VAULT_TICKS);
                    current=at;
                }
                VaultStep::Blocked=>panic!("preflighted static vault path unexpectedly blocked"),
            }
        }
        assert!(current.z>1.55 && current.z<1.70);
        assert!((current.y-0.025).abs()<0.07);
        assert_eq!(plan.progress(),1.0);
    }

    #[test]
    fn moved_obstruction_cannot_be_ignored_mid_vault() {
        let mut physics=arena(0.86,true,false);
        let capsule=Capsule::new_y(HALF_SEGMENT,RADIUS);
        let controller=KinematicCharacterController::default();
        let mut plan=try_plan(&physics).expect("valid plan");
        let mut feet=plan.start;
        for _ in 0..ASCEND_TICKS {
            let (step,next)=advance(&physics,"human",&controller,&capsule,feet,plan);
            plan=next;
            feet=match step{VaultStep::Moving(p)=>p,_=>panic!("should ascend first")};
        }
        physics.colliders.insert(ColliderBuilder::cuboid(0.40,0.40,0.32)
            .translation(Vector::new(0.0,plan.peak_y+0.15,0.86)).build());
        physics.query_pipeline.update(&physics.colliders);
        let mut refused=false;
        for _ in 0..CROSS_TICKS {
            let (step,next)=advance(&physics,"human",&controller,&capsule,feet,plan);
            plan=next;
            match step {
                VaultStep::Blocked=>{refused=true;break}
                VaultStep::Moving(p)=>feet=p,
                VaultStep::Landed(_)=>panic!("cannot complete before crossing"),
            }
        }
        assert!(refused,"a new obstacle in the route must stop swept traversal");
    }
}
