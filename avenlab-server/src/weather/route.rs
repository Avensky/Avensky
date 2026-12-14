//! Resolve a tornado to its actual support surface once per map admission.
//! Only the server-derived endpoints are used for wind and rendering.
use crate::world::{
    authored_layout::{LayoutObject, PartShape},
    block_colliders::{BlockColliderFile, MapLayout},
};
use anyhow::{Result, ensure};
use nalgebra::Vector2;
use serde::Serialize;

type Xz = Vector2<f64>;
const MARGIN: f64 = 10.;
const EPS: f64 = 0.001;

#[derive(Debug, Clone, Copy, Serialize)]
pub(crate) struct TornadoRoute {
    pub(super) from: [f32; 2],
    pub(super) to: [f32; 2],
    pub(super) y: f32,
}

fn axes(yaw: f32) -> [Xz; 2] {
    let (sin, cos) = f64::from(yaw).to_radians().sin_cos();
    [Xz::new(cos, -sin), Xz::new(sin, cos)]
}

fn center(o: &LayoutObject) -> Xz {
    Xz::new(o.position[0] as f64, o.position[2] as f64)
}

struct Corridor {
    center: Xz,
    along: Xz,
    half: f64,
}

impl Corridor {
    fn clears_spawn(&self, x: f32, z: f32) -> bool {
        let delta = Xz::new(x as f64, z as f64) - self.center;
        let nearest = delta.dot(&self.along).clamp(-self.half, self.half);
        (delta - self.along * nearest).norm() >= 30.
    }

    /// Check the full sweep against the object's rotated footprint. Some
    /// roofs and shoulders project past the parent box, so inspect parts too.
    fn overlaps(&self, o: &LayoutObject) -> bool {
        let [u, v] = axes(o.yaw);
        let [w, _, d] = o.size.map(f64::from);
        let offset = center(o) - self.center;
        let across = Xz::new(-self.along.y, self.along.x);
        let touches = |delta: Xz, width: f64, depth: f64| {
            [self.along, across, u, v].into_iter().all(|axis| {
                let track = axis.dot(&self.along).abs() * (self.half + MARGIN)
                    + axis.dot(&across).abs() * MARGIN;
                let obstacle = (axis.dot(&u).abs() * width + axis.dot(&v).abs() * depth) * 0.5;
                axis.dot(&delta).abs() < track + obstacle - EPS
            })
        };
        touches(offset, w, d) || o.parts.iter().any(|p| {
            let shift = u * (p.position[0] as f64 * w) + v * (p.position[2] as f64 * d);
            touches(offset + shift, p.size[0] as f64 * w, p.size[2] as f64 * d)
        })
    }
}

fn underlay(o: &LayoutObject, strip: &LayoutObject) -> bool {
    let limit = match o.piece.as_str() {
        "coastal-water-visual" => strip.position[1] + strip.size[1],
        "coastal-land" | "coastal-land-bridge" | "harbor-seabed" | "terrain-grid" => strip.position[1],
        _ => return false,
    };
    let height = o.parts.iter().fold(1_f64, |highest, p| {
        highest.max(p.position[1] as f64
            + (p.size[1] as f64 + p.rise.unwrap_or(0.).abs() as f64) * 0.5)
    });
    o.position[1] as f64 + o.size[1] as f64 * height <= limit as f64 + EPS
}

