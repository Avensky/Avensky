"""Shared acceptance criteria for intake, staging reports and alpha decisions."""

POLICY = "vehicle-alpha-v2"

# One independently reviewable result per key. An absent check is never a pass.
CHECKS = {
    "identity": ("Source and build", "Confirm usage rights, source revision, released model and every detail tier. Identify the base, installed kits and passenger role. Retest every supported configuration."),
    "fit": ("Geometry and performance", "Check scale, axes, named sockets, grounded pivots, panel seams, normals, glass, collision, damage and repair. Compare frame time, draw calls, decoded texture memory and streaming on the same route against the project budgets."),
    "portrait": ("Vehicle cards", "Check each build, kit and saved finish on a cold and warm garage. Use the fitted model and shared 512 × 300 camera, 48° from the nose and 12° above. The front must be closer and face screen-right. Never mirror the image. Review the full contact sheet, lettering, crop, scale, lighting and sharpness, including cached and fallback portraits. No generic outlines, initials, wrong trims or stale photos in normal use. Verify narrow phones, landscape and desktop. A neutral error fallback must recover."),
    "handoff": ("Preview continuity", "Record the card, first visible exterior and interactive detail. Use a single viewer and skip any lower stage already superseded. Retain the last valid view of this selection until its replacement can draw. Preserve framing, orbit, zoom, stance, paint, wheels, equipment and lighting. Reject flashes, duplicate shells, regressions and controls for unloaded parts."),
    "reuse": ("Asset reuse", "Show which requests, decodes, geometry, textures and prepared parts survive each transition. Card browsing alone must not load a model or create a renderer. Coalesce duplicate work. Skip unused traffic meshes. Reuse compatible resources, isolate editable materials and release only owned resources. Record replacement bytes separately from actual incremental upgrades."),
    "preview_cost": ("Loading and recovery", "Trace cold, warm and rapid A to B to A browsing, inspection, customization, Back and reopening. Test slow or failed requests and retry. Prevent stale completions, wasted queued work and repeated loading of resident detail. Measure bytes, decodes, peak memory, frame time, first usable view and time to interactive detail on desktop and a physical phone against the same baseline."),
    "branding": ("Original identity", "Remove or redesign real names, logos, emblems, badges and donor graphics on garage cards, thumbnails, bodywork, glass, instruments, steering, seat stitching, hubs, tires, plates, equipment and every alternate finish. Check both sides and every detail tier."),
    "surface": ("Texture quality", "Check close-ups and motion in daylight, rain and darkness. Sample the actual UV footprints. Eliminate blur, blank surfaces, stretched or transparent islands, seams, shimmer, baked highlights and wrong color space. Inspect fenders, trim, mirrors, cabin and moving panels."),
    "exchange": ("Shared texture system", "Use fleet material roles with consistent UV scale, sampling, transparency, color space, channel packing, normal direction, texel density and mip levels. Swap each applicable finish or texture set onto a second compatible host and back. Verify masks, trim, glass and lighting stay isolated. No per-car copies of shared maps."),
    "optics": ("Physical lamp assemblies", "Check real lenses, housings, reflectors, emitters and mounting points on both sides at all detail levels. Confirm correct colors, occlusion and falloff, no painted beams, stuck glow, leaks, floating halos or light through panels. Inspect unlit and powered states."),
    "visibility": ("Light behavior", "Compare the actual emitted light and visible lenses day and night, near and far, at rest and in motion. Verify garage, driver and remote views, loaded suspension, kit clearance, damage, reset and reconnect. Save each state with lights off as the baseline."),
    "variants": ("Fitted equipment", "Fit and remove every supported option, including patrol and work kits. Test power, independent controls, mount clearance and restoration on stock and modified builds. Exercise every fitted lightbar and warning bank even on civilian hosts. Verify every passenger option under load. Changing equipment must preserve the owner, base identity, permissions and other saved cars."),
    "restore": ("Ownership and persistence", "Acquire, customize, save, reload, switch accounts or owned copies, reconnect and restore stock. Verify textures and parts remain isolated. Exercise controller, touch, keyboard and remote replication."),
    "operation": ("World and device test", "Depart the normal garage, berth or spawn, maneuver under load, stop, recover and return in the shared staging world. Record physical phone and desktop results, handling, camera clearance, streaming, two-client behavior and owner acceptance."),
    "road_lights": ("Road lights and signals", "Verify off, running, low and high beam, tail, brake, reverse, left, right, hazards, side markers and plate lighting. Test simultaneous brake and turn, hazards and reverse. Check aim and road spill. Require the center brake light on cars and trucks and all fitted fog, auxiliary and trailer lights."),
    "plates": ("Normalized license plates", "Use the shared Avensky player plate format with its eight-character limit, fitted mounting positions for this vehicle class, common scale, font, spacing, margins, lighting and saved text. Remove donor plates and baked numbers. Check for duplicates, clipping, mirroring and visible rear plates with every kit."),
    "tires": ("Real tires", "Use correctly scaled tire geometry with authentic tread, shoulder, sidewall and rubber relief. Inspect every wheel and dual pair through rotation, steering lock, compression, droop, load and contact. Check compatible tire swaps and restore."),
    "rims": ("Real rims and brakes", "Check modeled barrels, lips, spokes or steel faces, lug hardware, hub depth and metal response. Verify wheel centers, rolling axes, brake clearance and stationary calipers. Swap compatible rims independently from tires, then restore."),
    "interior": ("Complete interior", "Inspect from driver and passenger eye positions. Check dashboard, instruments, controls, mirrors, door cards, glass, floors, upholstery, headroom and night lighting. Confirm operating indications, visibility and moving controls without clipping or empty shells."),
    "steering": ("Removable steering wheel", "Detach and refit the physical wheel independently of the column and dashboard. Swap a compatible wheel. Check the exposed hub, steering axis, full travel, hands, gauges, saved state and stock restoration. Prevent driving with required controls missing."),
    "seats": ("Real removable seats", "Fit real cushions, backs, frames, rails and restraints. Detach, replace and refit each seat at its mount without leaving a duplicate, hole or floating rider. Check seat anchors, driver reach, egress, occupancy locks and restoration. A missing seat cannot be occupied."),
    "riders": ("Occupants and seating", "Use the actual playable characters. Validate entry, sitting, posture, feet, restraints, headroom, motion, exit and seat ownership from local and remote views. Prevent double booking and restore or safely release occupants after disconnect and damage."),
    "transport": ("Passenger props and handholds", "Fit real passenger equipment, benches or seats, safe aisles and reachable grab rails. Bind each seated or standing position to the vehicle, with real sitting or gripping poses. Test boarding, hand contact, braking, cornering, full capacity, exits and network recovery with multiple characters."),
    "medical": ("Ambulance patient bay", "Fit a real cot or stretcher with locks and restraints, attendant seat, grab handles, medical storage and service equipment. Verify rear door clearance, loading, patient and attendant positions, reach, latching, movement, unloading and exit. Test with two connected players."),
    "emergency": ("Emergency and warning equipment", "Check every roof, corner, grille, rear and side unit individually and together. Verify off, steady, alternating phases, siren independence, correct reflection, remote visibility and no interference with normal lamps. Test restored stock and all fitted warning kits."),
    "motorcycle": ("Motorcycle controls", "Inspect real bars, grips, levers, foot controls and instruments. Check steering travel, rider hands, pillion clearance, signals and fitted luggage. Remove and refit compatible cockpit parts."),
    "tracks": ("Tracks and running gear", "Check track links, sprockets, idlers, rollers, contact and motion under load. Verify cab controls, working lamps and vehicle identification appropriate to this machine."),
    "work": ("Functional equipment", "Exercise the actual load and attachment points, service tools, articulation, bed, lift or towing equipment supplied with this build. Check swept clearance, working lights, payload, collision and safe stowage."),
    "marine": ("Marine fittings and navigation", "Inspect the hull, deck, helm or paddles, fittings, propulsion and vessel markings. Check navigation, anchor and work lighting for the craft, wake, boarding and stability. Test interchangeable helm or deck equipment."),
    "flight": ("Flight hardware", "Inspect flight controls, propulsion, landing gear, tires and rims where fitted, markings and cockpit visibility. Test navigation, anti-collision, landing and taxi lights appropriate to the aircraft, touchdown and recovery."),
    "remote": ("Uncrewed vehicle", "Verify remote controls, camera, body and rotor clearance, status and navigation lights, identification, loss of control and landing. No occupant sockets on an uncrewed craft."),
}

