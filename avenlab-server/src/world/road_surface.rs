//! Continuous editor roads share their saved cross-sections with the renderer.
//! A section has left/right top vertices; thickness extrudes vertically. The
//! mesh is welded along the route and never replaced by overlapping cuboids.
use rapier3d::prelude::*;
use serde::{Deserialize, Serialize};
use super::authored_layout::LayoutObject;

/// Matches roads/parametricRoad.ts. A station contributes four vertices and
/// fewer than eight triangles; the global budget also counts decorative roads.
pub const MAX_ROAD_SURFACE_STATIONS: usize = 16_384;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct RoadSurface {
    pub version: u32,
    pub sections: Vec<[[f32; 3]; 2]>,
    pub thickness: f32,
}

impl RoadSurface {
    pub fn validate(&self) -> anyhow::Result<()> {
        anyhow::ensure!(self.version == 1 && (2..=257).contains(&self.sections.len()) &&
            self.thickness.is_finite() && self.thickness > 0.0 && self.thickness <= 1.0,
            "Invalid continuous road surface");
        for section in &self.sections {
            anyhow::ensure!(section.iter().flatten().all(|n| n.is_finite() && n.abs() <= 2.0) &&
                (Vector::from(section[1]) - Vector::from(section[0])).norm() >= 1e-5,
                "Invalid road cross-section");
        }
        for pair in self.sections.windows(2) {
            let [a, b] = pair[0].map(Vector::from);
            let [c, d] = pair[1].map(Vector::from);
            anyhow::ensure!((c - a).cross(&(b - a)).y > 1e-9 && (c - b).cross(&(d - b)).y > 1e-9,
                "Road stations must advance without folding");
        }
        Ok(())
    }

    // This ordering is identical to roads/parametricRoad.ts::roadSurfaceMesh.
    fn mesh(&self, size: [f32; 3]) -> (Vec<Point<Real>>, Vec<[u32; 3]>) {
        let mut vertices = Vec::with_capacity(self.sections.len() * 4);
        for [left, right] in &self.sections {
            for (p, lower) in [(left, false), (right, false), (left, true), (right, true)] {
                vertices.push(point![p[0] * size[0], (p[1] - if lower {self.thickness} else {0.0}) * size[1], p[2] * size[2]]);
            }
        }
        let mut indices = Vec::with_capacity((self.sections.len() - 1) * 8 + 4);
        for i in 0..self.sections.len() - 1 {
            let a = (i * 4) as u32; let b = a + 4;
            indices.extend([[a, b, a + 1], [a + 1, b, b + 1],
                [a + 2, a + 3, b + 2], [a + 3, b + 3, b + 2],
                [a, a + 2, b], [a + 2, b + 2, b],
                [a + 1, b + 1, a + 3], [a + 3, b + 1, b + 3]]);
        }
        let end = vertices.len() as u32 - 4;
        indices.extend([[0, 1, 2], [1, 3, 2], [end, end + 2, end + 1], [end + 1, end + 2, end + 3]]);
        (vertices, indices)
    }