impl TornadoRoute {
    pub(crate) fn validate(map: &BlockColliderFile) -> Result<Option<Self>> {
        let Some(layout) = &map.authored_layout else { return Ok(None) };
        let Some(anchor) = &layout.tornado_route else { return Ok(None) };
        ensure!(
            layout.replaces_base() && !layout.repeat
                && matches!(map.layout, MapLayout::FixedGrid { origin: [0, 0], size: [1, 1] })
                && map.roads.is_empty() && map.buildings.is_empty(),
            "Tornado routes need one standalone authored tile without legacy colliders"
        );
        ensure!(super::CYCLE.tornado.radius > 0. && super::CYCLE.tornado.radius <= MARGIN as f32,
            "Tornado radius exceeds the reserved corridor");
        let strip = layout.objects.iter().find(|o| o.id == anchor.object_id)
            .ok_or_else(|| anyhow::anyhow!("Tornado route is missing its sand or mud strip"))?;
        ensure!(
            matches!(strip.piece.as_str(), "terrain-sand" | "terrain-mud")
                && strip.solid && !strip.destruction.as_ref().is_some_and(|d| d.enabled)
                && matches!(strip.parts.as_slice(), [p] if p.solid && matches!(p.shape, PartShape::Box)
                    && p.rise.is_none() && p.position == [0., 0.5, 0.] && p.size == [1.; 3]),
            "Tornado route requires a solid, flat, permanent sand or mud strip"
        );
        let [w, h, d] = strip.size;
        ensure!(w.min(d) >= 20. && w.max(d) >= 60., "Tornado strip must be at least 60 by 20 m");
        let track = Corridor {
            center: center(strip),
            along: axes(strip.yaw)[(d > w) as usize],
            half: (w.max(d) as f64 * 0.5 - MARGIN).min(80.),
        };
        let pads = &map.team_spawns;
        let starts = pads.red.iter().chain(&pads.blue).map(|p| p.world_xz(map.cell));
        let markers = layout.spawns.iter().flatten().map(|p| [p.position[0], p.position[2]]);
        ensure!(
            starts.chain(markers).all(|[x, z]| track.clears_spawn(x, z)),
            "Keep every start at least 30 m from the tornado path"
        );
        for object in &layout.objects {
            ensure!(object.id == strip.id || underlay(object, strip) || !track.overlaps(object),
                "Tornado corridor overlaps {} ({})", object.name, object.id);
        }
        let end = |direction: f64| {
            let p = track.center + track.along * (track.half * direction);
            [p.x as f32, p.y as f32]
        };
        let sign = if anchor.reverse { -1. } else { 1. };
        Ok(Some(Self { from: end(-sign), to: end(sign), y: strip.position[1] + h }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::PhysicsWorld;
    use crate::world::authored_layout::{LayoutSpawn, TornadoAnchor};
    use crate::world::block_colliders::{MapSpawnPoint, validate_block_collider_file as validate};
    use rapier3d::prelude::*;
    use serde_json::json;

    fn harbor() -> BlockColliderFile {
        serde_json::from_slice(include_bytes!("../assets/blocks/harbor_loop_colliders.json")).unwrap()
    }

    fn strip() -> BlockColliderFile {
        let mut file = harbor();
        let layout = file.authored_layout.as_mut().unwrap();
        layout.objects.retain(|o| o.id == "south-terrain-sand");
        layout.groups = None;
        layout.spawns = None;
        let o = &mut layout.objects[0];
        o.position = [10., 7.75, -5.];
        layout.tornado_route = Some(TornadoAnchor { object_id: o.id.clone(), reverse: false });
        file.team_spawns = Default::default();
        file
    }

    #[test]
    fn tornado_admits_both_harbor_strips_and_rechecks_edited_support() {
        let mut file = harbor();
        for (id, x) in [("south-terrain-sand", -289.), ("south-terrain-mud", -199.)] {
            file.authored_layout.as_mut().unwrap().tornado_route = Some(TornadoAnchor {
                object_id: id.into(), reverse: false,
            });
            file = validate(file).unwrap();
            let route = file.tornado_route.unwrap();
            assert_eq!((route.from[0], route.to[0], route.y), (x - 35., x + 35., 0.));
            assert!(!crate::weather::tornado_site(&file));
        }
        let mut file = strip();
        for edit in 0..6 {
            let mut changed = file.clone();
            let layout = changed.authored_layout.as_mut().unwrap();
            match edit {
                0 => layout.objects[0].size[2] = 19.9,
                1 => layout.objects[0].size[0] = 59.9,
                2 => layout.objects[0].parts[0].rise = Some(0.5),
                3 => layout.objects[0].solid = false,
                4 => layout.repeat = true,
                _ => layout.objects[0].piece = "excavated-road".into(),
            }
            assert!(validate(changed).is_err(), "edit {edit}");
        }
        file = validate(file).unwrap();
        file.authored_layout.as_mut().unwrap().objects.clear();
        assert!(validate(file).is_err());
    }

    #[test]
    fn tornado_rotated_editor_track_uses_authoritative_height_and_resets() {
        let mut file = strip();
        file.authored_layout.as_mut().unwrap().objects[0].yaw = 90.;
        let mut json = serde_json::to_value(file).unwrap();
        json["land_tornado"] = json!(true);
        json["tornado_route"] = json!({"from":[0,0],"to":[200,100],"y":0});
        let mut world = PhysicsWorld::from_editor_document(serde_json::from_value(json).unwrap()).unwrap();
        let snapshot = world.map_snapshot().unwrap();
        assert!(snapshot.land_tornado.is_none());
        let route = snapshot.tornado_route.unwrap();
        assert_eq!((route.from, route.to, route.y), ([10., 30.], [10., -40.], 8.));
        let saved = serde_json::to_value(world.active_map_definition().unwrap()).unwrap();
        assert!(saved.get("tornado_route").is_none());
        assert_eq!(saved["authored_layout"]["tornadoRoute"]["objectId"], "south-terrain-sand");

        let air = vector![1., 0., 2.];
        let funnel = route.at(1014.).unwrap();
        assert_eq!(funnel.wind_at(air, vector![14., 9., -5.]), Vector::z() * 18.);
        for y in [0., 4.99, 11.01, 40.] {
            assert_eq!(funnel.wind_at(air, vector![14., y, -5.]), air);
        }
        assert_eq!(funnel.wind_at(air, vector![10., 8., 5.]), air);
        world.select_map("road_precision").unwrap();
        let reset = serde_json::to_value(world.map_snapshot().unwrap()).unwrap();
        assert!(reset.get("tornado_route").is_none() && reset.get("land_tornado").is_none());

        let mut file = strip();
        let layout = file.authored_layout.as_mut().unwrap();
        layout.tornado_route.as_mut().unwrap().reverse = true;
        layout.objects[0].size = [20., 0.25, 240.];
        layout.objects[0].yaw = 30.;
        let route = validate(file).unwrap().tornado_route.unwrap();
        assert_eq!((route.from[0], route.to[0]), (50., -30.));
        assert!((route.from[1] - (-5. + 80. * 30_f32.to_radians().cos())).abs() < 0.001);
        assert!(route.at(1004.).unwrap().z > route.at(1024.).unwrap().z);
    }

    #[test]
    fn tornado_blocks_starts_roofs_side_roads_and_overhanging_parts() {
        let mut file = strip();
        file.team_spawns.red.push(MapSpawnPoint {
            chunk: [0, 0], local: [75., -5.], yaw: 0., surface_y: None,
        });
        file = validate(file).unwrap();
        file.team_spawns.red[0].local[0] = 74.9;
        assert!(validate(file.clone()).is_err());
        file.team_spawns.red.clear();
        file.authored_layout.as_mut().unwrap().spawns = Some(vec![LayoutSpawn {
            id: "spawn-red-1".into(), team: "red".into(), position: [10., 0., 24.9], yaw: 0.,
        }]);
        assert!(validate(file.clone()).is_err());

        let layout = file.authored_layout.as_mut().unwrap();
        layout.spawns = None;
        let mut road = layout.objects[0].clone();
        road.id = "beside".into();
        road.piece = "excavated-road".into();
        road.position = [10., 8., 7.];
        road.size = [4., 2., 4.];
        layout.objects.push(road);
        file = validate(file).unwrap(); // Edge contact with the margin is allowed.
        file.authored_layout.as_mut().unwrap().objects[1].yaw = 45.;
        assert!(validate(file.clone()).is_err());
        let roof = &mut file.authored_layout.as_mut().unwrap().objects[1];
        roof.piece = "roof".into();
        roof.position = [10., 28., 10.];
        roof.solid = false;
        roof.yaw = 0.;
        roof.parts[0].position[2] = -1.;
        assert!(validate(file).is_err());
    }
}
