// Configurable layout policy for a host's upper-right “… | ×” menu.
// Defaults are conservative CSS-pixel padding, not dimensions reported by an SDK.
export function hostMenuLayout(
  width,
  height,
  {
    enabled = true,
    turn = 0,
    minWidth = 148,
    menuHeight = 58,
    widthRatio = 0.175,
    insetTop = 0,
    insetRight = 0,
  } = {},
) {
  if (
    ![width, height].every((n) => Number.isFinite(n) && n > 0) ||
    ![minWidth, menuHeight, widthRatio, insetTop, insetRight].every(
      (n) => Number.isFinite(n) && n >= 0,
    ) ||
    ![0, 1].includes(turn)
  )
    throw new TypeError("Invalid host menu layout");
  if (!enabled) return { x: 0, y: 0, width, height, reserved: null };
  const physicalWidth = turn ? height : width;
  const menuWidth = Math.min(
    physicalWidth,
    Math.max(minWidth, physicalWidth * widthRatio) + insetRight,
  );
  const depth = Math.min(turn ? width : height, menuHeight + insetTop);
  return turn
    ? {
        x: depth,
        y: 0,
        width: width - depth,
        height,
        reserved: { x: 0, y: 0, width: depth, height: menuWidth },
      }
    : {
        x: 0,
        y: depth,
        width,
        height: height - depth,
        reserved: {
          x: width - menuWidth,
          y: 0,
          width: menuWidth,
          height: depth,
        },
      };
}
