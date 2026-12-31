# Avensky street tools

Download **avensky-street-tools** from the [latest successful package run](https://github.com/Avensky/Avensky/actions/workflows/offline-street-tools.yml). Extract the whole ZIP to keep the shared files together.

Use Node 24 to run the World Editor street generator from this folder. The generator includes the street traces and terrain. It works offline without installing any packages, starting the game or signing in.

```sh
node build-streets.mjs my-district recipe.json
```

Choose a new output folder each time. Compare your result with **district**, the baseline built and checked before packaging. Edit a copy of recipe.json to choose the streets with two lanes per direction, select local stop signs and approach lamps, set the estimated Coronado crest in metres from 58 through 74, or set spawn to `bridge` or `district`. The five-lane deck is separate from the local streets until the ramps have been connected. The Silver Strand profile is in strand-grade.json. To work in 3D, use World Editor → My world → Real streets · Barrio Logan in the game. Generation leaves Free Drive unchanged.

## Larger street networks

For county data use Python 3.11 and a local copy of the public 2025 Census TIGER/Line San Diego edges ZIP. The archive is only needed for this step. Run in this folder, omitting the repository prefix shown in street-inventory.md.

```sh
python3 logan-census.py tl_2025_06073_edges.zip --index > county.ndjson
python3 verify-street-index.py county.ndjson --out-dir first-review
node south-bay-ground.mjs county.ndjson > south-bay.ndjson
```

Use Command Prompt on Windows for these redirects. If your interpreter is named python, use that spelling. See street-inventory.md for the source link, survey attributions and review format. Terrain estimates describe the ground under the routes. Preserve bridge openings and keep the surveyed height of the road surface separate. The inventory and review tools have no publication step.
