"""Prepare a disposable server next to the private checkout. Refuse reuse."""
from pathlib import Path
from shutil import copytree, copyfile, ignore_patterns

here = Path(__file__).resolve().parent
root = here.parents[1]
dest = root/"logan-server"
if not (here/"local.json").is_file():
    raise SystemExit("Generate local.json first")
copytree(root/"avenlab-server", dest, ignore=ignore_patterns("target",".git",".env*"))
src = dest/"src"
def change(name, before, after):
    path = src/name
    text = path.read_text(encoding="utf8")
    if text.count(before)!=1 or after in text:
        raise RuntimeError(f"Unexpected source in {name}")
    path.write_text(text.replace(before,after),encoding="utf8")

change("server.rs","mod alpha_sessions;","pub(crate) mod alpha_sessions;")
for fn in ("prepare_logan_home","check_logan_driveway"):
    change("server/alpha_sessions.rs","fn "+fn+"(","pub(crate) fn "+fn+"(")
main = src/"main.rs"
prefix, marker, _ = main.read_text(encoding="utf8").partition("#[tokio::main]")
if not marker or (src/"local.rs").exists():
    raise RuntimeError("Unexpected entry point")
main.write_text(prefix+"mod local; fn main()->anyhow::Result<()> {local::start()}\n",encoding="utf8")
copyfile(here/"local.rs",src/"local.rs")
