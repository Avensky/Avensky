//! Bounded editor requests against the exact compiled San Diego–Baja world.
//! The wire carries complete metadata and full object upserts, not executable
//! patches or arbitrary file references. Persistence receives a full document.
use std::{collections::{HashMap, HashSet}, sync::OnceLock};
use serde::Deserialize;
use serde_json::Value;
use sha2::{Digest, Sha256};

const MAP_ID: &str = "binational_practice";
const BASE_BYTES: &[u8] = include_bytes!("../assets/blocks/binational_practice_colliders.json");
const MAX_REQUEST_BYTES: usize = 1024 * 1024;
const MAX_DOCUMENT_BYTES: usize = 2 * 1024 * 1024;
pub(super) const MAX_SUBMITTED_OBJECTS: usize = 2048;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct InstalledBase {
    map_id: String,
    sha256: String,
    remove: Vec<String>,
}

#[derive(Debug)]
pub(super) struct ResolvedEditorDocument {
    pub document: Value,
    /// True only after the exact compiled base and every merge operation passed.
    pub uses_installed_base: bool,
}

fn base_document() -> &'static Value {
    static DOCUMENT: OnceLock<Value> = OnceLock::new();
    DOCUMENT.get_or_init(|| serde_json::from_slice(BASE_BYTES)
        .expect("valid compiled binational editor base"))
}

pub(super) fn compiled_base_sha256() -> &'static str {
    static SHA: OnceLock<String> = OnceLock::new();
    SHA.get_or_init(|| format!("{:x}", Sha256::digest(BASE_BYTES)))
}

