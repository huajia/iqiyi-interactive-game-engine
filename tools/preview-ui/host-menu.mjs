import { hostMenuLayout } from "/host-menu-layout.mjs";

export function mountHostMenuOcclusion(width, height) {
  const { reserved } = hostMenuLayout(width, height),
    overlay = document.createElement("div");
  overlay.id = "host-menu-occlusion";
  overlay.setAttribute("role", "img");
  overlay.setAttribute("aria-label", "宿主菜单遮挡模拟");
  overlay.title = "宿主菜单遮挡模拟；占位采用共用避让区域，非真机测量尺寸";
  Object.assign(overlay.style, {
    position: "absolute",
    left: reserved.x + "px",
    top: reserved.y + "px",
    width: reserved.width + "px",
    height: reserved.height + "px",
    zIndex: 1000,
    boxSizing: "border-box",
    border: "1px dashed #e5a85f",
    background: "rgba(229,168,95,.16)",
    pointerEvents: "auto",
    touchAction: "none",
  });
  const capsule = document.createElement("div");
  capsule.textContent = "•••  │  ×";
  Object.assign(capsule.style, {
    position: "absolute",
    top: "8px",
    right: "8px",
    width: "calc(100% - 16px)",
    height: "36px",
    borderRadius: "20px",
    background: "rgba(16,21,30,.94)",
    color: "#fff",
    font: "bold 22px system-ui",
    textAlign: "center",
    lineHeight: "36px",
    boxShadow: "0 1px 6px #0003",
  });
  overlay.append(capsule);
  overlay.addEventListener("pointerdown", (event) => event.preventDefault());
  overlay.addEventListener("click", (event) => event.preventDefault());
  document.body.append(overlay);
  return {
    reserved,
    scope:
      "Local conservative host-menu occlusion; blocks underlying pointer input. No native menu actions.",
  };
}
