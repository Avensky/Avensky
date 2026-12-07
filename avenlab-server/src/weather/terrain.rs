//! Sample fixed World Builder land once per installation. Match terrainWeather.ts.
use crate::world::{authored_layout::PartShape, block_colliders::BlockColliderFile};
use rapier3d::prelude::*;
use std::collections::HashMap;

type Vertex = [f64; 3];

pub(crate) struct Relief {
    step: f64,
    heights: HashMap<(i32, i32), f32>,
}

impl Default for Relief {
    fn default() -> Self { Self { step: 12., heights: HashMap::new() } }
}

impl Relief {
    pub(crate) fn build(map: &BlockColliderFile) -> Self {
        let mut field = Self::default();
        let Some(layout) = map.authored_layout.as_ref().filter(|l| !l.repeat) else {
            return field;
        };
        if map.map_id == "mini_san_diego" { field.step = 24.; }
        let [ax, az] = map.authored_anchor();
        let mut budget = 400_000_i64;
        for o in &layout.objects {
            if !o.solid || !(matches!(o.piece.as_str(), "terrain-grid" | "coastal-land")
                || o.piece.starts_with("mountain-")) {
                continue;
            }
            let (s, c) = (o.yaw as f64).to_radians().sin_cos();
            let [px, py, pz] = o.position.map(f64::from);
            let [w, h, d] = o.size.map(f64::from);
            let point = |[x, y, z]: Vertex| [
                px + (ax as f64 * map.cell[0] as f64) + c*x*w + s*z*d,
                py + y*h,
                pz + (az as f64 * map.cell[1] as f64) - s*x*w + c*z*d,
            ];
            if let Some(grid) = &o.terrain {
                for face in grid.triangles() {
                    let [a,b,c] = face.map(|i| point(grid.points[i as usize].map(f64::from)));
                    if !field.triangle(a,b,c,&mut budget) { return Self::default(); }
                }
            } else {
                for p in &o.parts {
                    if !p.solid || !matches!(p.shape, PartShape::Box) { continue; }
                    let [x,y,z] = p.position.map(f64::from);
                    let [w,h,d] = p.size.map(f64::from);
                    let corner = |u: f64, v: f64| point([x+u*w,y+h/2.,z+v*d]);
                    let (a,b,c) = (corner(-0.5,-0.5),corner(-0.5,0.5),corner(0.5,-0.5));
                    if !field.triangle(a,b,c,&mut budget)
                        || !field.triangle(c,b,corner(0.5,0.5),&mut budget) {
                        return Self::default();
                    }
                }
            }
        }
        field
    }

    fn triangle(&mut self, a: Vertex, b: Vertex, c: Vertex, budget: &mut i64) -> bool {
        let (ux,uz,vx,vz) = (b[0]-a[0],b[2]-a[2],c[0]-a[0],c[2]-a[2]);
        let det = ux*vz - uz*vx;
        if det.abs() < 1e-6 { return true; }
        let bounds = |k: usize| (
            (a[k].min(b[k]).min(c[k])/self.step).ceil() as i32,
            (a[k].max(b[k]).max(c[k])/self.step).floor() as i32,
        );
        let (left,right) = bounds(0);
        let (top,bottom) = bounds(2);
        *budget -= i64::from(right-left+1) * i64::from(bottom-top+1);
        if *budget < 0 { return false; }
        for j in top..=bottom {
            for i in left..=right {
                let (x,z) = (i as f64*self.step-a[0],j as f64*self.step-a[2]);
                let (u,v) = ((x*vz-z*vx)/det,(z*ux-x*uz)/det);
                if u < -1e-5 || v < -1e-5 || u+v > 1.00001 { continue; }
                let y = (a[1]+u*(b[1]-a[1])+v*(c[1]-a[1])) as f32;
                self.heights.entry((i,j)).and_modify(|h| *h = h.max(y)).or_insert(y);
            }
        }
        true
    }

    fn sample(&self, x: f32, z: f32, neutral: f32) -> f32 {
        let (x,z) = (x/self.step as f32,z/self.step as f32);
        let (i,j) = (x.floor() as i32,z.floor() as i32);
        let (u,v) = (x-i as f32,z-j as f32);
        let get = |i,j| self.heights.get(&(i,j)).copied().unwrap_or(neutral);
        let row = |r| (1.-u)*get(i,r) + u*get(i+1,r);
        (1.-v)*row(j) + v*row(j+1)
    }

    pub(crate) fn air(&self, p: Vector<f32>, wind: Vector<f32>) -> Vector<f32> {
        let speed = wind.norm();
        if self.heights.is_empty() || speed < 0.01 { return wind; }
        let rise = |d: f32| self.sample(p.x-d*wind.x/speed,p.z-d*wind.z/speed,p.y)-p.y;
        let (near, far) = (rise(36.),rise(84.));
        let smooth = |a,b,t: f32| super::ramp(a,b,t as f64,0.).0;
        let lee = smooth(3.,29.,near).max(0.78*smooth(4.,33.,far));
        let crest = smooth(6.,30.,-near)*(1.-lee);
        wind * (1.-0.52*lee+0.16*crest).min(20./speed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mini_san_diego_stays_within_the_wind_relief_budget() {
        let map: BlockColliderFile = serde_json::from_str(include_str!("../assets/blocks/mini_san_diego_colliders.json")).unwrap();
        let relief = Relief::build(&map);
        assert_eq!(relief.step, 24.);
        assert!((55_000..=65_536).contains(&relief.heights.len()));
        let mountain = relief.sample(4121., -2723., 0.);
        assert!((180.0..=290.0).contains(&mountain));
        let exposed = vector![10., 0., 0.];
        let sheltered = relief.air(vector![4121., mountain, -2723.], exposed);
        assert!(sheltered.x < exposed.x);
    }

    #[test]
    fn headland_shelters_by_direction_and_caps_crest_wind() {
        let map: BlockColliderFile = serde_json::from_str(include_str!("../assets/blocks/harbor_loop_colliders.json")).unwrap();
        let terrain = Relief::build(&map);
        let east = vector![10.,0.,0.];
        let street = vector![-455.,2.,0.];
        assert!((terrain.air(street,east).x-4.8).abs()<0.001);
        assert_eq!(terrain.air(street,-east),-east);
        assert!((terrain.air(vector![-631.,22.,0.],-east).x+5.96596).abs()<0.001);
        assert!(terrain.air(vector![-455.,32.,0.],-east).norm()>11.5);
        assert_eq!(terrain.air(vector![-455.,32.,0.],-east*2.).norm(),20.);
        assert_eq!(terrain.air(vector![-855.,-7.,0.],east),east);
    }
}
