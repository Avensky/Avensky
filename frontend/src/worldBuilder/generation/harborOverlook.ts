import type { WorldLayout } from '../document/layoutDocument.ts';
import { colliderBox } from './excavation.ts';

const centerX = -610, width = 16, asphalt = '#414b54', concrete = '#99a6a8';
const stations = [190, 185, 180, 175, 170, 165, 160, 50, 45, 40, 35, 30, 25, 20];

// Each end of the 15% grade eases into level pavement over 30 metres.
// Both sides use the same stations, measured from the middle of the turnout.
function height(distance: number) {
  if (distance >= 160) return .0025 * (190 - distance) ** 2;
  if (distance <= 50) return 21 - .0025 * (distance - 20) ** 2;
  return 18.75 - .15 * (distance - 50);
}

/** A paved alternative to the headland tunnel. The existing return road
 * retains its complete surface and the lane graph joins at its centerline. */
export function addHarborOverlook(doc: WorldLayout): void {
  const west = doc.objects.find(item => item.id === 'west-south-0-0-floor');
  if (!west) throw Error('The harbor overlook needs the western return road');
  const roadX = west.position[0], roadEdge = roadX - west.size[0] / 2;
  const coastEdge = centerX - width / 2, cornerEdge = centerX + width / 2;
  const rail = (id: string, x: number, y: number, z: number, w: number, d: number) => {
    doc.objects.push(colliderBox('overlook-' + id, 'overlook-parapet', [x, y, z], [w, .85, d], concrete));
  };

  for (const side of [-1, 1]) {
    const end = side < 0 ? 'south' : 'north';
    const length = roadX - centerX, x = (roadX + centerX) / 2;
    // Trim just the physical apron to the road edge. Keep the lane through
    // the junction and extend the paving around the outside of the turn.
    const entry = colliderBox(`overlook-${end}-entry`, 'exchange-ramp',
      [x, -.5, side * 202], [24, .5, length], asphalt, 90);
    entry.parts[0].position[2] = ((cornerEdge + roadEdge) / 2 - x) / length;
    entry.parts[0].size[2] = (roadEdge - cornerEdge) / length;
    const corner = colliderBox(`overlook-${end}-bend`, 'exchange-ramp',
      [centerX, -.5, side * 196], [width, .5, 12], asphalt);
    corner.parts[0].position[2] = side * .5;
    corner.parts[0].size[2] = 2;
    doc.objects.push(entry, corner);
    rail(end + '-edge', coastEdge + .2, 0, side * 202, .4, 24);
    rail(end + '-corner', centerX, 0, side * 213.8, width - .8, .4);

    for (let i = 1; i < stations.length; i++) {
      const from = stations[i - 1], to = stations[i];
      const low = height(from), high = height(to);
      // Local +X runs uphill. The retaining wall extends into dry land,
      // so the road, stripe and both parapets share one continuous slope.
      const h = high + .5, rise = (high - low) / h;
      const road = colliderBox(`overlook-${end}-grade-${i}`, 'exchange-ramp',
        [centerX, (low + high) / 2 - h, side * (from + to) / 2],
        [from - to, h, width], asphalt, side * 90);
      road.parts[0].rise = rise;
      for (const edge of [-1, 1]) road.parts.push({
        shape: 'box', position: [0, 1 + .425 / h, edge * .4875],
        size: [1, .85 / h, .4 / width], rise, color: concrete,
      });
      road.parts.push({
        shape: 'box', position: [0, 1 + .015 / h, 0], size: [1, .03 / h, .15 / width],
        color: '#ddbf78', rise, solid: false,
      });
      doc.objects.push(road);
    }

    rail(end + '-turnout', centerX - width, 21, side * 19.8, width, .4);
  }

  // Leave the full 32 × 40 m plateau clear for turning and parking. Two
  // piers support the portion extending beyond the western shoreline.
  doc.objects.push(
    colliderBox('overlook-crest', 'exchange-ramp', [centerX, -.5, 0], [width, 21.5, 40], asphalt),
    colliderBox('overlook-turnout', 'harbor-forecourt', [centerX - width, 20, 0], [width, 1, 40], '#57636d'),
  );
  for (const z of [-13, 13]) doc.objects.push(colliderBox(
    'overlook-pier-' + (z < 0 ? 'south' : 'north'), 'harbor-column', [-629, -60.04, z], [5, 80.04, 4], '#798684',
  ));
  rail('sea-wall', -633.8, 21, 0, .4, 39.2);
  // Keep the rock face behind the east parapet. The non-solid sheet ends
  // at the road and its local +Z points downhill toward the sea.
  doc.objects.push(
    colliderBox('overlook-spring', 'mountain-waterfall-blocker', [-595,18,-7], [14,14,11], '#56645f'),
    colliderBox('overlook-cascade', 'excavated-waterfall', [-602.5,21,-7], [6,11,.12], '#71c3d2', -90, false),
  );
  rail('hill-wall', -602.2, 21, 0, .4, 40);
}
