import { weatherSchedule } from "./weather.ts";
import { weatherField } from "./weatherShader.ts";

export const skyFragment = `
  uniform vec3 horizon, zenith, strike, sunDirection;
  uniform sampler2D clouds;
  ${weatherField}
  uniform float coastSunset, sunVisibility, seconds, haze, horizonBand, clearing, night, localCloud, afterShower;
  uniform vec3 sceneHorizon;
  varying vec3 direction;
  // The frame travels with the weather. Integer texture repeats make every
  // layer continuous when the presentation clock wraps at the end of a cycle.
  vec2 drift(vec2 point) {
    return vec2(dot(point, frontAxis) - seconds * frontSpeed,
                dot(point, vec2(-frontAxis.y, frontAxis.x))) / (cycleLength * frontSpeed);
  }
  float billows(vec2 p) { return texture2D(clouds, p).r; }
  // Project a low cloud base below the normal deck. The eye and its edge
  // follow the same world-space track as the rain, even from a moving car.
  vec3 eyewall(vec3 sky, vec3 ray, float e, float light, vec3 track) {
    vec2 offset = cameraPosition.xz - track.xy;
    float height = max(30., 67. - cameraPosition.y);
    vec2 point = offset + ray.xz * (height * inversesqrt(e * e + .0036));
    float radius = length(point);
    // Rotate the noise in Cartesian space to keep the spiral free of a seam.
    // Outer bands trail the faster inner wall. Reuse the same cloud tile.
    vec2 billowPoint = offset + ray.xz * (height * inversesqrt(e * e + .024));
    float angle = min(length(billowPoint), 720.) * .0044 - seconds * .076;
    float c = cos(angle), s = sin(angle);
    vec2 uv = mat2(c, s, -s, c) * billowPoint * .0034;
    float roll = billows(uv);
    float tufts = billows(uv * 3.7 + .21 * roll);
    float depth = .59 * roll + .41 * tufts;
    vec2 band = cycloneBands(radius + 205. * (depth - .48));
    float inside = 1. - cycloneBands(length(offset)).x;
    // From inside, even the low rays which pass under the cloud base hit
    // the far curtain. From outside, the near wall obscures the blue opening.
    float veil = inside * (1. - smoothstep(.07, .22, e));
    float gap = inside * (1. - band.x);
    float lip = 4. * gap * (1. - gap);
    float relief = clamp(3. * (roll - billows(uv + vec2(.035, .01))), -.3, .5);
    vec3 wall = mix(vec3(.014, .027, .049), vec3(.19, .245, .30),
      smoothstep(.28, .70, depth + .24 * relief));
    wall += vec3(.94, .84, .68) * lip * (.24 + .48 * light) * (.68 + relief);
    vec3 opening = mix(vec3(.53, .75, .89), vec3(.043, .23, .56), smoothstep(.12, .78, e));
    opening += vec3(1., .81, .49) * (.11 * light + .69 * pow(light, 32.));
    opening += vec3(.22, .21, .2) * smoothstep(.54, .8, tufts) * .38;
    return mix(sky, mix(wall, opening, gap), track.z * max(veil, band.y));
  }
  void main() {
    vec3 ray = normalize(direction);
    float e = max(0., ray.y);
    // Flatten the projection near the horizon so the distant bank stays stable
    // when the driver climbs the viaduct or looks out from the hills.
    float height = max(75., 265. - cameraPosition.y);
    vec2 deck = cameraPosition.xz + ray.xz * (height * inversesqrt(e * e + .0225));
    vec3 front = conditionsAt(deck, seconds);
    vec2 p = drift(deck);
    // The high ice layer drifts more slowly across the sun. Offset by a
    // whole number of texture repeats to keep the schedule boundary smooth.
    float clockPhase = seconds / ${weatherSchedule.toFixed(1)};
    vec2 high = cameraPosition.xz + ray.xz *
      (max(90., 445. - cameraPosition.y) * inversesqrt(e * e + .0324));
    vec2 ice = drift(high) * vec2(3., 7.) + vec2(.31 + 3. * clockPhase, .42);
    float wisps = billows(ice);
    vec2 low = p * 6. + .13 * wisps;
    float bank = billows(low);
    float detail = billows(p * 19. + .2 * bank);
    float depth = bank * .65 + detail * .23 + wisps * .12;
    float density = depth + front.y * .39 - .56;
    float cover = smoothstep(-.035, .115, density);
    vec3 sky = mix(horizon, zenith, smoothstep(0., .62, e));
    // The visible sun, light, water and clearing shafts share this direction.
    vec3 sun = normalize(sunDirection);
    float light = max(0., dot(ray, sun));
    float glow = coastSunset * (1. - front.y);
    vec3 dusk = mix(vec3(.95,.39,.14),vec3(.19,.33,.55),smoothstep(.0,.53,e));
    sky = mix(sky,dusk,glow*(.22+.67*pow(light,3.)));
    sky += glow*vec3(1.0,.57,.19)*(.34*pow(light,40.)+.47*pow(light,420.));
    sky += sunVisibility * mix(vec3(1.,.94,.78),vec3(1.,.57,.19),coastSunset)
      * (.07*pow(light,420.) + 4.*smoothstep(.99991,.99997,light));
    float gapLight = (1. - front.y) * light * light;
    vec3 breakthrough = vec3(1., .56, .19) * clearing * gapLight;
    sky += breakthrough * (.35 + .7 * wisps);
    sky += vec3(.52, .34, .14) * gapLight * (.14 + .86 * pow(light, 24.));
    float veil = smoothstep(.41, .68, wisps);
    #ifndef FAST_SKY
      veil *= .45 + billows(ice * vec2(2., 4.) + .15 * wisps);
    #endif
    sky = mix(sky, vec3(.84, .87, .93), veil * .57 * (1. - front.y));

    // The sunward edge is thinner and catches light ahead of the dark base.
    float edge = clamp((bank - billows(low + vec2(.034, -.007))) * 3., 0., 1.);
    float thickness = smoothstep(.0, .42, density);
    vec3 base = mix(vec3(.63, .70, .76), vec3(.018, .030, .050), front.y);
    vec3 cloud = base * (1.16 - .54 * thickness);
    cloud += vec3(.34, .39, .44) * ((1. - thickness) * .38 + edge * .32);
    cloud += vec3(1., .86, .67) * (edge + .48 * (1. - thickness)) * gapLight;
    cloud += breakthrough * (1. - thickness) * (.57 + edge);
    cloud += vec3(.13, .16, .19) * edge * front.y;
    cloud *= mix(vec3(1.),vec3(1.14,.80,.65),glow*(.26+.74*light));
    sky = mix(sky, cloud, cover);

    // A lower shelf moves across the main deck. Its footprint is sampled
    // independently: a compact squall can be closer than the distant curtain.
    float underside = max(32., 108. - cameraPosition.y);
    vec2 shelfPoint = cameraPosition.xz + ray.xz * (underside * inversesqrt(e * e + .0144));
    vec3 localBank = conditionsAt(shelfPoint, seconds);
    vec2 scud = drift(shelfPoint) * vec2(11., 6.) + vec2(-4. * clockPhase, .12);
    float roll = billows(scud + .09 * bank);
    #ifndef FAST_SKY
      roll = .72 * roll + .28 * billows(scud * 4. + .17 * roll);
    #endif
    float overcast = smoothstep(.18, .98, localBank.y);
    float mass = roll + .32 * localBank.x + .17 * localBank.y;
    float shelf = overcast * smoothstep(.59, .81, mass);
    float lip = 4. * shelf * (1. - shelf);
    vec3 shelfColor = mix(vec3(.19, .235, .28), vec3(.012, .021, .036),
      smoothstep(.59, 1.08, mass));
    shelfColor += vec3(.20, .205, .21) * lip * (.35 + light * .65);
    sky = mix(sky, shelfColor, shelf * .88);

    // Let distant and near shafts descend from their own weather samples.
    vec2 column = cameraPosition.xz + ray.xz * 1150. - frontAxis * e * 150.;
    vec2 q = drift(column);
    float rain = conditionsAt(column, seconds).x;
    float shafts = billows(6. * q) * .72 + billows(45. * q) * .28;
    float curtain = smoothstep(.29, .65, shafts) * rain *
      (1. - smoothstep(.08, .19 + .12 * shafts, e));
    vec2 nearColumn = cameraPosition.xz + ray.xz * 350. - frontAxis * e * 61.;
    float shower = conditionsAt(nearColumn, seconds).x;
    float streaks = billows(drift(nearColumn) * vec2(9., 41.) + .025 * roll);
    float nearCurtain = shower * smoothstep(.11, .80, streaks) *
      (1. - smoothstep(.12, .3 + .12 * roll, e));
    sky = mix(sky, vec3(.046, .071, .098), max(curtain, nearCurtain) * .76);

    if (afterShower > .001) {
      // Rays fan down from gaps in the bank. The bow faces away from the light.
      vec3 offset = ray - sun * dot(ray,sun);
      float side = dot(offset, normalize(vec3(-sun.z,0.,sun.x)));
      float fan = side / max(.08,sun.y-e);
      float shaft = billows(vec2(fan*.24 + clockPhase*3.,clockPhase*2.)) * .74
        + .26*billows(vec2(fan*.66,clockPhase*3.));
      float glow = smoothstep(.41,.69,shaft) * smoothstep(.82,.995,light)
        * smoothstep(.0,.12,sun.y-e) * (1.-shelf);
      sky += vec3(.25,.155,.063) * glow * afterShower;
      float arc = dot(ray,-sun);
      vec3 band = (vec3(arc) - vec3(.741,.752,.763)) / .011;
      vec3 spectrum = exp(-band*band);
      sky += afterShower * spectrum * (.24+.28*detail) * (1.-.6*cover);
    }

    vec3 track = cycloneTrack(seconds);
    if (track.z > 0.) sky = eyewall(sky, ray, e, light, track);

    // Narrow the haze band above the coast so the rain shafts remain
    // visible close to the horizon without exposing the water tile boundary.
    float visibility = smoothstep(.0, horizonBand, e) * (1. - haze * haze * .87);
    // Match the scene fog at grazing angles, including its lightning response.
    // Let the horizon retain a warm edge during the transition.
    sky += vec3(.27, .062, .009) * night * (1. - night) * (1. - smoothstep(.04, .36, e));
    vec3 dark = sceneHorizon + vec3(.009, .014, .025) * localCloud * overcast *
      (.17 + .83 * edge) * (1. - .76 * shelf);
    vec3 result = mix(sceneHorizon, mix(sky, dark, night), visibility);

    // Scatter the single existing pulse through two different altitudes.
    // The lower deck masks part of the higher one. Both lobes are tied to
    // the world-space strike, even when the observer is still in clear air.
    if (strike.z > 0.) {
      vec3 core = vec3(strike.x, 224., strike.y) - cameraPosition;
      vec3 crown = core + vec3(0., 116., 0.);
      float halo = smoothstep(.81, 1., dot(ray, normalize(crown)));
      float hot = smoothstep(.947, 1., dot(ray, normalize(core)));
      float folds = smoothstep(.34, .61, .6 * detail + .4 * roll);
      float scatter = halo * halo * (.16 + .56 * folds) * (1. - .76 * shelf);
      scatter += hot * hot * (.22 + .65 * folds + .41 * lip);
      result += vec3(.47, .61, .98) * strike.z * scatter * visibility;
    }
    gl_FragColor = vec4(result, 1.);
    #include <colorspace_fragment>
  }`;