COMMON = ("identity", "portrait", "handoff", "reuse", "preview_cost", "fit", "branding", "surface", "exchange", "optics", "visibility",
          "variants", "restore", "operation")
OCCUPIED = ("seats", "riders")
ROAD = ("road_lights", "plates", "tires", "rims")
TRANSPORT = {"ambulance", "transit bus", "bus", "van", "airliner", "cruise ship",
             "armored truck", "passenger van", "shuttle", "ferry", "transport", "personnel carrier"}
WORK = {"refuse truck", "car carrier", "aerial lift", "delivery truck", "dump truck",
        "road tractor", "tractor trailer", "forklift", "excavator", "rescue pickup"}


# These hosts offer a lightbar even when their factory name is civilian.
PATROL_KITS = {
    "review-cars3-ford-f-150-raptor", "review-f150-raptor-crew", "review-f450-platinum",
    "review-tacoma-single-cab", "review-cars3-2021-ram-1500-trx", "review-silverado-centennial",
    "review-colorado-z71", "review-valley-32", "review-tactical-44",
}


def required(vehicle):
    kind = vehicle["type"].strip().lower()
    description = " ".join([kind, vehicle["group"], vehicle["name"], vehicle["id"]]).lower()
    category = vehicle["category"]
    keys = list(COMMON)
    if category == "air":
        keys += ["flight", "remote"] if kind == "drone" else ["flight", "interior", *OCCUPIED]
    elif category == "sea":
        keys += ["marine", *OCCUPIED]
        if kind not in {"single kayak", "tandem kayak", "dinghy", "inflatable", "runabout", "center console"}:
            keys.append("interior")
    elif kind in {"tracked vehicle", "excavator"}:
        keys += ["tracks", "interior", *OCCUPIED]
    elif "motorcycle" in kind:
        keys += [*ROAD, "motorcycle", *OCCUPIED]
    else:
        keys += [*ROAD, "interior", "steering", *OCCUPIED]
    if kind in WORK or any(s in description for s in ("wrecker", "recovery", "tow truck")):
        keys.append("work")
    if kind in TRANSPORT or any(s in description for s in ("ambulance", "passenger", "tactical transport", "shuttle", "rescue helicopter", "rescue cruiser")):
        keys.append("transport")
    if "ambulance" in description:
        keys.append("medical")
    if vehicle["id"] in PATROL_KITS or any(s in description for s in
            ("ambulance", "patrol", "tactical", "police", "rescue", "sheriff", "wrecker",
             "recovery", "enforcer", "interceptor", "valley-32", "aerial lift", "refuse truck")):
        keys.append("emergency")
    return keys
