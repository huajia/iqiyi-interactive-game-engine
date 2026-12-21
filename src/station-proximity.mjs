// Worktop perimeter distance; a station's logical queue/stand point is not
// necessarily its physical centre. Keep point-based stations compatible.
export function stationDistance(actor, station) {
  const f = station.footprint;
  if (!f) return Math.hypot(actor.x - station.x, actor.z - station.z);
  return Math.hypot(
    Math.max(0, Math.abs(actor.x - f.x) - f.width / 2),
    Math.max(0, Math.abs(actor.z - f.z) - f.depth / 2),
  );
}
export function withinStationReach(actor, station, radius) {
  return stationDistance(actor, station) <= (station.contactRadius ?? radius);
}
