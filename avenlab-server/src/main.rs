include!("server_modules.rs");

// This deployed binary always uses the committed production catalog. No CLI,
// environment variable or Cargo feature can select the public test catalog.
const SHOPPING_MALL_DESCRIPTOR: &[u8] = include_bytes!("assets/models/shopping-mall.json");

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    server_runtime::run().await
}
