// Compile only as a test in a disposable Cargo project. Run the real server
// expansion without starting the server or registering a new shipping target.
include!("../../avenlab-server/src/main.rs");

#[test]
fn export_guardrail_masks() {
    use world::authored_layout::{AuthoredLayout, PartShape};
    let input = std::fs::read("layouts.json").unwrap();
    let mut layouts: Vec<AuthoredLayout> = serde_json::from_slice(&input).unwrap();
    let mut rows = Vec::new();
    for layout in &mut layouts {
        world::rails::expand(layout);
        let rails: Vec<_> = layout.objects.iter()
            .filter(|item| world::rails::metal(&item.piece))
            .map(|item| (&item.id, &item.piece, item.solid,
                item.parts.iter().filter(|p| p.solid && matches!(p.shape, PartShape::Box)).count()))
            .collect();
        rows.push(rails);
    }
    std::fs::write("masks.json", serde_json::to_vec(&rows).unwrap()).unwrap();
}
