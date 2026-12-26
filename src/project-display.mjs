import { createLandscapeViewport } from "./landscape-viewport.mjs";
import { hostMenuLayout } from "./host-menu-layout.mjs";
import { createOrientationBridge } from "./platform-bridge.mjs";

// Runs at the end of the document, before deferred game code measures the stage.
export function startProjectDisplay({ orientation, stage, native }) {
  const root = document.documentElement;
  const landscape = orientation === "landscape";
  const main = landscape ? document.querySelector(stage) : document.body;
  if (!main) throw Error("Missing display stage " + stage);
  if (main.displayViewport) return;
  const bridge = native ? createOrientationBridge() : null;
  function changed(state) {
    root.dataset.displayOrientation = orientation;
    root.dataset.nativeOrientation = state.native;
    if (!landscape) return;
    const { reserved } = hostMenuLayout(state.width, state.height, {
      enabled: native,
      turn: state.turn,
    });
    main.style.setProperty("--host-menu-right", (state.turn ? 0 : reserved?.width || 0) + "px");
    main.style.setProperty("--host-menu-left", (state.turn ? reserved?.width || 0 : 0) + "px");
    main.style.setProperty("--host-menu-height", (reserved?.height || 0) + "px");
    main.dataset.displayTurn = String(state.turn);
  }
  const viewport = createLandscapeViewport({
    main, landscape, naturalOrientation: orientation === "portrait" ? "portrait" : "auto", changed,
  });
  main.displayViewport = viewport;
  function resize() {
    if (innerWidth > 0 && innerHeight > 0) viewport.resize();
  }
  addEventListener("resize", resize);
  addEventListener("pageshow", resize);
  // The SDK may be a deferred script. Never wait on its callback to show the game.
  if (bridge) {
    let sent = false;
    function connect() {
      if (sent || !bridge.hasBridge()) return;
      sent = true;
      viewport.connect(bridge);
    }
    connect();
    document.addEventListener("DOMContentLoaded", connect, { once: true });
    addEventListener("load", connect, { once: true });
  }
}
