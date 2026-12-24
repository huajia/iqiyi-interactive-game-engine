// Evaluated inside the work iframe; the occluder itself belongs to the outer QA
// host. Canvas targets still require actual input routes and screenshot review.
export function inspectHostOcclusion({ reserved }) {
  const blockedControls = [];
  for (const element of document.querySelectorAll(
    'button,a[href],input,textarea,select,[role="button"],[tabindex]',
  )) {
    if (blockedControls.length >= 100) break;
    const style = getComputedStyle(element),
      r = element.getBoundingClientRect();
    if (
      element.disabled ||
      element.closest("[inert]") ||
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.pointerEvents === "none" ||
      !r.width ||
      !r.height
    )
      continue;
    const width =
        Math.min(r.right, reserved.x + reserved.width) -
        Math.max(r.left, reserved.x),
      height =
        Math.min(r.bottom, reserved.y + reserved.height) -
        Math.max(r.top, reserved.y);
    if (width > 0 && height > 0)
      blockedControls.push({
        tag: element.tagName.toLowerCase(),
        id: element.id || null,
        text: (element.getAttribute("aria-label") || element.textContent || "")
          .trim()
          .slice(0, 100),
        rect: { x: r.x, y: r.y, width: r.width, height: r.height },
        overlap: { width, height },
      });
  }
  return {
    reserved,
    blockedControls,
    canvasScope:
      "Canvas controls require actual pointer routes and screenshot review; DOM scanning does not prove canvas targets clear.",
  };
}
