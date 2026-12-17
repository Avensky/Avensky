include!("server_modules.rs");

// This deployed binary always uses the committed production catalog. No CLI,
// environment variable or Cargo feature can select the public test catalog.
const SHOPPING_MALL_DESCRIPTOR: &[u8] = include_bytes!("assets/models/shopping-mall.json");

// Only the Rust test harness may adapt installed private references here. The
// production binary remains false even when Cargo builds the fixture target.
#[cfg(any(test, feature = "public-integration-server"))]
const PUBLIC_TEST_WORLD: bool = cfg!(test);

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    server_runtime::run().await
}
