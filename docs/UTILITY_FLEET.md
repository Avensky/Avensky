# Utility fleet and garage review

## Recovery

The red Sierra HD rollback has an alpha pass for the low-angle workshop demonstration on level ground. The second stage stops at 50% with a 3.5° deck and a stock-height BRZ. Keep full extension available for comparison. The registered Sierra 2500 HD double cab remains the pickup. The rollback still needs an in-world chassis, loaded braking, slope and multiplayer checks before rollout.

## Garage

- **Road** keeps the Sierra 1500 AT4X and civilian patrol donors. **Utility** includes the Sierra 2500 HD and work pickups. **All** groups Sierra builds together. Choose **Body kits → Complete builds** to switch between available versions. The Tacoma work builds share a family with the TRD Pro. The No. 27 racing chassis stays separate.
- **Law** collects patrol vehicles, installed patrol kits and military equipment. Aircraft and naval units remain in their original tabs too. Selecting a patrol donor leaves its existing equipment in place. Use **Body kits** to change it. Future agency liveries and equipment that share the same chassis belong under that vehicle.
- Group only vehicles the current garage can access. Keep ownership, favorites, saved builds, launch IDs and vehicle fit data independent. New paint or bolt-on equipment can reuse the same vehicle ID.

## Equipment inspection

Choose **Utility → Customize** with the exterior visible. Rotate the vehicle to inspect the hardware. Each control appears when its matching model loads. Leaving inspection restores the parked pose.

| Vehicle | Inspection |
| --- | --- |
| Bucket Truck | Extend all four stabilizers, raise both level baskets, then reverse the sequence. |
| Garbage Truck | Check the rear hopper and paired hydraulic rams at closed, halfway and open. |
| Box truck | Unfold the platform, open the rear doors, stop at the cargo floor and lower to the ground. |
| Dry van trailer and Sprinter | Check both rear cargo doors. Check the Sprinter artwork on the side panels. |
| Work Van, box truck, car carrier, bucket and garbage trucks | Inspect the tinted cab panes alongside the original bodywork. |

Garage inspection leaves the driving controls unchanged. The box lift, bucket, hopper, dry van doors and Sprinter doors were checked visually on staging. Check on a physical phone separately. The ambulance still needs donor inspection, fit and registration before it appears in Utility.

## Operating parked equipment in the world

Use a released Box Truck, Bucket Truck, Garbage Truck, Dry Van Semi, Sprinter or Silverado Centennial. Stop on level ground, take your foot off the accelerator and set the parking brake. The control panel waits for the server to confirm the brake or Park gear. Hold **I** to deploy and **K** to return, or hold the labeled touch buttons. Release to pause. The Box Truck stops at cargo-floor height in both directions. Release and press again to go past the floor.

On the Centennial, **Open bed** raises the camper glass before lowering the tailgate. **Close bed** reverses the order. With the open-bed fitting installed, the tailgate moves from the start. Full travel takes 2.2 seconds. The driver controls the bed in Free Drive independently of the garage preview.

Leaving Park with the brake released stows the equipment. Drive stays locked until the hardware returns and the accelerator is released. The usual headlight key works on the road and while parked with the equipment stowed. The server rejects deployments with fewer than four tires supported, excessive roll or motion, or stale input. Players nearby see the same equipment position. Clients connected to an older server continue to drive without these controls.

These actions move the equipment only. Carrying physical cargo or riders, freight payouts and on-foot loading need separate integration. Check both a local driver and a nearby observer on staging, including handoff, reset and reconnect.

## Shared alloy finish

The fleet alloy standard is applied at runtime to the measured rim slots of the
11 pickup/recovery models, city bus, garbage truck, three heavy trucks, medium
truck, stage van, dry-van semi and Silverado ambulance. The TRX and crew Raptor
use the same policy on their full and distance models. Only identified driving
corners are treated on the pickup models; the Baja Sprint's bed spares are
unchanged. The semi's existing packed wheel splitter retains the same rim
geometry and material policy. Shared wheel atlases use radial and luminance
coverage, not global PBR changes; the ambulance also gates the outboard face.
No model bytes, maps, wheel rig, body paint, decals, optical components, equipment
or suspension settings are replaced.

Verify on staging in Utility and pickup previews and on the actual road model:
rotate to both sides in daylight and at night, inspect rims and tread separately,
then steer and roll the vehicle. Check the ambulance's existing door, wheel,
lights and siren behavior remains intact. The Tatra 815 and forklift require
a separate material isolation pass; do not apply an unmasked alloy treatment
to their shared textures. Headless geometry and shader contract tests are not
visual or live driving evidence.
