//! Opt-in survey terrain delivery. The room always keeps its full Rapier map.
//! Only the installed region may provide this stream, never a same-ID editor copy.
use super::WorldRuntime;
use crate::{physics::PhysicsWorld, spawn::Team, world::authored_layout::LayoutObject};
use rstar::{AABB, RTree, RTreeObject};
use serde_json::{json, Value as JsonValue};
use std::collections::HashMap;

const CELL: f32 = 512.;
const RADIUS: i32 = 9; // 4.6 km of guaranteed coverage around the driver's cell.
type Cell = [i32; 2];

fn cell([x, z]: [f32; 2]) -> Cell {
    [(x / CELL).floor() as i32, (z / CELL).floor() as i32]
}
fn land(o: &LayoutObject) -> bool {
    o.piece == "terrain-grid" && o.id.starts_with("binational-land-") && o.terrain.is_some()
}
struct IndexedTile {
    source_offset: usize,
    bounds: AABB<[f64; 2]>,
}

impl RTreeObject for IndexedTile {
    type Envelope = AABB<[f64; 2]>;

    fn envelope(&self) -> Self::Envelope {
        self.bounds
    }
}

fn tile_index(bounds: &[(Cell, Cell)]) -> RTree<IndexedTile> {
    RTree::bulk_load(bounds.iter().enumerate().map(|(source_offset, &(lo, hi))| {
        IndexedTile {
            source_offset,
            bounds: AABB::from_corners(lo.map(f64::from), hi.map(f64::from)),
        }
    }).collect())
}

// Candidate client object classes use their authored source indices rather
// than a filtered-layout offset. Keep the inclusive, rotated footprint so a
// long or diagonal placement remains discoverable from every crossed cell.
fn object_bounds(object: &LayoutObject) -> (Cell, Cell) {
    let angle = object.yaw.to_radians();
    let (sin, cos) = angle.sin_cos();
    let half_x = object.size[0] / 2.;
    let half_z = object.size[2] / 2.;
    let extent_x = cos.abs() * half_x + sin.abs() * half_z;
    let extent_z = sin.abs() * half_x + cos.abs() * half_z;
    let [x, _, z] = object.position;
    (
        cell([x - extent_x, z - extent_z]),
        cell([x + extent_x, z + extent_z]),
    )
}

fn object_index(
    objects: &[LayoutObject],
    include: impl Fn(&LayoutObject) -> bool,
) -> RTree<IndexedTile> {
    RTree::bulk_load(objects.iter().enumerate().filter_map(|(source_offset, object)| {
        include(object).then(|| {
            let (lo, hi) = object_bounds(object);
            IndexedTile {
                source_offset,
                bounds: AABB::from_corners(lo.map(f64::from), hi.map(f64::from)),
            }
        })
    }).collect())
}

fn visible_offsets(index: &RTree<IndexedTile>, center: Cell) -> Vec<usize> {
    let window = AABB::from_corners(
        center.map(|v| f64::from(v.saturating_sub(RADIUS))),
        center.map(|v| f64::from(v.saturating_add(RADIUS))),
    );
    let mut offsets: Vec<_> = index.locate_in_envelope_intersecting(&window)
        .map(|tile| tile.source_offset).collect();
    offsets.sort_unstable();
    offsets
}

// Movement packets carry only the active model window. The complete stable
// source/ID catalog is admission metadata and must not make ordinary movement
// proportional to distant authored content.
fn model_transition(
    objects: &[LayoutObject],
    index: &RTree<IndexedTile>,
    previous: &[usize],
    center: Cell,
    sequence: u64,
) -> (Vec<usize>, JsonValue) {
    let sources = visible_offsets(index, center);
    let order: Vec<_> = sources.iter()
        .map(|&source| objects[source].id.as_str()).collect();
    let added: Vec<_> = sources.iter()
        .filter(|source| previous.binary_search(source).is_err())
        .map(|&source| json!({"source":source,"object":&objects[source]}))
        .collect();
    let receipt = json!({"sources":sources,"order":order,
        "added":added,"sequence":sequence});
    (sources, receipt)
}

struct Window {
    center: Cell,
    sequence: u64,
    // Original authored source indices whose placement metadata the client
    // has already prepared. This is separate from terrain window offsets.
    models: Vec<usize>,
}
pub(super) struct RegionalStream {
    start: usize,
    // Inclusive coverage of each tile, in authored order. Large tiles may
    // overlap a window even when their home cell is outside it.
    bounds: Vec<(Cell, Cell)>,
    index: RTree<IndexedTile>,
    // Prepared but not yet admitted. This is the first sparse, source-indexed
    // visual class for the client delivery contract; collision stays complete.
    model_index: RTree<IndexedTile>,
    // Lightweight source identity for every authored model placement. Initial
    // windows keep these slots while omitting inactive model payloads.
    model_catalog: Vec<(usize, String)>,
    viewers: HashMap<String, Window>,
    revision: String,
}

fn visible(bounds: &[(Cell, Cell)], center: Cell, index: usize) -> bool {
    let (lo, hi) = bounds[index];
    (0..2).all(|i| {
        lo[i] <= center[i].saturating_add(RADIUS) && hi[i] >= center[i].saturating_sub(RADIUS)
    })
}

