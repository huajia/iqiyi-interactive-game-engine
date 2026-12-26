// Effekseer 1.80.8. The caller owns the WebGL surface and the presentation loop.
const initializations = new WeakMap();
function checkSignal(signal) {
  if (signal?.aborted) throw signal.reason ?? Error('Effekseer load cancelled');
}
async function untilAbort(task, signal) {
  if (!signal) return task;
  checkSignal(signal);
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason ?? Error('Effekseer load cancelled'));
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try { return await Promise.race([task, aborted]); }
  finally { signal.removeEventListener('abort', onAbort); }
}
function initialize(runtime, wasm) {
  let task = initializations.get(runtime);
  if (task && task.wasm !== wasm) throw Error('Effekseer already initialized with another WASM URL');
  if (!task) {
    const ready = new Promise((resolve, reject) => runtime.initRuntime(wasm, resolve, reject));
    task = { wasm, ready };
    initializations.set(runtime, task);
    ready.catch(() => initializations.delete(runtime));
  }
  return task.ready;
}

export async function openEffekseerLayer({ runtime, wasm, gl, effects, signal, resetState,
  instanceMaxCount = 256, squareMaxCount = 512 }) {
  if (!runtime || !gl || !wasm) throw Error('Effekseer requires a runtime, WASM URL and WebGL context');
  for (const n of [instanceMaxCount, squareMaxCount]) {
    if (!Number.isSafeInteger(n) || n < 1 || n > 65535) throw Error('Invalid Effekseer budget');
  }
  checkSignal(signal);
  await untilAbort(initialize(runtime, wasm), signal);
  checkSignal(signal);
  const context = runtime.createContext();
  if (!context) throw Error('Effekseer context unavailable');
  const loaded = new Map();
  let closed = false;
  function dispose() {
    if (closed) return;
    closed = true;
    signal?.removeEventListener('abort', dispose);
    try {
      if (context.nativeptr) context.stopAll();
      for (const effect of loaded.values()) context.releaseEffect(effect);
    } finally {
      runtime.releaseContext(context);
      loaded.clear();
      resetState?.();
    }
  }
  try {
    context.init(gl, { instanceMaxCount, squareMaxCount });
    if (!context.nativeptr) throw Error('Effekseer WebGL initialization failed');
    context.setRestorationOfStatesFlag(!resetState);
    // Synchronous load callbacks are legal for in-memory effects without resources.
    const pending = Object.entries(effects).map(([name, source]) => new Promise((resolve, reject) => {
      const effect = context.loadEffect(source, 1, resolve, (message, url) => reject(Error(name + ': ' + message + ' ' + url)));
      loaded.set(name, effect);
    }));
    await untilAbort(Promise.all(pending), signal);
    checkSignal(signal);
    resetState?.();
    signal?.addEventListener('abort', dispose, { once: true });
    return {
      play(name, position, scale, rotation) {
        if (closed) return null;
        const handle = context.play(loaded.get(name), ...position);
        if (!handle) return null;
        handle.setScale(scale, scale, scale);
        handle.setRotation(...rotation);
        return {
          get exists() { return !closed && handle.exists; },
          stop() { if (!closed) handle.stop(); },
        };
      },
      advance(seconds) { if (!closed && seconds > 0) context.update(seconds * 60); },
      flush() { if (!closed) { context.stopAll(); context.update(1); } },
      draw(projection, camera) {
        if (closed) return;
        try {
          context.setProjectionMatrix(projection);
          context.setCameraMatrix(camera);
          context.draw();
        } finally { resetState?.(); }
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
