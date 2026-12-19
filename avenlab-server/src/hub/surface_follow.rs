//! Surface-adaptive human hand traversal. Supports curved static wall
//! segments and *inside* (concave) corners without changing authored maps.
 //! All world-space movement is a server-validated Rapier capsule sweep.
use super::*;

pub(super) const INNER_TURN_TICKS: u8 = 22;
pub(super) const MAX_CURVE_ANGLE_DEG: f32 = 22.0;
const MIN_STANDOFF: f32 = 0.36;
const MAX_STANDOFF: f32 = 0.84;

#[derive(Clone,Copy,Debug)]
pub(super) struct InnerTurn {
    start: Vector<f32>,
    target: Vector<f32>,
    direction: f32,
    ticks: u8,
    previous_mode: climbing::GripMode,
}

pub(super) enum InnerStep {
    Turning(Vector<f32>),
    Complete(Vector<f32>,climbing::GripMode),
    Broken,
}

fn filter_for(physics:&PhysicsWorld,player:&str) -> QueryFilter<'static> {
    let filter=QueryFilter::default().exclude_sensors();
    if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter}
}

/// The normal comes from a real fixed collider, not the client's requested
/// yaw. Two vertical probes prevent thin trim or triangular gaps from acting
/// as an entire climbable wall.
fn fixed_hit(physics:&PhysicsWorld,player:&str,feet:Vector<f32>,
    toward:Vector<f32>,height:f32) -> Option<(Vector<f32>,f32)> {
    let flat=Vector::new(toward.x,0.0,toward.z);
    let length=flat.norm();
    if length<0.5 {return None}
    let direction=flat/length;
    let (handle,hit)=physics.query_pipeline.cast_ray_and_get_normal(
        &physics.bodies,&physics.colliders,
        &Ray::new(Point::from(feet+Vector::y()*height),direction),
        0.86,true,filter_for(physics,player))?;
    let collider=physics.colliders.get(handle)?;
    if collider.parent().is_some_and(|body|!physics.bodies[body].is_fixed()) ||
        hit.normal.y.abs()>0.22 || hit.normal.dot(&direction)>-0.60 {
        return None
    }
    Some((hit.normal,hit.time_of_impact))
}

fn supported_normal(physics:&PhysicsWorld,player:&str,
    feet:Vector<f32>,estimate:Vector<f32>,reference:Vector<f32>) -> Option<Vector<f32>> {
    let a=fixed_hit(physics,player,feet,-estimate,0.72)?;
    let b=fixed_hit(physics,player,feet,-estimate,1.32)?;
    if !(MIN_STANDOFF..=MAX_STANDOFF).contains(&a.1) ||
        !(MIN_STANDOFF..=MAX_STANDOFF).contains(&b.1) ||
        a.0.dot(&b.0)<0.97 || a.0.dot(&reference)<0.92 {
        return None
    }
    Some(a.0)
}