fn identifier(value: &str) -> bool {
    !value.is_empty() && value.len() <= 96
        && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

fn byte_count(value: &Value) -> Result<usize, String> {
    serde_json::to_vec(value).map(|bytes| bytes.len()).map_err(|_| "Invalid editor document.".into())
}

/// No disk reads, URLs, alternate map roots, or caller-controlled base content.
/// Authorization and editor-slot checks remain the caller's responsibility and
/// run before this resolver. Normal schema and collision checks run afterwards.
pub(super) fn resolve(request: &Value) -> Result<ResolvedEditorDocument, String> {
    if byte_count(request)? > MAX_REQUEST_BYTES {
        return Err("Editor request exceeds the 1 MiB transport budget.".into());
    }
    let document = request.get("document").ok_or("Export a valid editor document.")?;
    let mut resolved = document.clone();
    let uses_installed_base = if let Some(value) = request.get("installed_base") {
        let base: InstalledBase = serde_json::from_value(value.clone())
            .map_err(|_| "Invalid installed editor base reference.")?;
        if base.map_id != MAP_ID {
            return Err("Choose the compiled binational editor base.".into());
        }
        if base.sha256 != compiled_base_sha256() {
            return Err("Installed editor base changed. Refresh the editor page and try again.".into());
        }
        if document.get("map_id").and_then(Value::as_str) != Some(MAP_ID)
            || document.get("authored_layout").and_then(|layout| layout.get("map_id")).and_then(Value::as_str) != Some(MAP_ID) {
            return Err("Installed editor base and document map IDs must match.".into());
        }
        let upserts = document.get("authored_layout").and_then(|layout| layout.get("objects"))
            .and_then(Value::as_array).ok_or("Installed editor changes need an authored object array.")?;
        if upserts.len() > MAX_SUBMITTED_OBJECTS {
            return Err("Live editor tests allow up to 2048 submitted authored pieces.".into());
        }
        let originals = base_document()["authored_layout"]["objects"].as_array()
            .expect("compiled binational base has authored objects");
        let original_ids: HashSet<&str> = originals.iter().map(|object| object["id"].as_str()
            .expect("compiled binational object has an ID")).collect();
        let mut removals = HashSet::new();
        for id in &base.remove {
            if !identifier(id) || !removals.insert(id.as_str()) {
                return Err("Installed editor removals need unique valid object IDs.".into());
            }
            if !original_ids.contains(id.as_str()) {
                return Err("An installed editor removal does not exist in the compiled base.".into());
            }
        }
        let mut replacements = HashMap::new();
        for object in upserts {
            let id = object.get("id").and_then(Value::as_str)
                .filter(|id| identifier(id)).ok_or("Installed editor changes need valid object IDs.")?;
            if replacements.insert(id, object).is_some() {
                return Err("Installed editor changes contain a duplicate object ID.".into());
            }
            if removals.contains(id) {
                return Err("An installed editor object cannot be removed and replaced together.".into());
            }
        }
        // Existing IDs retain their order. New IDs are appended in wire order,
        // so hash-map iteration cannot reorder physics ownership or saved data.
        let mut objects = Vec::with_capacity(originals.len() + upserts.len());
        for object in originals {
            let id = object["id"].as_str().unwrap();
            if !removals.contains(id) {
                objects.push(replacements.get(id).copied().unwrap_or(object).clone());
            }
        }
        objects.extend(upserts.iter().filter(|object| !original_ids.contains(object["id"].as_str().unwrap())).cloned());
        resolved["authored_layout"]["objects"] = Value::Array(objects);
        true
    } else { false };
    if byte_count(&resolved)? > MAX_DOCUMENT_BYTES {
        return Err("Editor document exceeds the alpha budget.".into());
    }
    Ok(ResolvedEditorDocument { document: resolved, uses_installed_base })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn request() -> Value {
        let mut document = base_document().clone();
        document["authored_layout"]["objects"] = json!([]);
        json!({"action":"editor_apply", "document":document,
            "installed_base":{"map_id":MAP_ID,"sha256":compiled_base_sha256(),"remove":[]}})
    }

    fn box_object(index: usize) -> Value {
        json!({"id":format!("editor-added-box-{index}"),"name":"Editor test box","piece":"wall",
            "position":[0,0,0],"size":[1,1,1],"yaw":0,"color":"#808080","solid":true,"locked":false,
            "parts":[{"shape":"box","position":[0,0.5,0],"size":[1,1,1],"solid":true}]})
    }

    #[test]
    fn installed_editor_base_restores_the_complete_world_with_stable_object_order() {
        let mut wire = request();
        assert!(byte_count(&wire).unwrap() < 4096);
        let untouched = resolve(&wire).unwrap();
        assert!(untouched.uses_installed_base);
        assert_eq!(&untouched.document, base_document());
        let source = base_document()["authored_layout"]["objects"].as_array().unwrap();
        let mut replacement = source[1].clone();
        replacement["name"] = json!("Edited installed object");
        let added = box_object(0);
        wire["document"]["authored_layout"]["objects"] = json!([replacement, added]);
        wire["document"]["authored_layout"]["title"] = json!("Edited regional title");
        wire["installed_base"]["remove"] = json!([source[0]["id"]]);
        let result = resolve(&wire).unwrap();
        let mut expected = base_document().clone();
        expected["authored_layout"]["title"] = json!("Edited regional title");
        let objects = expected["authored_layout"]["objects"].as_array_mut().unwrap();
        objects.remove(0);
        objects[0] = replacement;
        objects.push(added);
        assert_eq!(result.document, expected, "all unrelated records and metadata must remain exact");
    }

    #[test]
    fn installed_editor_base_rejects_stale_foreign_ambiguous_and_malformed_changes() {
        let initial = request();
        let first = base_document()["authored_layout"]["objects"][0].clone();
        for case in 0..13 {
            let mut wire = initial.clone();
            match case {
                0 => wire["installed_base"]["sha256"] = json!("0".repeat(64)),
                1 => wire["installed_base"]["map_id"] = json!("road_precision"),
                2 => wire["installed_base"]["url"] = json!("/tmp/map.json"),
                3 => wire["document"]["map_id"] = json!("road_precision"),
                4 => wire["document"]["authored_layout"]["map_id"] = json!("road_precision"),
                5 => wire["installed_base"]["remove"] = json!(["missing-base-object"]),
                6 => wire["installed_base"]["remove"] = json!([first["id"], first["id"]]),
                7 => wire["document"]["authored_layout"]["objects"] = json!([first, first]),
                8 => {
                    wire["installed_base"]["remove"] = json!([first["id"]]);
                    wire["document"]["authored_layout"]["objects"] = json!([first]);
                },
                9 => wire["document"]["authored_layout"]["objects"] = json!([{"id":""}]),
                10 => wire["document"]["authored_layout"]["objects"] = json!([{"id":"../object"}]),
                11 => wire["installed_base"] = Value::Null,
                _ => wire["document"]["authored_layout"]["objects"] = Value::Null,
            }
            assert!(resolve(&wire).is_err(), "invalid change case {case}");
        }
        let mut excessive = initial;
        excessive["document"]["authored_layout"]["objects"] = Value::Array((0..2049).map(box_object).collect());
        assert!(byte_count(&excessive).unwrap() <= MAX_REQUEST_BYTES);
        assert!(resolve(&excessive).unwrap_err().contains("2048 submitted"));
    }

    #[test]
    fn installed_editor_base_keeps_wire_resolved_and_native_geometry_limits() {
        let full = json!({"action":"editor_apply","document":base_document()});
        assert!(resolve(&full).unwrap_err().contains("1 MiB transport"));
        let mut wire = request();
        let mut large = box_object(0);
        large["annotation"] = json!("x".repeat(800_000));
        wire["document"]["authored_layout"]["objects"] = json!([large]);
        assert!(byte_count(&wire).unwrap() <= MAX_REQUEST_BYTES);
        assert!(resolve(&wire).unwrap_err().contains("document exceeds"));

        // Exercise the same validation path as alpha_sessions after proof and merge.
        let validate = |wire: &Value| {
            let resolved = resolve(wire).unwrap();
            let file = serde_json::from_value(resolved.document).unwrap();
            crate::world::block_colliders::validate_block_collider_source(file, resolved.uses_installed_base)
        };
        validate(&request()).expect("the installed candidate itself fits");

        let mut pieces = request();
        let added = 3585 - base_document()["authored_layout"]["objects"].as_array().unwrap().len();
        pieces["document"]["authored_layout"]["objects"] = Value::Array((0..added).map(box_object).collect());
        assert!(validate(&pieces).unwrap_err().to_string().contains("3584 pieces"));

        // A compact delta of one slot can still contribute 7,938 physical faces.
        let mut shapes = request();
        let mut terrain = box_object(0);
        terrain["piece"] = json!("terrain-grid");
        terrain["parts"] = json!([]);
        let points: Vec<_> = (0..4096).map(|i| [
            ((i % 64) as f32 - 32.) / 64., 0., ((i / 64) as f32 - 32.) / 64.
        ]).collect();
        terrain["terrain"] = json!({"surface":"grass","columns":64,"points":points});
        // Leave room for the full grid in this test delta. Otherwise a larger
        // installed map can hit the byte limit before native shape validation.
        // Remove the fewest bulky objects needed, and prove the remainder
        // is valid before adding all 7,938 faces. The base stays untouched.
        let source = base_document()["authored_layout"]["objects"].as_array().unwrap();
        let mut sizes: Vec<_> = source.iter().map(|o| (byte_count(o).unwrap(), &o["id"])).collect();
        sizes.sort_by_key(|(size, _)| std::cmp::Reverse(*size));
        let mut total = byte_count(base_document()).unwrap() + byte_count(&terrain).unwrap() + 1;
        for (size, id) in sizes {
            if total <= MAX_DOCUMENT_BYTES { break; }
            shapes["installed_base"]["remove"].as_array_mut().unwrap().push(id.clone());
            total -= size + 1;
        }
        validate(&shapes).expect("trimmed test layout must fit before adding the grid");
        shapes["document"]["authored_layout"]["objects"] = json!([terrain]);
        assert!(validate(&shapes).unwrap_err().to_string().contains("shape budget"));
        let mut ordinary = request();
        ordinary.as_object_mut().unwrap().remove("installed_base");
        let result = resolve(&ordinary).unwrap();
        assert!(!result.uses_installed_base);
        assert_eq!(result.document, ordinary["document"]);
    }
}
