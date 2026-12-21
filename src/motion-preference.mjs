const query = "(prefers-reduced-motion: reduce)";
const fullMotion = Object.freeze({
  reduced: false,
  accent: (normal) => normal,
});

export function createMotionPreference(
  environment = globalThis,
  { followSystem = false } = {},
) {
  // The host may enable this preference before the work starts. Game rendering
  // uses the authored effects by default. Only opt-in decorative surfaces read it.
  if (!followSystem) return fullMotion;
  const media = environment.matchMedia?.(query);
  return {
    // Read live so host preference changes also apply to an in-progress scene.
    get reduced() {
      return media?.matches === true;
    },
    accent(normal, reduced = 0) {
      return media?.matches === true ? reduced : normal;
    },
  };
}