/// Follow curved or shallow-angle wall pieces with short steps, adapting the
/// hand normal to the *actual* next face. We do not trust a painted spline, and
/// no independent client animation moves the player around an obstacle.
pub(super) fn follow_curve(physics:&PhysicsWorld,player:&str,
    controller:&KinematicCharacterController,capsule:&Capsule,
    feet:Vector<f32>,normal:Vector<f32>,side:f32,dt:f32
) -> Option<(Vector<f32>,Vector<f32>,f32)> {
    if side.abs()<0.12 || dt<=0.0 {return None}
    let tangent=Vector::new(-normal.z,0.0,normal.x)*side.clamp(-1.0,1.0);
    let planar=tangent*climbing::SHIMMY_SPEED*dt;
    let max_angle=MAX_CURVE_ANGLE_DEG.to_radians();
    let options=[0.0,-0.012,0.012,-0.025,0.025];
    let mut best:Option<(Vector<f32>,Vector<f32>,f32,f32)>=None;
    for correction in options {
        let requested=planar+normal*correction;
        let result=controller.move_shape(dt,&physics.bodies,&physics.colliders,
            &physics.query_pipeline,capsule,
            &Isometry::translation(feet.x,feet.y+CENTER,feet.z),
            requested,filter_for(physics,player),|_|{});
        let next=feet+result.translation;
        if result.translation.dot(&tangent)<=0.0004 ||
            (result.translation-requested).norm()>0.028 {
            continue
        }
        // Probe a short normal fan rather than snapping to the first wall in
        // range. No single tick may rotate the character more than 22 degrees.
        for steps in [0_i8,-1,1,-2,2,-3,3] {
            let rotation=steps as f32*max_angle/3.0;
            let cs=rotation.cos();
            let sn=rotation.sin();
            let estimate=Vector::new(normal.x*cs-normal.z*sn,
                0.0,normal.x*sn+normal.z*cs);
            let Some(new_normal)=supported_normal(physics,player,next,estimate,normal) else {
                continue
            };
            // An angled probe can see back around a sharp edge. The resolved
            // normal must still support the next tick's direct hand contact,
            // or shimmy must stop here and let the corner planner take over.
            if !climbing::hand_contact(physics, player, next, new_normal) { continue; }
            let mismatch=(new_normal-normal).norm();
            let score=mismatch*0.16+correction.abs()+((result.translation-requested).norm());
            if score<0.004 && correction==0.0 {
                // Straight and gently curving walls normally finish with the
                // first two raycasts; avoid a 35-way probe fan per physics tick.
                return Some((next,new_normal,result.translation.dot(&tangent)/dt))
            }
            if best.as_ref().is_none_or(|previous| score<previous.3) {
                best=Some((next,new_normal,
                    result.translation.dot(&tangent)/dt,score));
            }
        }
    }
    best.map(|(feet,normal,speed,_)|(feet,normal,speed))
}

/// A true inside corner has both walls visible from the *same* safe standing
/// capsule. Pivot at that location to the perpendicular static face, rather
/// than stepping through the inner right angle or teleporting around it.
pub(super) fn plan_inner(physics:&PhysicsWorld,player:&str,capsule:&Capsule,
    feet:Vector<f32>,normal:Vector<f32>,side:f32,
    previous_mode:climbing::GripMode) -> Option<InnerTurn> {
    if side.abs()<0.35 || !climbing::hand_contact(physics,player,feet,normal) {
        return None
    }
    if physics.query_pipeline.intersection_with_shape(&physics.bodies,&physics.colliders,
        &Isometry::translation(feet.x,feet.y+CENTER,feet.z),capsule,
        filter_for(physics,player)).is_some(){return None}
    let sign=side.signum();
    let tangent=Vector::new(-normal.z,0.0,normal.x)*sign;
    let target=-tangent;
    let old=fixed_hit(physics,player,feet,-normal,0.72)?;
    let old_head=fixed_hit(physics,player,feet,-normal,1.32)?;
    let new=fixed_hit(physics,player,feet,-target,0.72)?;
    let new_head=fixed_hit(physics,player,feet,-target,1.32)?;
    if old.0.dot(&normal)<0.97 || new.0.dot(&target)<0.97 ||
        old.0.dot(&old_head.0)<0.97 || new.0.dot(&new_head.0)<0.97 ||
        (old.1-old_head.1).abs()>0.12 || (new.1-new_head.1).abs()>0.12 ||
        old.0.dot(&new.0).abs()>0.12 ||
        !(MIN_STANDOFF..=MAX_STANDOFF).contains(&old.1) ||
        !(MIN_STANDOFF..=MAX_STANDOFF).contains(&new.1) ||
        !climbing::hand_contact(physics,player,feet,target) {
        return None
    }
    // Sample both faces near their mutual intersection. Separate free-standing
    // walls with a gap are not a connected, climbable inner corner.
    let near_old=feet-target*(new.1-0.09);
    let near_new=feet-normal*(old.1-0.09);
    if fixed_hit(physics,player,near_old,-normal,0.72)
        .is_none_or(|hit|hit.0.dot(&normal)<0.97) ||
       fixed_hit(physics,player,near_new,-target,0.72)
        .is_none_or(|hit|hit.0.dot(&target)<0.97) {
        return None
    }
    Some(InnerTurn{start:normal,target,direction:sign,ticks:0,
        previous_mode})
}

