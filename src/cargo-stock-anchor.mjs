import { carryItemHeight } from "./carry-transfer.mjs";
// A visual cargo origin never changes a station's interaction/navigation point.
export function cargoStockAnchor(node) {
  const anchor = node.visualStockAnchor;
  return {
    x: Number.isFinite(anchor?.x) ? anchor.x : node.x,
    y: Number.isFinite(anchor?.y) ? anchor.y : 0.96,
    z: Number.isFinite(anchor?.z) ? anchor.z : node.z - 0.8,
    ...(Number.isFinite(anchor?.slotHeight) &&
    anchor.slotHeight >= 0.1 &&
    anchor.slotHeight <= 1
      ? { slotHeight: anchor.slotHeight }
      : {}),
  };
}

export function stockSlotPosition(station, slot, item) {
  return {
    x: station.x + (station.centered ? 0 : slot % 2 ? 0.48 : -0.48),
    y:
      (station.y ?? 0.85) +
      (station.centered ? slot : Math.floor(slot / 4)) *
        (station.slotHeight ?? carryItemHeight(item) + 0.015),
    z:
      station.z +
      (station.centered ? 0 : Math.floor(slot / 2) % 2 ? 0.22 : -0.22),
  };
}
