// Pure branch evaluation. Only the host commits the selected state.
const list = (a = []) => {
  if (!Array.isArray(a) || a.some((v) => typeof v !== "string" || !v))
    throw Error("Expected a list of ids");
  return a;
};
const matches = (row, flags) =>
  list(row.requires).every((f) => flags.includes(f)) &&
  !list(row.unless).some((f) => flags.includes(f));
const key = (s) => JSON.stringify([s.node, [...new Set(s.flags ?? [])].sort()]);
export const storyObservationId = (state, id) =>
  JSON.stringify([key(state), id]);
export function storyScene(graph, state) {
  const scene = Object.hasOwn(graph, state.node) && graph[state.node];
  if (!scene) throw Error("Missing scene: " + state.node);
  const flags = list(state.flags);
  const variant = scene.variants?.find((row) => matches(row, flags));
  const view = { ...scene, ...variant };
  const choices = (view.choices ?? []).filter((row) => matches(row, flags));
  if (
    choices.some((c) => !c.id) ||
    new Set(choices.map((c) => c.id)).size !== choices.length
  )
    throw Error("Missing or duplicate choice id");
  return { ...view, choices };
}
export function chooseStory(graph, state, id) {
  const scene = storyScene(graph, state),
    choice = scene.choices.find((c) => c.id === id);
  if (!choice || scene.end) throw Error("Unavailable choice: " + id);
  const outcome = choice.outcomes?.find((x) => matches(x, state.flags ?? []));
  if (choice.outcomes && !outcome) throw Error("No matching outcome: " + id);
  const row = { ...choice, ...outcome };
  const flags = [...new Set([...list(state.flags), ...list(row.add)])].filter(
    (f) => !list(row.remove).includes(f),
  );
  const next = { node: row.to, flags };
  const target = storyScene(graph, next);
  const hasTrack = !!(row.spoken || row.movie);
  const result = {
    from: state.node,
    id,
    next,
    feedback: row.feedback ?? "",
    action: row.action,
    spoken: row.spoken,
    movie: row.movie,
    caption: hasTrack ? "" : (row.feedback ?? ""),
    bridge: row.bridge ?? "",
    assets: list(row.assets),
    cut: scene.place && scene.place === target.place ? "dissolve" : "black",
    failed: target.end === "failure",
    successOnly: row.successOnly,
    needsBridge: row.needsBridge,
  };
  return result;
}
// Keep histories with different inventory distinct when they converge on one node.
function explore(
  graph,
  start,
  { depth = Infinity, maxStates = 512 } = {},
  visit,
) {
  if (
    !(depth === Infinity || (Number.isInteger(depth) && depth > 0)) ||
    !Number.isInteger(maxStates) ||
    maxStates < 1
  )
    throw Error("Invalid exploration limits");
  const queue = [{ state: start, level: 0, trail: [] }],
    seen = new Set(),
    files = new Set(),
    nodes = new Set();
  for (let i = 0; i < queue.length; i++) {
    const { state, level, trail } = queue[i],
      k = key(state);
    if (seen.has(k)) continue;
    if (seen.size >= maxStates)
      return {
        files: [...files],
        nodes: [...nodes],
        states: seen.size,
        truncated: true,
      };
    const scene = storyScene(graph, state);
    seen.add(k);
    nodes.add(state.node);
    list(scene.assets).forEach((a) => files.add(a));
    visit?.({ state, scene, trail });
    if (scene.end) continue;
    for (const choice of scene.choices) {
      let result;
      try {
        result = chooseStory(graph, state, choice.id);
      } catch (error) {
        if (!visit) throw error;
        visit({ state, scene, choice, error, trail });
        continue;
      }
      const link = [...trail, [state.node, choice.id]];
      visit?.({ state, scene, choice, result, trail: link });
      result.assets.forEach((a) => files.add(a));
      if (level + 1 < depth)
        queue.push({ state: result.next, level: level + 1, trail: link });
    }
  }
  return {
    files: [...files],
    nodes: [...nodes],
    states: seen.size,
    truncated: false,
  };
}
export function planSceneWindow(
  graph,
  state,
  { depth = 3, maxStates = 128 } = {},
) {
  return explore(
    graph,
    { ...state, flags: list(state.flags) },
    { depth, maxStates },
  );
}
export function checkStory(
  graph,
  state,
  { maxStates = 512, observations } = {},
) {
  const findings = [],
    routes = [],
    seen = new Set();
  const report = explore(
    graph,
    { ...state, flags: list(state.flags) },
    { maxStates },
    ({ state, scene, trail, choice, result, error }) => {
      const flag = (code, detail) =>
        findings.push({
          code,
          scene: state.node,
          choice: choice?.id,
          trail,
          detail,
        });
      if (!choice) {
        if (!scene.end && !scene.choices.length)
          flag("DEAD_END", "No playable choice");
        if (!matches(scene, state.flags))
          flag("MISSING_FACT", "Scene requires an unavailable fact");
        if (
          scene.variants &&
          !scene.variants.some((row) => matches(row, state.flags))
        )
          flag("NO_VARIANT", "No applicable scene version");
        return;
      }
      if (error) {
        flag("INVALID_LINK", error.message);
        return;
      }
      const { feedback, action, spoken, movie, bridge, failed, next } = result;
      const id = storyObservationId(state, choice.id);
      routes.push({ id, trail, result });
      seen.add(id);
      if (
        ![feedback, action, spoken, movie].some(
          (v) => typeof v === "string" && v.trim(),
        )
      )
        flag("NO_FEEDBACK", "No stated consequence");
      if (result.needsBridge && !(typeof bridge === "string" && bridge.trim()))
        flag("NO_BRIDGE", "Missing handoff");
      if (failed && result.successOnly)
        flag("FALSE_SUCCESS", "Success-only action on a failed route");
      if (observations) {
        const row = observations[id];
        if (!row) flag("NOT_OBSERVED", "No recorded playback");
        else {
          if (
            row.node !== next.node ||
            key({ node: row.node, flags: list(row.flags) }) !== key(next)
          )
            flag(
              "WRONG_STATE",
              "Playback reached a different scene or inventory",
            );
          if (row.commits !== 1) flag("COMMIT_COUNT", "Expected one commit");
          if (
            !row.shown ||
            row.shown !== (action || movie || spoken || feedback)
          )
            flag("WRONG_FEEDBACK", "Expected consequence not observed");
          if (bridge && row.bridge !== bridge)
            flag("BRIDGE_NOT_SHOWN", "Missing transition");
          if (!row.readyBeforeClock)
            flag("EARLY_CLOCK", "Clock started before first frame");
        }
      }
    },
  );
  if (report.truncated) findings.push({ code: "STATE_LIMIT" });
  const unreachable = Object.keys(graph).filter(
    (n) => !report.nodes.includes(n),
  );
  return {
    ...report,
    unreachable,
    findings,
    routes,
    passed: !findings.length && !unreachable.length,
    playbackChecked: !!observations && seen.size > 0,
  };
}
// Keep the previous scene on screen until the new media's first frame is ready.
export function createStoryTransition({ load, ready, enter, timeout = 12000 }) {
  if (
    ![load, ready, enter].every((f) => typeof f === "function") ||
    !(timeout > 0)
  )
    throw Error("Expected load, ready and enter callbacks");
  let current, warm;
  const cancel = () => {
    current?.abort();
    warm?.abort();
  };
  async function run(fn, controller) {
    const { signal } = controller;
    let end;
    const stop = new Promise((_, reject) => {
      end = () => reject(signal.reason);
      signal.addEventListener("abort", end, { once: true });
    });
    const timer = setTimeout(
      () => controller.abort(new Error("Scene timeout")),
      timeout,
    );
    try {
      return await Promise.race([fn(signal), stop]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", end);
    }
  }
  return {
    cancel,
    async prefetch(plan) {
      warm?.abort();
      const c = (warm = new AbortController());
      try {
        return await run(
          (signal) =>
            Promise.allSettled(
              [...new Set(plan.files)].map((f) =>
                load(f, { signal, priority: "ahead" }),
              ),
            ),
          c,
        );
      } catch (e) {
        if (c.signal.aborted && e?.name === "AbortError") return [];
        throw e;
      }
    },
    async switchTo(result) {
      cancel();
      const c = (current = new AbortController());
      try {
        await run(
          (signal) => ready(result, { signal, priority: "current", load }),
          c,
        );
        if (c.signal.aborted || c !== current) return false;
        enter(result);
        return true;
      } catch (e) {
        if (c.signal.aborted && e?.name === "AbortError") return false;
        throw e;
      }
    },
  };
}
