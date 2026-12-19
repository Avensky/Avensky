include!("server_modules.rs");

// Only this separately named binary links the public synthetic catalog.
// The Cargo feature enables this target; it never selects production content.
const SHOPPING_MALL_DESCRIPTOR: &[u8] = include_bytes!("../tests/fixtures/public-mall-catalog.json");
const PUBLIC_TEST_WORLD: bool = true;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    anyhow::ensure!(std::env::args_os().len() == 1,
        "Public fixture server does not accept command-line options");
    anyhow::ensure!(std::env::var("AVENLAB_ENV").as_deref() == Ok("staging"),
        "Public fixture server requires AVENLAB_ENV=staging to exercise real staging authentication");
    let bind = std::env::var("AVENLAB_BIND")
        .map_err(|_| anyhow::anyhow!("Public fixture server requires an explicit loopback AVENLAB_BIND"))?;
    let address: std::net::SocketAddr = bind.parse()
        .map_err(|_| anyhow::anyhow!("Public fixture server requires a numeric loopback AVENLAB_BIND"))?;
    anyhow::ensure!(address.ip().is_loopback(),
        "Public fixture server refuses a non-loopback AVENLAB_BIND");
    anyhow::ensure!(std::env::var_os("AVENSKY_MALL_COLLISION_PATH").is_some_and(|path| !path.is_empty()),
        "Public fixture server requires an explicit public AVENSKY_MALL_COLLISION_PATH");
    println!("AvenLab PUBLIC TEST FIXTURE: synthetic mall geometry; loopback only; never deploy this binary");
    // All guards run before capacity-bench dispatch, data loading or listeners.
    server_runtime::run().await
}
