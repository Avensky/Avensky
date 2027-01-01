# Coronado Avenue to the Palm flyover

The two entrances at Outer Road share the I-5 North loop. Follow the right-hand freeway lane under Coronado, past the Palm exit and beneath the upper flyover. Test the Palm exit separately, then drive both lanes from Palm over the freeway. A ray cast down from above the bridge can miss the lower road entirely.

## Elevation controls

The generator uses the 1:1 regional frame in metres. Ground controls come from USGS San Diego County D24 tiles 11SMS491604, 11SMS491605 and 11SMS492604. Subtract 0.765 m from NAVD88 once. The freeway bend uses county alignment stations. The entrance follows an aerial trace and the deck uses separate bridge returns. The covered freeway section between Z 15460 and 15490 is interpolated. The merge, approaches and northern tie use smooth transitions to the adjoining roads. These fitted sections are estimates.

## Rebuild

Use the shared cache with GDAL, NumPy and SciPy. Omit the first command when the saved ground controls are unchanged. With Node 24, run the builds in order from the repository root. The lower and upper road generators both update the shared crossing.

```sh
python3 scripts/gis/i5-north-grade.py /path/to/cache --fetch
world=avenlab-server/src/world
node frontend/scripts/build-i5-north.mjs "$world"
node frontend/scripts/build-palm-flyover.mjs "$world"
out=$(mktemp -d)
node frontend/build-palm-blocks.mjs "$out"
cp "$out/palmExit4.json" "$out/palmExit4Paint.json" "$world/"
node frontend/scripts/build-i5-north.mjs --check
node frontend/scripts/build-palm-flyover.mjs --check
node frontend/build-palm-blocks.mjs --check
node --test frontend/tests/regional-palm-{i5-north-grade,flyover-lidar,north-drive-profile}.test.mjs
```

## Drive check

Use the installed staging world. Start at Outer Road, repeat from eastbound Coronado and keep the vehicle on the intended level at every crossing. Check both tires across the streaming boundary, the merge and the exit seam. Watch for soil through the road, hovering tires, contact with the deck above or a jump to the upper road. Check the opposite loop under the low end of the skew bridge. Record the published revision and the first failing position on each drive.