impl RegionalStream {
    pub(super) fn installed(physics: &PhysicsWorld) -> Option<Self> {
        let map = physics.active_map_definition()?;
        let layout = map.authored_layout.as_ref()?;
        if map.map_id != "binational_practice"
            || map.authored_anchor() != [0, 0]
            || layout.repeat
            || !layout.replaces_base()
        {
            return None;
        }
        let start = layout.objects.iter().position(land)?;
        let end = layout.objects.iter().rposition(land)? + 1;
        // Fall back to a complete snapshot if a new survey changes the schema.
        let mut bounds = Vec::new();
        for o in &layout.objects[start..end] {
            if !land(o) || o.yaw != 0. {
                return None;
            }
            let [x, _, z] = o.position;
            let [w, _, d] = o.size;
            bounds.push((
                cell([x - w / 2., z - d / 2.]),
                cell([x + w / 2., z + d / 2.]),
            ));
        }
        let model_catalog = layout.objects.iter().enumerate()
            .filter_map(|(source, object)| object.model.as_ref()
                .map(|_| (source, object.id.clone())))
            .collect();
        Some(Self {
            start,
            index: tile_index(&bounds),
            model_index: object_index(&layout.objects, |object| object.model.is_some()),
            model_catalog,
            bounds,
            viewers: HashMap::new(),
            revision: physics.map_revision()?.into(),
        })
    }
    pub(super) fn forget(&mut self, id: &str) {
        self.viewers.remove(id);
    }

    fn setup(
        &mut self,
        physics: &PhysicsWorld,
        room: usize,
        id: &str,
        center: Cell,
    ) -> Option<String> {
        if physics.map_revision()? != self.revision {
            return None;
        }
        let layout = physics.active_map_definition()?.authored_layout.as_ref()?;
        let offsets = visible_offsets(&self.index, center);
        let models = visible_offsets(&self.model_index, center);
        let model_order: Vec<_> = models.iter()
            .map(|&source| layout.objects[source].id.as_str()).collect();
        let model_catalog: Vec<_> = self.model_catalog.iter()
            .map(|(source, id)| json!({"source":source,"id":id})).collect();
        let count = offsets.len();
        let terrain_end = self.start + self.bounds.len();
        let mut objects = Vec::with_capacity(layout.objects.len() - self.bounds.len() + count);
        for (source, object) in layout.objects.iter().enumerate() {
            if source >= self.start && source < terrain_end {
                if offsets.binary_search(&(source - self.start)).is_ok() {
                    objects.push(object.clone());
                }
            } else if object.model.is_some() && models.binary_search(&source).is_err() {
                let mut placeholder = object.clone();
                placeholder.model = None;
                objects.push(placeholder);
            } else {
                objects.push(object.clone());
            }
        }
        let selected = layout.with_objects(objects);
        let map = physics.build_map_snapshot(|source, world| {
            source.snapshot_with_layout(world, Some(selected))
        })?;
        self.viewers.insert(
            id.into(),
            Window {
                center,
                sequence: 0,
                models: models.clone(),
            },
        );
        Some(
            json!({"type":"map_snapshot","world_id":room,"data":map,
            "regional_land":{"start":self.start,"count":count,"total":self.bounds.len(),"sequence":0},
            "regional_models":{"sources":models,"order":model_order,
                "catalog":model_catalog,"sequence":0}})
            .to_string(),
        )
    }
}

impl WorldRuntime {
    pub(crate) fn admission_map(&mut self, id: &str, team: Team, enabled: bool) -> String {
        let room = self.game.room_id;
        if let Some(stream) = &mut self.regional_land {
            stream.forget(id);
            if enabled && let Some(map) = self.physics.active_map_definition()
                && let Some(pad) = match team {
                    Team::Red => map.team_spawns.red.first(),
                    Team::Blue => map.team_spawns.blue.first(),
                }
                && let Some(packet) = stream.setup(&self.physics, room, id, cell(pad.world_xz(map.cell)))
            {
                return packet;
            }
        }
        self.physics.map_snapshot_packet(room)
    }

    // Portal sign-in may restore a room before the socket reads snapshot_format.
    // Keep the complete admission until the peer opts in, then install a fresh
    // sequence at its retained body. Never rewind a live viewer on renegotiation.
    pub(crate) fn enable_retained_land(&mut self, id: &str) {
        let Some(stream) = &mut self.regional_land else { return };
        if stream.viewers.contains_key(id) { return; }
        let Some(tx) = self.game.clients.get(id) else { return };
        let Some(vehicle) = self.physics.vehicles.get(id) else { return };
        let Some(body) = self.physics.bodies.get(vehicle.body) else { return };
        let p = body.translation();
        if !p.x.is_finite() || !p.z.is_finite() { return; }
        if let Some(packet) = stream.setup(&self.physics, self.game.room_id, id, cell([p.x, p.z])) {
            let _ = tx.send(packet);
        }
    }

    pub(super) fn stream_regional_land(&mut self) {
        self.update_regional_land(None);
    }

