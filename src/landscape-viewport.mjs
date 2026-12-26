// One opt-in playfield transform shared by Canvas/WebGL, UI and input.
// Native callbacks report the request, while measured dimensions own rotation.
export function createLandscapeViewport({
  main,
  surface = main,
  landscape = false,
  naturalOrientation = "auto",
  viewport = () => ({
    width: globalThis.innerWidth,
    height: globalThis.innerHeight,
  }),
  touch = () => globalThis.matchMedia?.("(pointer:coarse)").matches === true,
  changed = () => {},
} = {}) {
  if (!main?.style || typeof surface?.getBoundingClientRect !== "function")
    throw new TypeError("A playfield and input surface are required");
  if (!["auto", "portrait"].includes(naturalOrientation))
    throw new TypeError("Invalid natural orientation");
  const keys = ["width", "height", "transformOrigin", "transform"];
  const original = Object.fromEntries(
    keys.map((key) => [key, main.style[key]]),
  );
  let enabled = !!landscape,
    turn = 0,
    width = 0,
    height = 0;
  let bridge = null,
    requested = null,
    native = "unavailable",
    generation = 0,
    closed = false;
  const view = () => ({
    landscape: enabled,
    turn,
    width,
    height,
    native,
    hostCapsule: !!bridge?.hasBridge() || touch(),
  });
  function resize() {
    if (closed) return view();
    const measured = viewport(),
      w = measured.width,
      h = measured.height;
    if (![w, h].every((n) => Number.isFinite(n) && n > 0))
      throw new TypeError("Invalid viewport dimensions");
    const nextTurn = enabled && h > w ? 1 : 0;
    const different =
      turn !== nextTurn ||
      width !== (nextTurn ? h : w) ||
      height !== (nextTurn ? w : h);
    turn = nextTurn;
    width = turn ? h : w;
    height = turn ? w : h;
    Object.assign(
      main.style,
      turn
        ? {
            width: width + "px",
            height: height + "px",
            transformOrigin: "0 0",
            transform: "translateX(" + w + "px) rotate(90deg)",
          }
        : original,
    );
    if (different) changed(view());
    return view();
  }
  function request() {
    if (closed || !bridge?.hasBridge()) return;
    const orientation = enabled ? "landscape" : naturalOrientation;
    if (requested === orientation) return;
    requested = orientation;
    native = "pending";
    const token = ++generation,
      current = bridge;
    changed(view());
    // Bridge implementations may throw synchronously or return a rejected Promise.
    void Promise.resolve()
      .then(() => {
        if (closed || token !== generation) return;
        return current.call("Device", "setScreenOrientation", { orientation });
      })
      .then((data) => {
        if (closed || token !== generation) return;
        native = ["portrait", "landscape"].includes(data?.orientation)
          ? data.orientation
          : "unconfirmed";
        changed(view());
      })
      .catch(() => {
        if (closed || token !== generation) return;
        native = "unavailable";
        changed(view());
      });
  }
  function bounds() {
    const b = surface.getBoundingClientRect();
    if (
      ![b.left, b.top, b.width, b.height].every(Number.isFinite) ||
      b.width <= 0 ||
      b.height <= 0
    )
      throw new TypeError("Input surface must have a visible rectangle");
    return b;
  }
  function point(x, y) {
    const b = bounds();
    return turn
      ? {
          x: ((y - b.top) * width) / b.height,
          y: ((b.left + b.width - x) * height) / b.width,
        }
      : {
          x: ((x - b.left) * width) / b.width,
          y: ((y - b.top) * height) / b.height,
        };
  }
  function clientPoint(x, y) {
    const b = bounds();
    return turn
      ? {
          x: b.left + b.width - (y * b.width) / height,
          y: b.top + (x * b.height) / width,
        }
      : {
          x: b.left + (x * b.width) / width,
          y: b.top + (y * b.height) / height,
        };
  }
  function vector(x, y) {
    return turn ? { x: y, y: -x } : { x, y };
  }
  function rect(clientRect) {
    const a = point(clientRect.left, clientRect.top);
    const b = point(
      clientRect.left + clientRect.width,
      clientRect.top + clientRect.height,
    );
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(a.x - b.x),
      height: Math.abs(a.y - b.y),
    };
  }
  function drag(raw) {
    if (!raw.active) return raw;
    const p = point(raw.originX, raw.originY),
      v = vector(raw.x, raw.y),
      b = bounds();
    const offset = turn
      ? {
          offsetX: (raw.offsetY * width) / b.height,
          offsetY: (-raw.offsetX * height) / b.width,
        }
      : {
          offsetX: (raw.offsetX * width) / b.width,
          offsetY: (raw.offsetY * height) / b.height,
        };
    return { ...raw, ...v, originX: p.x, originY: p.y, ...offset };
  }
  resize();
  return {
    resize,
    point,
    clientPoint,
    vector,
    rect,
    drag,
    view,
    connect(value) {
      if (closed) return;
      bridge = value;
      requested = null;
      native = "unavailable";
      generation++;
      request();
    },
    setLandscape(value) {
      if (closed) return;
      enabled = !!value;
      requested = null;
      resize();
      request();
      changed(view());
    },
    dispose() {
      if (closed) return;
      closed = true;
      generation++;
      Object.assign(main.style, original);
    },
  };
}
