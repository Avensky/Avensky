# World entry

`worldEntryReadiness.ts` checks the selected session and scene. `FirstFrameReady.ts` waits for that scene and the driver shaders to be ready across two frames before it clears the loading screen. Its deadline runs outside the world’s Suspense boundary so a stalled asset can still trigger recovery.