    pub(crate) fn update_regional_land(&mut self, only: Option<&str>) {
        let Some(stream) = &mut self.regional_land else {
            return;
        };
        if stream.viewers.is_empty()
            || self.physics.map_revision() != Some(stream.revision.as_str())
        {
            return;
        }
        let Some(layout) = self
            .physics
            .active_map_definition()
            .and_then(|m| m.authored_layout.as_ref())
        else {
            return;
        };
        let tiles = &layout.objects[stream.start..stream.start + stream.bounds.len()];
        // The ordered, reliable setup queue also carries these deltas. A slow
        // socket that overflows reconnects with a new complete starting window.
        for (id, window) in &mut stream.viewers {
            if only.is_some_and(|viewer| viewer != id) {
                continue;
            }
            let Some(tx) = self.game.clients.get(id) else {
                continue;
            };
            let Some(body) = self
                .physics
                .vehicles
                .get(id)
                .and_then(|v| self.physics.bodies.get(v.body))
            else {
                continue;
            };
            let p = body.translation();
            if !p.x.is_finite() || !p.z.is_finite() {
                continue;
            }
            let next = cell([p.x, p.z]);
            if next == window.center {
                continue;
            }
            let (model_sources, model_receipt) = model_transition(
                &layout.objects, &stream.model_index, &window.models, next, window.sequence + 1);
            let mut order = Vec::new();
            let mut added = Vec::new();
            for i in visible_offsets(&stream.index, next) {
                let tile = &tiles[i];
                order.push(&tile.id);
                if !visible(&stream.bounds, window.center, i) {
                    added.push(tile);
                }
            }
            window.sequence += 1;
            window.center = next;
            window.models = model_sources.clone();
            let _=tx.send(json!({"type":"regional_land","world_id":self.game.room_id,
                "map_revision":stream.revision,"sequence":window.sequence,"order":order,"added":added,
                "regional_models":model_receipt}).to_string());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;
    use tokio::sync::watch;

    fn join(room: &mut WorldRuntime, id: &str, team: Team) -> (crate::outbox::Receiver, Value) {
        let (tx, rx) = crate::outbox::channel();
        let (frames, _) = watch::channel(None);
        let (_, inputs) = watch::channel(None);
        assert_eq!(room.join(id, tx, frames, inputs, Some(team), 8), team);
        let setup = room.admission_map(id, team, true);
        let full = room.physics.map_snapshot_packet(room.game.room_id);
        println!(
            "{id}: full {} bytes, initial {} bytes",
            full.len(),
            setup.len()
        );
        assert!(setup.len() < full.len());
        let packet: Value = serde_json::from_str(&setup).unwrap();
        assert_eq!(packet["regional_land"]["sequence"], 0);
        room.spawn(id, "brz").unwrap();
        (rx, packet)
    }
    fn move_to(room: &mut WorldRuntime, id: &str, x: f32, z: f32) {
        let body = room.physics.vehicles[id].body;
        room.physics.bodies[body].set_translation(rapier3d::na::Vector3::new(x, 50., z), true);
        room.stream_regional_land();
    }
    #[test]
    fn regional_land_index_preserves_order_and_long_tiles_as_distant_content_grows() {
        let mut bounds = vec![
            ([500, 500], [501, 502]),
            ([-100, 9], [100, 10]),
            ([-9, -9], [-9, -9]),
            ([10, 0], [10, 0]),
            ([0, 0], [0, 0]),
            ([i32::MAX, i32::MIN], [i32::MAX, i32::MIN]),
        ];
        let local = visible_offsets(&tile_index(&bounds), [0, 0]);
        assert_eq!(local, vec![1, 2, 4]);
        bounds.extend((1000..5000).map(|x| ([x, 1], [x + 1, 2])));
        let index = tile_index(&bounds);
        assert_eq!(visible_offsets(&index, [0, 0]), local);
        for center in [[1, 0], [-10, 0], [2000, 1], [i32::MAX, i32::MIN]] {
            let expected: Vec<_> = (0..bounds.len()).filter(|&i| visible(&bounds, center, i)).collect();
            assert_eq!(visible_offsets(&index, center), expected);
        }
    }

    #[test]
    fn regional_model_index_preserves_source_ids_rotated_bounds_and_distant_growth() {
        let room = WorldRuntime::new(42, "binational_practice").unwrap();
        let layout = room.physics.active_map_definition().unwrap()
            .authored_layout.as_ref().unwrap();
        let models = |object: &LayoutObject| object.model.is_some();
        let index = &room.regional_land.as_ref().unwrap().model_index;
        let expected: Vec<_> = layout.objects.iter().enumerate()
            .filter_map(|(source, object)| models(object).then_some(source)).collect();
        assert_eq!(expected.len(), 45);
        assert_eq!(expected.first(), Some(&393));
        assert_eq!(expected.last(), Some(&2467));

        for center in [[0, 0], [2, 4], [20, 20], [-4, -12]] {
            let actual = visible_offsets(index, center);
            let linear: Vec<_> = expected.iter().copied().filter(|&source| {
                let (lo, hi) = object_bounds(&layout.objects[source]);
                (0..2).all(|axis| lo[axis] <= center[axis].saturating_add(RADIUS)
                    && hi[axis] >= center[axis].saturating_sub(RADIUS))
            }).collect();
            assert_eq!(actual, linear);
            assert!(actual.windows(2).all(|pair| pair[0] < pair[1]));
            assert!(actual.iter().all(|&source| layout.objects[source].model.is_some()));
        }
        assert_eq!(visible_offsets(index, [0, 0]), expected);
        assert!(visible_offsets(index, [20, 20]).is_empty());

        // A future diagonal model crossing the window edge must be admitted
        // even when its origin is outside the window. Distant authored models
        // do not change the fixed local working set or its source order.
        let mut expanded = layout.objects.clone();
        let mut crossing = layout.objects[393].clone();
        crossing.id = "fixture-crossing-model".into();
        crossing.position = [(RADIUS as f32 + 1.25) * CELL, 0., 0.];
        crossing.size = [512., 20., 20.];
        crossing.yaw = 45.;
        let crossing_source = expanded.len();
        expanded.push(crossing);
        for n in 0..2_000 {
            let mut distant = layout.objects[393].clone();
            distant.id = format!("fixture-distant-model-{n}");
            distant.position = [(100 + n) as f32 * CELL, 0., 100. * CELL];
            expanded.push(distant);
        }
        let expanded_index = object_index(&expanded, models);
        let mut expanded_local = visible_offsets(&expanded_index, [0, 0]);
        assert_eq!(expanded_local.pop(), Some(crossing_source));
        assert_eq!(expanded_local, expected);

        println!("IW1_MODEL_INDEX {}", json!({
            "sourceObjects": expected.len(),
            "sourceIndices": expected,
            "originWindow": visible_offsets(index, [0, 0]).len(),
            "distantWindow": visible_offsets(index, [20, 20]).len(),
            "expandedObjects": expanded.len(),
            "expandedLocal": visible_offsets(&expanded_index, [0, 0]).len(),
            "rotatedCrossingSource": crossing_source,
        }));
    }

    #[test]
    fn regional_model_window_keeps_source_identity_for_two_readers_and_return() {
        let mut room = WorldRuntime::new(42, "binational_practice").unwrap();
        let (mut west, setup) = join(&mut room, "west", Team::Red);
        let (mut east, peer_setup) = join(&mut room, "east", Team::Blue);
        let initial = setup["regional_models"].clone();
        let peer_initial = peer_setup["regional_models"].clone();
        assert_eq!(initial["sequence"], 0);
        assert_eq!(peer_initial["sequence"], 0);
        let initial_sources = initial["sources"].as_array().unwrap();
        assert!(!initial_sources.is_empty());
        assert_eq!(initial_sources.len(), initial["order"].as_array().unwrap().len());
        assert!(initial_sources.windows(2).all(|pair|
            pair[0].as_u64().unwrap() < pair[1].as_u64().unwrap()));
        while west.try_recv().is_ok() {}
        while east.try_recv().is_ok() {}

        move_to(&mut room, "west", 20. * CELL, 20. * CELL);
        let away: Value = serde_json::from_str(&west.try_recv().unwrap()).unwrap();
        assert_eq!(away["regional_models"]["sources"], json!([]));
        assert_eq!(away["regional_models"]["order"], json!([]));
        assert_eq!(away["regional_models"]["added"], json!([]));
        assert!(away["regional_models"].get("catalog").is_none(),
            "the stable authored catalog is admitted once, not repeated on every move");
        assert_eq!(away["regional_models"]["sequence"], 1);
        assert!(east.try_recv().is_err());

        let [x, z] = room.physics.active_map_definition().unwrap().team_spawns.red[0].local;
        move_to(&mut room, "west", x, z);
        let returned: Value = serde_json::from_str(&west.try_recv().unwrap()).unwrap();
        assert_eq!(returned["regional_models"]["sources"], initial["sources"]);
        assert_eq!(returned["regional_models"]["order"], initial["order"]);
        assert!(returned["regional_models"].get("catalog").is_none());
        assert_eq!(returned["regional_models"]["sequence"], 2);
        let payloads = returned["regional_models"]["added"].as_array().unwrap();
        assert_eq!(payloads.len(), initial_sources.len());
        for (payload, (source, id)) in payloads.iter().zip(initial["sources"].as_array().unwrap()
            .iter().zip(initial["order"].as_array().unwrap())) {
            assert_eq!(&payload["source"], source);
            assert_eq!(&payload["object"]["id"], id);
            assert!(!payload["object"]["model"].is_null());
        }
        assert!(east.try_recv().is_err());

        room.detach("west");
        let readmitted: Value = serde_json::from_str(
            &room.admission_map("west", Team::Red, true)).unwrap();
        assert_eq!(readmitted["regional_models"], initial);
        assert!(east.try_recv().is_err());
    }

    #[test]
    fn regional_model_windows_measure_two_reader_union_bytes() {
        let room = WorldRuntime::new(42, "binational_practice").unwrap();
        let layout = room.physics.active_map_definition().unwrap()
            .authored_layout.as_ref().unwrap();
        let index = &room.regional_land.as_ref().unwrap().model_index;
        let west_cell = [-11, -10];
        let east_cell = [14, 7];
        let west = visible_offsets(index, west_cell);
        let east = visible_offsets(index, east_cell);
        assert_eq!(west, vec![621, 626]);
        assert_eq!(east, vec![540, 542]);

        let all: Vec<_> = layout.objects.iter().enumerate()
            .filter_map(|(source, object)| object.model.is_some().then_some(source)).collect();
        let union: std::collections::BTreeSet<_> = west.iter().chain(&east).copied().collect();
        assert_eq!(all.len(), 45);
        assert_eq!(union.len(), 4);
        assert!(west.iter().all(|source| !east.contains(source)));
        let bytes = |sources: &[usize]| sources.iter()
            .map(|&source| serde_json::to_vec(&layout.objects[source]).unwrap().len())
            .sum::<usize>();
        let order = |sources: &[usize]| sources.iter()
            .map(|&source| layout.objects[source].id.as_str()).collect::<Vec<_>>();
        let union_sources: Vec<_> = union.into_iter().collect();
        let total_bytes = bytes(&all);
        let union_bytes = bytes(&union_sources);
        assert!(union_bytes < total_bytes);
        println!("IW1_MODEL_WINDOW_BYTES {}", json!({
            "mapId":"binational_practice",
            "sourceModels":all.len(),
            "sourceSerializedObjectBytes":total_bytes,
            "west":{"cell":west_cell,"sources":west,"order":order(&west),
                "serializedObjectBytes":bytes(&west)},
            "east":{"cell":east_cell,"sources":east,"order":order(&east),
                "serializedObjectBytes":bytes(&east)},
            "twoReaderUnion":{"sources":union_sources,"objects":union_sources.len(),
                "serializedObjectBytes":union_bytes},
        }));
    }

    #[test]
    fn regional_model_transition_bytes_ignore_distant_authored_growth() {
        let room = WorldRuntime::new(42, "binational_practice").unwrap();
        let layout = room.physics.active_map_definition().unwrap()
            .authored_layout.as_ref().unwrap();
        let models = |object: &LayoutObject| object.model.is_some();
        let base_index = object_index(&layout.objects, models);
        let center = [-11, -10];
        let previous = Vec::new();
        let (base_sources, base_receipt) = model_transition(
            &layout.objects, &base_index, &previous, center, 1);
        assert_eq!(base_sources, vec![621, 626]);

        let mut expanded = layout.objects.clone();
        for n in 0..2_000 {
            let mut distant = layout.objects[393].clone();
            distant.id = format!("fixture-distant-model-{n}");
            distant.position = [(100 + n) as f32 * CELL, 0., 100. * CELL];
            expanded.push(distant);
        }
        let expanded_index = object_index(&expanded, models);
        let (expanded_sources, expanded_receipt) = model_transition(
            &expanded, &expanded_index, &previous, center, 1);
        assert_eq!(expanded_sources, base_sources);
        assert_eq!(expanded_receipt, base_receipt);

        let base_bytes = serde_json::to_vec(&base_receipt).unwrap().len();
        let expanded_bytes = serde_json::to_vec(&expanded_receipt).unwrap().len();
        assert_eq!(expanded_bytes, base_bytes);
        assert!(base_receipt.get("catalog").is_none());
        println!("IW1_MODEL_TRANSITION_GROWTH {}", json!({
            "mapId":"binational_practice",
            "cell":center,
            "activeSources":base_sources,
            "activeObjects":base_receipt["added"].as_array().unwrap().len(),
            "baseAuthoredModels":45,
            "expandedAuthoredModels":2045,
            "baseTransitionBytes":base_bytes,
            "expandedTransitionBytes":expanded_bytes,
        }));
    }

    #[test]
    fn regional_model_transition_growth_keeps_two_reader_returns_independent() {
        let room = WorldRuntime::new(42, "binational_practice").unwrap();
        let layout = room.physics.active_map_definition().unwrap()
            .authored_layout.as_ref().unwrap();
        let models = |object: &LayoutObject| object.model.is_some();
        let base_index = object_index(&layout.objects, models);
        let west_cell = [-11, -10];
        let east_cell = [14, 7];
        let empty_cell = [20, 20];
        let west = visible_offsets(&base_index, west_cell);
        let east = visible_offsets(&base_index, east_cell);
        assert_eq!(west, vec![621, 626]);
        assert_eq!(east, vec![540, 542]);

        let mut expanded = layout.objects.clone();
        for n in 0..2_000 {
            let mut distant = layout.objects[393].clone();
            distant.id = format!("fixture-distant-reader-model-{n}");
            distant.position = [(100 + n) as f32 * CELL, 0., 100. * CELL];
            expanded.push(distant);
        }
        let expanded_index = object_index(&expanded, models);
        let transitions: [(&[usize], Cell, u64); 4] = [
            (west.as_slice(), empty_cell, 1),
            (east.as_slice(), empty_cell, 1),
            (&[], west_cell, 2),
            (&[], east_cell, 2),
        ];
        let mut base_bytes = 0;
        let mut expanded_bytes = 0;
        for (previous, center, sequence) in transitions {
            let (base_sources, base_receipt) = model_transition(
                &layout.objects, &base_index, previous, center, sequence);
            let (grown_sources, grown_receipt) = model_transition(
                &expanded, &expanded_index, previous, center, sequence);
            assert_eq!(grown_sources, base_sources);
            assert_eq!(grown_receipt, base_receipt);
            assert!(base_receipt.get("catalog").is_none());
            base_bytes += serde_json::to_vec(&base_receipt).unwrap().len();
            expanded_bytes += serde_json::to_vec(&grown_receipt).unwrap().len();
        }
        assert_eq!(base_bytes, expanded_bytes);
        println!("IW1_MODEL_TWO_READER_GROWTH {}", json!({
            "mapId":"binational_practice",
            "westSources":west,
            "eastSources":east,
            "baseAuthoredModels":45,
            "expandedAuthoredModels":2045,
            "transitionCount":transitions.len(),
            "baseTransitionBytes":base_bytes,
            "expandedTransitionBytes":expanded_bytes,
        }));
    }

    #[test]
    fn regional_model_admission_omits_inactive_payloads_without_losing_source_slots() {
        let mut room = WorldRuntime::new(42, "binational_practice").unwrap();
        // The current installed red spawn's 9-cell radius happens to cover
        // every authored model. Exercise the same initial-snapshot path at a
        // measured bounded window so this regression keeps proving omission
        // when spawn placement changes independently of streaming code.
        let room_id = room.game.room_id;
        let packet: Value = serde_json::from_str(&room.regional_land.as_mut().unwrap()
            .setup(&room.physics, room_id, "west", [-11, -10]).unwrap()).unwrap();
        let window = &packet["regional_land"];
        let models = &packet["regional_models"];
        let start = window["start"].as_u64().unwrap() as usize;
        let count = window["count"].as_u64().unwrap() as usize;
        let total = window["total"].as_u64().unwrap() as usize;
        let objects = packet["data"]["authored_layout"]["objects"].as_array().unwrap();
        let active: std::collections::BTreeSet<_> = models["sources"].as_array().unwrap()
            .iter().map(|source| source.as_u64().unwrap() as usize).collect();
        let catalog = models["catalog"].as_array().unwrap();
        assert_eq!(catalog.len(), 45);
        assert_eq!(active, std::collections::BTreeSet::from([621, 626]));
        for entry in catalog {
            let source = entry["source"].as_u64().unwrap() as usize;
            let local = if source < start { source } else { source - (total - count) };
            assert_eq!(objects[local]["id"], entry["id"]);
            assert_eq!(!objects[local]["model"].is_null(), active.contains(&source));
        }
    }

    #[test]
    fn regional_land_selective_admission_matches_full_snapshot_filter() {
        let mut room = WorldRuntime::new(42, "binational_practice").unwrap();
        let full: Value = serde_json::from_str(&room.physics.map_snapshot_packet(42)).unwrap();
        let stream = room.regional_land.as_mut().unwrap();
        let end = stream.start + stream.bounds.len();
        for center in [[0, 0], [-4, -12], [i32::MAX, i32::MIN]] {
            let mut expected = full["data"].clone();
            let objects = expected["authored_layout"]["objects"].as_array_mut().unwrap();
            let model_sources = visible_offsets(&stream.model_index, center);
            for (source, object) in objects.iter_mut().enumerate() {
                if object["model"].is_object() && model_sources.binary_search(&source).is_err() {
                    object.as_object_mut().unwrap().remove("model");
                }
            }
            let global_count = objects.len() - stream.bounds.len();
            let mut source_index = 0;
            objects.retain(|_| {
                let i = source_index;
                source_index += 1;
                i < stream.start || i >= end || visible(&stream.bounds, center, i - stream.start)
            });
            let count = objects.len() - global_count;
            assert!(count < stream.bounds.len());
            if center == [i32::MAX, i32::MIN] { assert_eq!(count, 0); }
            let packet = stream.setup(&room.physics, 42, "viewer", center).unwrap();
            let actual: Value = serde_json::from_str(&packet).unwrap();
            assert_eq!(actual["data"], expected);
            assert_eq!(actual["regional_land"], json!({"start":stream.start,"count":count,"total":stream.bounds.len(),"sequence":0}));
        }
    }

    #[test]
    fn regional_land_admission_measures_global_and_window_packet_bytes() {
        let mut room = WorldRuntime::new(42, "binational_practice").unwrap();
        let physics = &room.physics;
        let stream = room.regional_land.as_mut().unwrap();
        let legacy_bytes = physics.map_snapshot_packet(42).len();
        let far = stream.setup(physics, 42, "far", [i32::MAX, i32::MIN]).unwrap();
        let mut empty: Value = serde_json::from_str(&far).unwrap();
        assert_eq!(empty["regional_land"]["count"], 0);
        let objects = empty["data"]["authored_layout"]["objects"].as_array_mut().unwrap();
        let globals = objects.len();
        let mut global_groups = std::collections::BTreeMap::new();
        for object in objects.iter() {
            let kind = if object.get("model").is_some_and(|value| !value.is_null()) {
                "model"
            } else if object.get("terrain").is_some_and(|value| !value.is_null()) {
                "terrain"
            } else {
                "parts"
            };
            let row = global_groups.entry(kind).or_insert([0_usize; 2]);
            row[0] += 1;
            row[1] += serde_json::to_string(object).unwrap().len();
        }
        assert_eq!(global_groups.values().map(|row| row[0]).sum::<usize>(), globals);
        assert_eq!(globals + stream.bounds.len(),
            physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap().objects.len());

        // Measure the exact bytes occupied by this array in the serialized
        // packet. Preserve the envelope, collider chunks and all other fields.
        // Use the original serializer for the empty-list and globals cases
        // to avoid reformatting floats during a JSON round trip.
        let empty_map = physics.build_map_snapshot(|source, world| {
            let layout = source.authored_layout.as_ref().unwrap().with_objects(Vec::new());
            source.snapshot_with_layout(world, Some(layout))
        }).unwrap();
        let model_catalog: Vec<_> = stream.model_catalog.iter()
            .map(|(source, id)| json!({"source":source,"id":id})).collect();
        let empty_packet = json!({"type":"map_snapshot","world_id":42,"data":empty_map,
            "regional_land":{"start":stream.start,"count":0,"total":stream.bounds.len(),"sequence":0},
            "regional_models":{"sources":[],"order":[],"catalog":model_catalog,"sequence":0}}).to_string();
        objects.clear();
        assert_eq!(serde_json::from_str::<Value>(&empty_packet).unwrap(), empty);
        let global_bytes = far.len().checked_sub(empty_packet.len()).unwrap();
        assert!(global_bytes > 0);
        for center in [[0, 0], [-4, -12]] {
            let packet = stream.setup(physics, 42, "near", center).unwrap();
            let data: Value = serde_json::from_str(&packet).unwrap();
            let count = data["regional_land"]["count"].as_u64().unwrap() as usize;
            assert!(count > 0 && count < stream.bounds.len());
            assert_eq!(data["data"]["authored_layout"]["objects"].as_array().unwrap().len(), globals + count);
            // The window also changes the decimal count in the envelope.
            let count_growth = count.to_string().len() - 1;
            let terrain_bytes = packet.len().checked_sub(far.len() + count_growth).unwrap();
            assert!(terrain_bytes > 0);
            // Keep the machine-readable receipt visible in the standard CI test run.
            use std::io::Write;
            writeln!(std::io::stdout().lock(), "IW1_ADMISSION_BYTES {}", json!({
                "cell":center, "globals":globals, "tiles":count, "legacyPacket":legacy_bytes,
                "emptyControl":empty_packet.len(), "globalObjectBytes":global_bytes,
                "zeroTilePacket":far.len(), "terrainObjectBytes":terrain_bytes,
                "countFieldGrowth":count_growth, "windowPacket":packet.len(),
                "globalGroups":global_groups.iter().map(|(kind, row)| json!({
                    "kind":kind, "objects":row[0], "sourceObjectBytes":row[1]
                })).collect::<Vec<_>>()
            })).unwrap();
        }
    }

    #[test]
    fn regional_land_independent_windows_return_and_legacy_fallback() {
        let mut room = WorldRuntime::new(42, "binational_practice").unwrap();
        let full = room.physics.map_snapshot_packet(42);
        assert_eq!(room.admission_map("legacy", Team::Red, false), full);
        let (mut a, setup) = join(&mut room, "a", Team::Red);
        let (mut b, _) = join(&mut room, "b", Team::Blue);
        let [x, z] = room
            .physics
            .active_map_definition()
            .unwrap()
            .team_spawns
            .red[0]
            .local;
        let start = setup["regional_land"]["start"].as_u64().unwrap() as usize;
        let count = setup["regional_land"]["count"].as_u64().unwrap() as usize;
        let objects = setup["data"]["authored_layout"]["objects"]
            .as_array()
            .unwrap();
        let initial: Vec<_> = objects[start..start + count]
            .iter()
            .map(|o| o["id"].clone())
            .collect();
        let complete: Value = serde_json::from_str(&full).unwrap();
        let globals = |items: &[Value]| {
            items
                .iter()
                .filter(|o| !o["id"].as_str().unwrap().starts_with("binational-land-"))
                .cloned()
                .collect::<Vec<_>>()
        };
        assert_eq!(
            globals(objects),
            globals(
                complete["data"]["authored_layout"]["objects"]
                    .as_array()
                    .unwrap()
            )
        );
        assert_eq!(
            setup["data"]["collider_chunks"],
            complete["data"]["collider_chunks"]
        );
        while a.try_recv().is_ok() {}
        while b.try_recv().is_ok() {}
        move_to(&mut room, "a", x + CELL, z);
        let packet = a.try_recv().unwrap();
        println!(
            "one-cell delta {} bytes, initial tiles {count}",
            packet.len()
        );
        let delta: Value = serde_json::from_str(&packet).unwrap();
        assert_eq!(delta["sequence"], 1);
        assert_eq!(delta["world_id"], 42);
        assert_eq!(delta["map_revision"], setup["data"]["map_revision"]);
        let order = delta["order"].as_array().unwrap();
        let new_ids: Vec<_> = delta["added"]
            .as_array()
            .unwrap()
            .iter()
            .map(|o| o["id"].clone())
            .collect();
        assert_eq!(
            new_ids,
            order
                .iter()
                .filter(|v| !initial.contains(v))
                .cloned()
                .collect::<Vec<_>>()
        );
        assert!(!new_ids.is_empty() && new_ids.len() < count);
        move_to(&mut room, "a", x + CELL, z);
        assert!(a.try_recv().is_err());
        assert!(b.try_recv().is_err());
        move_to(&mut room, "a", x, z);
        let back: Value = serde_json::from_str(&a.try_recv().unwrap()).unwrap();
        assert_eq!(back["sequence"], 2);
        assert_eq!(back["order"], json!(initial));
        move_to(&mut room, "b", -2000., -6000.);
        assert!(b.try_recv().is_ok() && a.try_recv().is_err());
        assert_eq!(room.physics.map_snapshot_packet(42), full);
        room.detach("b");
        room.leave("a");
        assert!(room.regional_land.as_ref().unwrap().viewers.is_empty());
    }
    #[test]
    fn regional_land_resumes_at_retained_body_before_spawn_ready() {
        let mut room = WorldRuntime::new(42, "binational_practice").unwrap();
        let (mut old, setup) = join(&mut room, "old", Team::Red);
        let (mut peer, _) = join(&mut room, "peer", Team::Blue);
        while old.try_recv().is_ok() {}
        while peer.try_recv().is_ok() {}
        let body = room.physics.vehicles["old"].body;
        let start = *room.physics.bodies[body].translation();
        let west_target = [-10.5 * CELL, -9.5 * CELL];
        let east_target = [14.5 * CELL, 7.5 * CELL];
        move_to(&mut room, "old", west_target[0], west_target[1]);
        let away: Value = serde_json::from_str(&old.try_recv().unwrap()).unwrap();
        assert!(!away["added"].as_array().unwrap().is_empty());
        assert_eq!(away["regional_models"]["sources"], json!([621, 626]));
        assert!(away["regional_models"].get("catalog").is_none());
        move_to(&mut room, "peer", east_target[0], east_target[1]);
        let peer_east: Value = serde_json::from_str(&peer.try_recv().unwrap()).unwrap();
        assert_eq!(peer_east["sequence"], 1);
        assert_eq!(peer_east["regional_models"]["sources"], json!([540, 542]));
        assert!(peer_east["regional_models"].get("catalog").is_none());
        assert!(old.try_recv().is_err());
        let retained = *room.physics.bodies[body].position();
        room.detach("old");

        let (tx, mut rx) = crate::outbox::channel();
        let (frame, _) = watch::channel(None);
        let (social, _) = watch::channel(None);
        let (input_tx, input) = watch::channel(None);
        let socket = crate::server::Connection {
            tx, frame: frame.into(), social, input_tx, input, profile_id: None,
            staging_session: None, world_id: Some(42), garage_departure: None, team: Team::Red,
        };
        room.join("new", socket.tx.clone(), socket.frame.clone(), socket.input.clone(), Some(Team::Red), 8);
        let initial = room.admission_map("new", Team::Red, true);
        let admission: Value = serde_json::from_str(&initial).unwrap();
        assert_eq!(admission["regional_land"], setup["regional_land"]);
        assert_eq!(admission["data"]["map_revision"], setup["data"]["map_revision"]);
        while rx.try_recv().is_ok() {}
        while peer.try_recv().is_ok() {}
        // The peer is also due a delta. Resuming must not advance its sequence.
        let peer_body = room.physics.vehicles["peer"].body;
        room.physics.bodies[peer_body].set_translation(retained.translation.vector, true);
        assert!(room.resume("old", "new", &socket));
        room.spawn("new", "brz").unwrap();
        assert_eq!(room.physics.vehicles["new"].body, body);
        assert_eq!(*room.physics.bodies[body].position(), retained);
        assert!(!room.physics.vehicles.contains_key("old"));
        let first: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
        assert_eq!(first["type"], "regional_land");
        assert_eq!(first, away);
        assert_eq!(first["regional_models"]["sources"], json!([621, 626]));
        let ready: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
        assert_eq!(ready["type"], "spawn_ready");
        assert_eq!(ready["newly_spawned"], false);
        assert!(peer.try_recv().is_err());
        move_to(&mut room, "new", start.x, start.z);
        let peer_away: Value = serde_json::from_str(&peer.try_recv().unwrap()).unwrap();
        assert_eq!(peer_away["sequence"], 2);
        assert_eq!(peer_away["order"], away["order"]);
        assert_eq!(peer_away["regional_models"]["sources"], json!([621, 626]));
        let back: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
        assert_eq!(back["sequence"], 2);
        assert_eq!(back["map_revision"], setup["data"]["map_revision"]);
        assert_eq!(back["world_id"], 42);
        let first_tile = setup["regional_land"]["start"].as_u64().unwrap() as usize;
        let count = setup["regional_land"]["count"].as_u64().unwrap() as usize;
        let objects = setup["data"]["authored_layout"]["objects"].as_array().unwrap();
        let ids: Vec<_> = objects[first_tile..first_tile + count].iter().map(|o| &o["id"]).collect();
        assert_eq!(back["order"], json!(ids));
        move_to(&mut room, "peer", east_target[0], east_target[1]);
        let peer_back: Value = serde_json::from_str(&peer.try_recv().unwrap()).unwrap();
        assert_eq!(peer_back["sequence"], 3);
        assert_eq!(peer_back["regional_models"]["sources"], json!([540, 542]));
        assert!(rx.try_recv().is_err());
        assert!(peer.try_recv().is_err());
        println!("IW1_MODEL_RECONNECT {}", json!({
            "mapId":"binational_practice",
            "westSources":[621,626],
            "eastSources":[540,542],
            "westReconnectSequence":first["sequence"],
            "eastRoundTripSequence":peer_back["sequence"],
            "westReconnectBytes":serde_json::to_vec(&first).unwrap().len(),
            "eastReturnBytes":serde_json::to_vec(&peer_back).unwrap().len(),
        }));
    }

    #[test]
    fn regional_land_late_opt_in_uses_current_cell_once_and_returns_to_original_order() {
        let mut room = WorldRuntime::new(42, "binational_practice").unwrap();
        let (mut rx, setup) = join(&mut room, "driver", Team::Red);
        while rx.try_recv().is_ok() {}
        let body = room.physics.vehicles["driver"].body;
        let start = *room.physics.bodies[body].translation();
        move_to(&mut room, "driver", -2000., -6000.);
        let away: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
        // Recreate a complete admission followed by the first opt-in at the
        // retained position. Compare against the ordinary crossing's order.
        let full = room.admission_map("driver", Team::Red, false);
        assert_eq!(full, room.physics.map_snapshot_packet(42));
        room.enable_retained_land("driver");
        let resumed: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
        let ids = |packet: &Value| {
            packet["data"]["authored_layout"]["objects"].as_array().unwrap().iter()
                .filter(|o| o["id"].as_str().unwrap().starts_with("binational-land-"))
                .map(|o| o["id"].clone()).collect::<Vec<_>>()
        };
        assert_eq!(resumed["regional_land"]["sequence"], 0);
        assert_eq!(resumed["data"]["map_revision"], away["map_revision"]);
        assert_eq!(json!(ids(&resumed)), away["order"]);
        room.enable_retained_land("driver");
        room.stream_regional_land();
        assert!(rx.try_recv().is_err());
        move_to(&mut room, "driver", start.x, start.z);
        let back: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
        assert_eq!(back["sequence"], 1);
        assert_eq!(back["order"], json!(ids(&setup)));
    }

    #[test]
    fn regional_land_never_filters_editor_or_legacy_rooms() {
        let installed = WorldRuntime::new(7, "binational_practice").unwrap();
        let mut editor = WorldRuntime::from_parts(installed.game, installed.physics);
        assert_eq!(
            editor.admission_map("a", Team::Red, true),
            editor.physics.map_snapshot_packet(7)
        );
        let mut legacy = WorldRuntime::new(8, "harbor_loop").unwrap();
        assert_eq!(
            legacy.admission_map("a", Team::Red, true),
            legacy.physics.map_snapshot_packet(8)
        );
        assert_eq!(cell([-0.1, 512.]), [-1, 1]);
        assert!(visible(&[([-20, 0], [-9, 1])], [0, 0], 0));
    }
}
