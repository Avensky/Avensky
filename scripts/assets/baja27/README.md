# Tacoma Baja No. 27

Build the workshop Trophy Truck from the already registered private 2024 TRD Pro. This recipe contains the procedural single cab, long bed, hardware, race markings and wishbone rig. The donor and all derived GLBs stay private. No recording drives this version. It retains the door and tailgate clips and consumes the game's wheel samples.

## Rebuild in a private working directory

Use Blender 4.3.2 and Python 3.12 with NumPy 2.3.5, SciPy 1.17.0 and Matplotlib 3.10.8. Run these commands from this directory with a fresh private output directory.

```sh
blender -b --factory-startup -t 6 --python-exit-code 1 -P SprintHardware.py -- "$PRIVATE/kit.glb"
OPENBLAS_CORETYPE=HASWELL OPENBLAS_NUM_THREADS=1 python build.py "$PRIVATE/donor.glb" "$PRIVATE/kit.glb" "$PRIVATE/trophy.glb"
```

The builder verifies the registered donor, original TRD frame and fitted cab by SHA-256. It then compares the ten embedded images byte-for-byte by digest, checks all 217 primitive layouts against the workshop reference, and checks the rig and clips. Exporter versions may reorder triangles. Only register the exact size and SHA-256 from a full private readback of the resulting GLB.

## Release

The main-branch publisher uses the staging role and one immutable digest object. No model is included in Git or uploaded as a workflow artifact. Check the publisher receipt before adding the model to the private asset registry. Preserve the existing Baja ID, source, saved customization and server profile. To roll back, remove only the No. 27 entry from the active registry and redeploy.