    pub fn spawn(&self, object: &LayoutObject, index: usize, bodies: &mut RigidBodySet, colliders: &mut ColliderSet,
        origin: [f32; 3], groups: InteractionGroups) -> Option<RigidBodyHandle> {
        if !object.solid { return None; }
        let (vertices, indices) = self.mesh(object.size);
        let shape = SharedShape::trimesh_with_flags(vertices, indices, TriMeshFlags::FIX_INTERNAL_EDGES);
        let handle = bodies.insert(RigidBodyBuilder::fixed().user_data((index + 1) as u128)
            .translation(vector![origin[0] + object.position[0], origin[1] + object.position[1], origin[2] + object.position[2]])
            .rotation(vector![0.0, object.yaw.to_radians(), 0.0]).build());
        colliders.insert_with_parent(ColliderBuilder::new(shape).collision_groups(groups).friction(1.2).restitution(0.0).build(), handle, bodies);
        Some(handle)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::world::authored_layout::AuthoredLayout;

    fn fixture() -> AuthoredLayout {
        // A rising, banked bend. All coordinates are the saved render vertices,
        // not a second analytic collider approximation.
        let mut sections = Vec::new();
        for i in 0..=100 {
            let t = i as f32 / 100.0;
            let angle = t * std::f32::consts::FRAC_PI_2;
            let center = vector![40.0 * (1.0 - angle.cos()), 2.0 + 5.0 * t, 40.0 * angle.sin()];
            let offset = vector![3.0 * angle.cos(), 0.2, -3.0 * angle.sin()];
            sections.push([center - offset, center + offset].map(|p| [p.x / 80.0, p.y / 10.0, p.z / 80.0]));
        }
        serde_json::from_value(serde_json::json!({
            "format":"avenlab-world-layout","version":1,"map_id":"curve","title":"Curve","base":"replace","ground":false,"repeat":false,
            "objects":[{"id":"curve","name":"Curve","piece":"continuous-road","position":[15,12,-7],"size":[80,10,80],"yaw":31,
                "color":"#414b54","locked":false,"solid":true,"parts":[],"roadSurface":{"version":1,"thickness":0.04,"sections":sections}}]
        })).unwrap()
    }

    #[test]
    fn saved_rising_banked_curve_has_exact_triangle_support_and_empty_infield() {
        let doc = fixture(); doc.validate("curve").unwrap();
        let mut bodies = RigidBodySet::new(); let mut colliders = ColliderSet::new();
        doc.spawn(&mut bodies, &mut colliders, [100.0, 0.0, -100.0], InteractionGroups::all());
        assert_eq!(colliders.len(), 1, "one welded collider, no overlapping slab boxes");
        let collider = colliders.iter().next().unwrap().1;
        assert!(collider.shape().as_trimesh().is_some());
        let object = &doc.objects[0];
        let surface = object.road_surface.as_ref().unwrap();
        let (vertices, indices) = surface.mesh(object.size);
        // Probe every top triangle's interior and every shared station at three
        // lateral wheel positions. Rapier must agree with the render plane to
        // sub-mm tolerance, including the grade and bank normal.
        for (i, triangle) in indices.iter().enumerate().filter(|(i, _)| *i < (surface.sections.len() - 1) * 8 && *i % 8 < 2) {
            let [a, b, c] = triangle.map(|v| vertices[v as usize]);
            let p = collider.position() * Point::from((a.coords + b.coords + c.coords) / 3.0);
            let normal = collider.rotation() * (b - a).cross(&(c - a)).normalize();
            let hit = collider.shape().cast_ray_and_get_normal(collider.position(), &Ray::new(p + Vector::y(), -Vector::y()), 2.0, true).unwrap();
            assert!((hit.time_of_impact - 1.0).abs() < 0.0001, "top triangle {i}");
            assert!(hit.normal.dot(&normal) > 0.999, "tilted support normal {i}");
        }
        for (station, section) in surface.sections.iter().enumerate().skip(1).take(surface.sections.len() - 2) {
            for fraction in [0.1, 0.5, 0.9] {
                let p = (0..3).map(|i| (section[0][i] * (1.0 - fraction) + section[1][i] * fraction) * object.size[i]).collect::<Vec<_>>();
                let p = collider.position() * point![p[0], p[1], p[2]];
                let hit = collider.shape().cast_ray(collider.position(), &Ray::new(p + Vector::y(), -Vector::y()), 2.0, true)
                    .unwrap_or_else(|| panic!("missing support at shared station {station}, lateral fraction {fraction}"));
                assert!((hit - 1.0).abs() < 0.0002, "no seams across the wheel path");
            }
        }
        let empty = collider.position() * point![20.0, 15.0, 8.0];
        assert!(collider.shape().cast_ray(collider.position(), &Ray::new(empty, -Vector::y()), 30.0, true).is_none(), "inside the bend remains open");
    }

    #[test]
    fn rejects_degenerate_folded_and_oversized_surfaces_and_preserves_snapshot() {
        let doc = fixture();
        let value = serde_json::to_value(&doc).unwrap();
        let restored: AuthoredLayout = serde_json::from_value(value).unwrap();
        restored.validate("curve").unwrap();
        let mut bad = fixture();
        let surface = bad.objects[0].road_surface.as_mut().unwrap();
        surface.sections.swap(1, 2);
        assert!(bad.validate("curve").is_err());
        let mut bad = fixture();
        let surface = bad.objects[0].road_surface.as_mut().unwrap();
        surface.sections = vec![surface.sections[0]; 258];
        assert!(bad.validate("curve").is_err());
    }

    #[test]
    fn global_station_budget_counts_decorative_roads_and_rejects_one_extra_station() {
        assert_eq!(MAX_ROAD_SURFACE_STATIONS, 16_384);
        let mut doc = fixture();
        let mut prototype = doc.objects[0].clone();
        prototype.solid = false;
        prototype.road_surface.as_mut().unwrap().sections = (0..256)
            .map(|i| [[-0.1, 0.2, -0.5 + i as f32 / 255.0], [0.1, 0.2, -0.5 + i as f32 / 255.0]])
            .collect();
        doc.objects = (0..64).map(|i| {
            let mut object = prototype.clone(); object.id = format!("road-{i}"); object
        }).collect();
        doc.validate("curve").expect("the exact station limit is usable");
        doc.objects[0].size = [160.0, 20.0, 160.0];
        doc.objects[0].yaw = 90.0;
        doc.validate("curve").expect("positive resizing does not alter station count or winding");
        let sections = &mut doc.objects[0].road_surface.as_mut().unwrap().sections;
        let midpoint = [0, 1].map(|side| [0, 1, 2].map(|axis| (sections[0][side][axis] + sections[1][side][axis]) / 2.0));
        sections.insert(1, midpoint);
        assert_eq!(sections.len(), 257, "individual mesh remains within its limit");
        let error = doc.validate("curve").unwrap_err();
        assert!(error.to_string().contains("16384 road stations"), "{error}");
    }
}
