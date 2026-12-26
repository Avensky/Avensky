# Logan Heights private driveway

Use a disposable private copy without Git metadata. The local server replaces the authored layout in memory. Never publish the generated layout, build output, survey tile or models. No shared spawn, account, live events or street connection. The local vertical origin is provisional.

## Rebuild

Start at the repository root on this branch with the approved private Logan kit installed (catalog and collider registration included), server prerequisites, frontend dependencies, Node 24 and Python with Pillow and NumPy. Supply the authorized 487618 TIFF beside fit.py. Keep Python assertions enabled. Use a fresh output directory for each build.

    node --test frontend/tests/logan-site.test.mjs
    cd scripts/logan-playtest
    python fit.py
    python check.py
    node export.mjs
    python stage.py
    cd ../..
    cargo build --locked --manifest-path logan-server/Cargo.toml --bin avenlab-server --target-dir logan-build
    python scripts/logan-playtest/smoke.py logan-build/debug/avenlab-server.exe
    node scripts/logan-playtest/client.mjs logan-build/debug/avenlab-server.exe PATH_TO_HOME_GLB PATH_TO_BRZ_GLB
    logan-build/debug/avenlab-server.exe

Open http://127.0.0.1:49273 locally. Walk with WASD, drag to look, Shift to run. E enters or exits. W drives, A/D steer, Space brakes and S reverses. R restarts. Close the server to finish.

## Review gates

The survey script reproduces the original search. The fit uses a 32.26 m local NAVD88 reference, an 8 by 17 m ramp and a 20 by 16 m apron. The test checks each shared grid edge, grade, and a deliberately mismatched vertex. Native smoke covers walking, entry, braking on the apron, reverse, reset and split handshake handling. The local camera is first person on foot. The pool is visual only.

Checkpoint evidence comes from an isolated development checkout with private registration. Rebuild against the exact branch before integration. Validate the actual editor, avatar, collision, return to draft, touch controls and authoritative world transform separately. No fallback to the compressed map.
