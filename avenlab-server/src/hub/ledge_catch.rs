//! Brief, server-authorized assisted hand catches during an early fall.
 //! An authentic reachable static ledge is essential. This is not a global
 //! rescue, wall magnet, a teleport, or an escape from fatal building falls.
use super::*;

pub(super) const MIN_CATCH_SPEED: f32 = 1.45;
pub(super) const MAX_CATCH_SPEED: f32 = 8.75;
pub(super) const MAX_FALL_TICKS: u16 = 31;
pub(super) const CATCH_COST: f32 = 2.75;
pub(super) const REQUIRED_GRIP: f32 = 4.75;
/// The auto-caught hanging pose has a short grace period in which a player
/// must take over by holding Jump. A one-frame catch cannot save a whole fall.
pub(super) const REACTION_TICKS: u64 = 34;
pub(super) const RELEASE_LOCKOUT_TICKS: u64 = 56;

pub(super) fn eligible(speed: f32, falling_ticks: u16, stamina: f32,
    already_used: bool, locked: bool) -> bool {
    speed.is_finite() && (MIN_CATCH_SPEED..=MAX_CATCH_SPEED).contains(&speed) &&
        (1..=MAX_FALL_TICKS).contains(&falling_ticks) &&
        stamina>=REQUIRED_GRIP && !already_used && !locked
}

fn collider_filter(physics: &PhysicsWorld, player: &str) -> QueryFilter<'static> {
    let filter=QueryFilter::default().exclude_sensors();
    if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter}
}

/// Returns the wall's *measured* outward normal, never coordinates from the
/// player packet. The actor remains at the same physical position if caught:
/// only a stationary hand grip replaces the vertical fall velocity.
pub(super) fn nearby_ledge(physics:&PhysicsWorld,player:&str,
    feet:Vector<f32>,facing:Vector<f32>,capsule:&Capsule) -> Option<(Vector<f32>, climbing::Handhold)> {
    let flat=Vector::new(facing.x,0.0,facing.z);
    let norm=flat.norm();
    if norm<0.45{return None}
    let ahead=flat/norm;
    let filter=collider_filter(physics,player);
    let mut normal=None;
    let mut first_distance=0.0;
    for height in [0.65,0.97] {
        let origin=Point::from(feet+Vector::y()*height);
        let (handle,hit)=physics.query_pipeline.cast_ray_and_get_normal(
            &physics.bodies,&physics.colliders,
            &Ray::new(origin,ahead),0.81,true,filter)?;
        let collider=physics.colliders.get(handle)?;
        if collider.parent().is_some_and(|body|!physics.bodies[body].is_fixed()) ||
            hit.normal.y.abs()>0.22 || hit.normal.dot(&ahead)>-0.75 ||
            !(0.35..=0.81).contains(&hit.time_of_impact) {
            return None
        }
        if let Some(old) = normal {
            let old:Vector<f32>=old;
            if old.dot(&hit.normal)<0.975 ||
                (first_distance-hit.time_of_impact).abs()>0.11 {
                return None
            }
        } else {first_distance=hit.time_of_impact}
        normal=Some(hit.normal);
    }
    let normal=normal?;
    let front = climbing::hand_distance(physics, player, feet, normal)?;
    // First prove a real walkable roof/shore surface behind the wall, free
    // capsule clearance and a clear upper body path; an endless sheer wall
    // cannot grant a free hang or cancel a lethal fall.
    let landing=climbing::mantle(physics,player,feet,-normal,capsule)?;
    let rise=landing.y-feet.y;
    if !(0.30..=1.55).contains(&rise){return None}
    // A dynamic platform can move away while the human is hanging. Require
    // the roof itself to be static, not just the vertical retaining wall.
    let from=Point::from(landing+Vector::y()*0.42);
    let (roof,hit)=physics.query_pipeline.cast_ray_and_get_normal(
        &physics.bodies,&physics.colliders,
        &Ray::new(from,-Vector::y()),0.65,true,filter)?;
    if hit.normal.y<0.68 || physics.colliders.get(roof)?
        .parent().is_some_and(|body|!physics.bodies[body].is_fixed()) {
        return None
    }
    // A falling capsule cannot materialize inside the geometry it catches.
    if physics.query_pipeline.intersection_with_shape(&physics.bodies,
        &physics.colliders,
        &Isometry::translation(feet.x,feet.y+CENTER,feet.z),capsule,filter).is_some() {
        return None
    }
    Some((normal, climbing::Handhold::measured(front, Some(landing), feet)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ledge(roof:bool)->PhysicsWorld {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(0.25,4.0,3.0)
            .translation(Vector::new(0.95,3.8,0.0)).build());
        if roof {
            physics.colliders.insert(ColliderBuilder::cuboid(2.0,0.15,3.0)
                .translation(Vector::new(3.0,7.65,0.0)).build());
        }
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    #[test]
    fn catch_is_early_bounded_and_preserves_the_risk_of_fatal_falls() {
        assert!(eligible(4.0,7,17.0,false,false));
        for speed in [0.0,1.0,9.1,18.0,f32::INFINITY,f32::NAN] {
            assert!(!eligible(speed,7,17.0,false,false));
        }
        assert!(!eligible(4.0,0,17.0,false,false));
        assert!(!eligible(4.0,MAX_FALL_TICKS+1,17.0,false,false));
        assert!(!eligible(4.0,7,REQUIRED_GRIP-0.01,false,false));
        assert!(!eligible(4.0,7,17.0,true,false));
        assert!(!eligible(4.0,7,17.0,false,true));
        assert!(CATCH_COST>0.0 && CATCH_COST<REQUIRED_GRIP);
        assert!(REACTION_TICKS<60 && RELEASE_LOCKOUT_TICKS>REACTION_TICKS);
    }

    #[test]
    fn only_a_genuine_roof_beyond_a_real_ledge_can_be_caught() {
        let yes=ledge(true);
        let feet=Vector::new(0.0,6.45,0.0);
        let capsule=Capsule::new_y(HALF_SEGMENT,RADIUS);
        let normal=nearby_ledge(&yes,"human",feet,Vector::x(),&capsule);
        assert!(normal.is_some());
        assert!(normal.unwrap().0.x< -0.97);
        assert!(nearby_ledge(&ledge(false),"human",feet,Vector::x(),&capsule).is_none());
        assert!(nearby_ledge(&yes,"human",feet,-Vector::x(),&capsule).is_none());
        assert!(nearby_ledge(&yes,"human",feet,Vector::zeros(),&capsule).is_none());
    }

    #[test]
    fn ledge_does_not_magnetize_a_distant_or_fast_falling_character() {
        let physics=ledge(true);
        let capsule=Capsule::new_y(HALF_SEGMENT,RADIUS);
        assert!(nearby_ledge(&physics,"human",Vector::new(-2.0,6.45,0.0),
            Vector::x(),&capsule).is_none());
        assert!(nearby_ledge(&physics,"human",Vector::new(0.0,3.0,0.0),
            Vector::x(),&capsule).is_none());
    }
}
