//! Fitted highway masts share the editor's inlet coordinates and stable row order.
//! Only the shaft is solid. The last three entries locate the decorative lens.
use super::authored_layout::{
    AuthoredLayout, DestructionSettings, LayoutObject, LayoutPart, PartShape,
};
use std::{collections::HashMap, sync::OnceLock};

type Fixture = [f64; 6];

pub(super) fn fixtures(piece: &str) -> &'static [Fixture] {
    static CATALOG: OnceLock<HashMap<String, Vec<Fixture>>> = OnceLock::new();
    CATALOG
        .get_or_init(|| {
            serde_json::from_str(include_str!("../assets/models/highway-lamps.json"))
                .expect("measured highway lamps")
        })
        .get(piece)
        .map_or(&[], Vec::as_slice)
}

pub(super) fn expand(layout: &mut AuthoredLayout) {
    let mut lamps = Vec::new();
    for parent in &layout.objects {
        if !parent.piece.starts_with("kit-highway_") {
            continue;
        }
        let rows = fixtures(&parent.piece);
        if rows.is_empty() {
            continue;
        }
        let native = super::map_kit::piece(&parent.piece)
            .expect("validated highway")
            .size();
        let [sx, sy, sz]: [f64; 3] =
            std::array::from_fn(|i| f64::from(parent.size[i]) / f64::from(native[i]));
        let (sin, cos) = f64::from(parent.yaw).to_radians().sin_cos();
        for (index, &[x, y, z, ..]) in rows.iter().enumerate() {
            lamps.push(LayoutObject {
                finishes: None, trolley: None,
                id: format!("@{}:lamp{index}", parent.id),
                name: "Highway lamp".into(),
                piece: "highway-lamp".into(),
                position: [
                    parent.position[0] + (x * sx * cos + z * sz * sin) as f32,
                    parent.position[1] + (y * sy) as f32,
                    parent.position[2] + (z * sz * cos - x * sx * sin) as f32,
                ],
                yaw: parent.yaw,
                size: [(0.24 * sx) as f32, (9.6 * sy) as f32, (0.24 * sz) as f32],
                color: "#88959a".into(),
                locked: false,
                solid: parent.solid,
                destruction: Some(
                    parent
                        .destruction
                        .as_ref()
                        .filter(|d| !d.enabled)
                        .cloned()
                        .unwrap_or_else(|| DestructionSettings {
                            enabled: true,
                            hp: 12.,
                            small_arms: 0.05,
                            cannon: 1.,
                            bomb: 1.5,
                            rubble: "clear".into(),
                        }),
                ),
                parts: vec![LayoutPart {
                    shape: PartShape::Box,
                    position: [0., 0.5, 0.],
                    size: [1., 1., 1.],
                    rise: None,
                    solid: true,
                    color: None,
                }],
                terrain: None,
                model: None,
                road: None,
                vehicle: None,
            });
        }
    }
    layout.objects.extend(lamps);
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn ramp() -> AuthoredLayout {
        let id = "kit-highway_28_wide_straight_rise10";
        let [w, h, d] = super::super::map_kit::piece(id).unwrap().size();
        serde_json::from_value(json!({
            "map_id":"test","format":"avenlab-world-layout","version":1,"title":"Light test","base":"replace",
            "objects":[{"id":"ramp","name":"Rising highway","piece":id,"yaw":90,
                "position":[10,3,5],"size":[w * 2., h * 1.5, d * 0.5],
                "parts":[],"solid":true,"locked":false,"color":"#777777"}]
        })).unwrap()
    }

    #[test]
    fn fitted_lamps_follow_scaled_grade_and_respect_disabled_collision_and_damage() {
        let mut doc = ramp();
        doc.validate("test").unwrap();
        let mut fitted = doc.clone();
        expand(&mut fitted);
        let mast = &fitted.objects[1];
        assert_eq!(mast.id, "@ramp:lamp0");
        assert_eq!(mast.piece, "highway-lamp");
        assert_eq!(mast.yaw, 90.);
        // Native base [13.0053, 1.1329, -6.4305], scaled before yaw and translation.
        for (actual, expected) in mast.position.into_iter().zip([6.78475, 4.69935, -21.0106]) {
            assert!((actual - expected).abs() < 0.0001);
        }
        for (actual, expected) in mast.size.into_iter().zip([0.48, 14.4, 0.12]) {
            assert!((actual - expected).abs() < 0.0001);
        }
        assert!(mast.solid && mast.parts.len() == 1 && mast.parts[0].solid);
        let mut damage = mast.destruction.clone().unwrap();
        assert!(damage.enabled && damage.hp == 12.);
        damage.hp = 1000.;
        let mut strong_road = doc.clone();
        strong_road.objects[0].destruction = Some(damage.clone());
        expand(&mut strong_road);
        assert_eq!(strong_road.objects[1].destruction.as_ref().unwrap().hp, 12.);
        damage.enabled = false;
        doc.objects[0].solid = false;
        doc.objects[0].destruction = Some(damage);
        expand(&mut doc);
        assert!(
            doc.objects[1..]
                .iter()
                .all(|o| !o.solid && !o.destruction.as_ref().unwrap().enabled)
        );
    }

    #[test]
    fn fitted_masts_consume_one_shape_each_outside_the_guardrail_limit() {
        let mut doc = ramp();
        let num_lamps = fixtures(&doc.objects[0].piece).len();
        let max = super::super::authored_layout::MAX_LAYOUT_SHAPES;
        let mut free = max - 1 - super::super::rails::count(&doc) - num_lamps;
        let mut example = doc.clone();
        expand(&mut example);
        let mut filler = example.objects[1].clone();
        filler.piece = "box".into();
        let shape = filler.parts[0].clone();
        while free > 0 {
            filler.id = format!("box-{free}");
            let n = free.min(512);
            filler.parts = vec![shape.clone(); n];
            doc.objects.push(filler.clone());
            free -= n;
        }
        doc.validate("test").unwrap();
        filler.id = "one-more".into();
        filler.parts = vec![shape];
        doc.objects.push(filler);
        let error = doc.validate("test").unwrap_err();
        assert!(error.to_string().contains(&format!("{max} shapes")));
    }
}
