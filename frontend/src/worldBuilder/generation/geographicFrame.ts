export interface GeographicFrame {
  /** Longitude and latitude at game (0, 0). */
  origin: readonly number[];
  /** West, south, east and north in decimal degrees. */
  bounds: readonly number[];
  horizontalScale: number;
  verticalScale: number;
}

/** Local tangent-plane approximation for compact city regions, in game metres. */
export function geographicFrame(frame: GeographicFrame) {
  const [longitude, latitude] = frame.origin;
  const [west, south, east, north] = frame.bounds;
  if (frame.origin.length !== 2 || frame.bounds.length !== 4 ||
      ![...frame.origin, ...frame.bounds, frame.horizontalScale, frame.verticalScale].every(Number.isFinite) ||
      west < -180 || east > 180 || west >= east || south <= -90 || north >= 90 || south >= north ||
      longitude < west || longitude > east || latitude < south || latitude > north ||
      frame.horizontalScale <= 0 || frame.verticalScale <= 0) {
    throw new Error("Invalid geographic frame. Use an origin within a continuous west–east footprint and positive scales.");
  }

  const eastMetres = 111320 * Math.cos(latitude * Math.PI / 180) * frame.horizontalScale;
  const northMetres = 110574 * frame.horizontalScale;
  function project(lon: number, lat: number) {
    return { x: (lon - longitude) * eastMetres, z: (latitude - lat) * northMetres };
  }
  function unproject(x: number, z: number) {
    return { longitude: longitude + x / eastMetres, latitude: latitude - z / northMetres };
  }
  const northwest = project(west, north);
  const southeast = project(east, south);
  return {
    project, unproject, elevationScale: frame.verticalScale,
    bounds: { west: northwest.x, north: northwest.z, east: southeast.x, south: southeast.z },
  };
}