impl InnerTurn {
    pub(super) fn direction(&self)->f32{self.direction}
}

/// Every frame validates both handholds again. A destroyed/changed wall, early
/// release or missing collision cannot create an unearned safe position.
pub(super) fn advance_inner(physics:&PhysicsWorld,player:&str,capsule:&Capsule,
    feet:Vector<f32>,mut turn:InnerTurn) -> (InnerStep,InnerTurn) {
    if physics.query_pipeline.intersection_with_shape(&physics.bodies,&physics.colliders,
        &Isometry::translation(feet.x,feet.y+CENTER,feet.z),capsule,
        filter_for(physics,player)).is_some() ||
       !climbing::hand_contact(physics,player,feet,turn.start) ||
        !climbing::hand_contact(physics,player,feet,turn.target) {
        return (InnerStep::Broken,turn)
    }
    turn.ticks=turn.ticks.saturating_add(1);
    if turn.ticks>=INNER_TURN_TICKS {
        return (InnerStep::Complete(turn.target,turn.previous_mode),turn)
    }
    let amount=turn.ticks as f32/INNER_TURN_TICKS as f32;
    let theta=amount*std::f32::consts::FRAC_PI_2;
    let facing=(turn.start*theta.cos()+turn.target*theta.sin()).normalize();
    (InnerStep::Turning(facing),turn)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn inside(wall_gap:f32)->PhysicsWorld {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(0.25,4.0,2.5)
            .translation(Vector::new(0.95,3.8,0.0)).build());
        physics.colliders.insert(ColliderBuilder::cuboid(2.6,4.0,0.25)
            .translation(Vector::new(-1.75-wall_gap,3.8,-2.65)).build());
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    #[test]
    fn inside_corner_needs_both_real_static_wall_contacts() {
        let physics=inside(0.0);
        let feet=Vector::new(0.0,2.0,-1.95);
        let old=climbing::contact(&physics,"human",feet,Vector::x()).unwrap();
        let plan=plan_inner(&physics,"human",&Capsule::new_y(HALF_SEGMENT,RADIUS),feet,old,1.0,
            climbing::GripMode::Hanging);
        assert!(plan.is_some(),"should find a genuine joined inner wall face");
        let plan=plan.unwrap();
        assert!(old.dot(&plan.target).abs()<0.12);
        let mut turn=plan;
        let mut previous=old;
        for _ in 0..INNER_TURN_TICKS {
            let (next,updated)=advance_inner(&physics,"human",&Capsule::new_y(HALF_SEGMENT,RADIUS),feet,turn);
            match next {
                InnerStep::Turning(facing)=>{
                    assert!(facing.dot(&previous)>0.95);
                    previous=facing;
                }
                InnerStep::Complete(normal,mode)=>{
                    assert_eq!(mode,climbing::GripMode::Hanging);
                    assert!(normal.dot(&plan.target)>0.99);
                }
                InnerStep::Broken=>panic!("stationary supported inside corner broke"),
            }
            turn=updated;
        }
    }

    #[test]
    fn lone_wall_or_disconnected_wall_cannot_fake_an_inside_corner() {
        let physics=inside(3.0);
        let feet=Vector::new(0.0,2.0,-1.95);
        let normal=climbing::contact(&physics,"human",feet,Vector::x()).unwrap();
        assert!(plan_inner(&physics,"human",&Capsule::new_y(HALF_SEGMENT,RADIUS),feet,normal,1.0,
            climbing::GripMode::Hanging).is_none());
        let mut lone=PhysicsWorld::new();
        lone.colliders.insert(ColliderBuilder::cuboid(0.25,4.0,2.5)
            .translation(Vector::new(0.95,3.8,0.0)).build());
        lone.query_pipeline.update(&lone.colliders);
        assert!(plan_inner(&lone,"human",&Capsule::new_y(HALF_SEGMENT,RADIUS),feet,normal,1.0,
            climbing::GripMode::Hanging).is_none());
    }

    #[test]
    fn new_collision_mid_pivot_rejects_hanging_inside_a_blocked_body_volume() {
        let mut physics=inside(0.0);
        let feet=Vector::new(0.0,2.0,-1.95);
        let capsule=Capsule::new_y(HALF_SEGMENT,RADIUS);
        let old=climbing::contact(&physics,"human",feet,Vector::x()).unwrap();
        let turn=plan_inner(&physics,"human",&capsule,feet,old,1.0,
            climbing::GripMode::Hanging).expect("original two-wall turn");
        physics.colliders.insert(ColliderBuilder::cuboid(0.20,1.0,0.20)
            .translation(Vector::new(0.0,feet.y+CENTER,-1.95)).build());
        physics.query_pipeline.update(&physics.colliders);
        let (result,_)=advance_inner(&physics,"human",&capsule,feet,turn);
        assert!(matches!(result,InnerStep::Broken),
            "cannot rotate through a collision inserted during the turn");
    }

    #[test]
    fn continuous_round_vertical_wall_adapts_the_hand_normal_without_teleport() {
        let mut physics=PhysicsWorld::new();
        // A cylinder is a real continuous curved vertical collider, not a
        // sequence of invented visual spline tangents.
        physics.colliders.insert(ColliderBuilder::cylinder(4.0,5.0)
            .translation(Vector::new(5.70,3.8,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        let controller=KinematicCharacterController::default();
        let capsule=Capsule::new_y(HALF_SEGMENT,RADIUS);
        let mut feet=Vector::new(0.0,2.0,0.0);
        let mut normal=climbing::contact(&physics,"human",feet,Vector::x())
            .expect("a real cylinder has a near-vertical tangent face");
        let initial=normal;
        let mut progress=0.0_f32;
        for _ in 0..150 {
            let Some((next,next_normal,_velocity))=follow_curve(&physics,
                "human",&controller,&capsule,feet,normal,1.0,SIMULATION_DT)
            else {break};
            progress+=(next-feet).norm();
            assert!((next-feet).norm()<0.075,
                "no curve step may teleport the climbing capsule");
            assert!(next_normal.dot(&normal)>0.92,
                "adjacent curved wall normals must be bounded");
            feet=next;
            normal=next_normal;
        }
        assert!(progress>0.85,"the climber should follow genuine curved concrete");
        assert!(feet.z< -0.8);
        assert!(normal.dot(&initial)<0.995,
            "the hand normal must follow the changed cylindrical surface");
        assert!(climbing::hand_contact(&physics,"human",feet,normal));
    }

    #[test]
    fn curvature_cannot_grant_a_90_degree_rotation_in_one_tick() {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(0.25,4.0,2.0)
            .translation(Vector::new(0.95,3.8,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        let controller=KinematicCharacterController::default();
        let capsule=Capsule::new_y(HALF_SEGMENT,RADIUS);
        let at=Vector::new(0.0,2.0,0.0);
        let old=climbing::contact(&physics,"human",at,Vector::x()).unwrap();
        if let Some((_,normal,_))=follow_curve(&physics,"human",
            &controller,&capsule,at,old,1.0,SIMULATION_DT) {
            assert!(old.dot(&normal)>0.92);
        }
    }

    #[test]
    fn curved_face_turn_budget_is_limited_per_simulation_step() {
        assert!(MAX_CURVE_ANGLE_DEG<=25.0);
        assert!(INNER_TURN_TICKS>=10 && INNER_TURN_TICKS<=35);
    }
}
