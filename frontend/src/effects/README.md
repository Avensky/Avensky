# Cameras and active effects

`Cameras.tsx` selects the driving and inspection views. `RotatingCamera.tsx` controls automatic rotation and resumes after manual orbit input.

## How to edit

Camera defaults and preferences live in `store/presentation` and `store/preferences`. Route inspection changes through the shared input controls. Keep frame callbacks off when their scene is unmounted.
