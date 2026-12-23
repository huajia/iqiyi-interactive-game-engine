export type Point2D = { x: number; y: number };
export type Matrix2D = [number, number, number, number, number, number];
export interface Scope {
  own(cleanup: () => void): unknown;
}
export interface Plugin {
  id: string;
  apiVersion?: 1;
  requires?: string[];
  provides?: string[];
  install(context: Record<string, unknown>, scope: Scope): void | (() => void);
  register(registry: PluginRegistry): void;
  uninstall?(): void;
  verify?(harness: unknown): unknown;
}
export class PluginRegistry {
  constructor(options?: {
    engineVersion?: string;
    context?: Record<string, unknown>;
  });
  install(plugin: Plugin): () => boolean;
  provide<T>(id: string, capability: string, value: T): T;
  get<T = unknown>(capability: string): T | undefined;
  uninstall(id: string): boolean;
  verify(harness: unknown): Promise<unknown[]>;
  dispose(): void;
}
export class SceneScope implements Scope {
  own(cleanup: () => void): () => void;
  dispose(): void;
}
export interface ResourceLease<T> {
  ready: Promise<T>;
  release(): boolean;
  readonly active: boolean;
}
export class ResourcePool<T = unknown, K = string> {
  constructor(options: {
    load: (key: K, options: { signal: AbortSignal }) => T | Promise<T>;
    destroy?: (value: T, key: K) => void;
    onError?: (error: unknown, key: K) => void;
  });
  acquire(key: K, options?: { signal?: AbortSignal }): ResourceLease<T>;
  snapshot(): { key: K; refs: number; ready: boolean }[];
  dispose(): void;
}
export interface FramePolicy {
  fps?: number;
  animated?: boolean;
  covered?: boolean;
  idleMs?: number;
}
export class FrameHost {
  constructor(options?: {
    monitor?: FrameMonitor;
    pressure?: FramePressure;
    now?: () => number;
    update?: (time: number) => void;
    draw?: (time: number) => void;
    policy?: () => FramePolicy;
    request?: (callback: FrameRequestCallback) => number;
    cancel?: (id: number) => void;
    onError?: (phase: string, error: unknown) => void;
  });
  start(): void;
  stop(): void;
  invalidate(): void;
  dispose(): void;
  snapshot(): Record<string, unknown>;
}
export function withCanvasState<T>(
  ctx: CanvasRenderingContext2D,
  draw: () => T,
): T;
export class ResourcePipeline {
  constructor(options?: {
    concurrency?: number;
    backgroundConcurrency?: number;
    onChange?: () => void;
  });
  define<T>(
    id: string,
    run: (options: { signal: AbortSignal }) => T | Promise<T>,
  ): unknown;
  ensure<T = unknown>(
    id: string,
    options?: { priority?: number; signal?: AbortSignal; retry?: boolean },
  ): Promise<T>;
  release(id: string): boolean;
  dispose(): void;
  snapshot(): Record<string, unknown>;
}
export class AssetLoadError extends Error {
  url?: string;
  attempts?: number;
}
export class AssetLoader {
  constructor(options?: Record<string, unknown>);
  loadImage(
    url: string,
    options?: Record<string, unknown>,
  ): Promise<HTMLImageElement>;
  clear(url: string): void;
  dispose(): void;
}
export class PriorityImages {
  constructor(
    loader: AssetLoader,
    pipeline: ResourcePipeline,
    options?: { priority?: number },
  );
  loadImage(
    url: string,
    options?: Record<string, unknown>,
  ): Promise<HTMLImageElement>;
}
export function createStageLoader(options?: Record<string, unknown>): {
  stage(options: { current?: string[]; next?: string[]; retry?: boolean }): {
    currentReady: Promise<unknown[]>;
    nextReady: Promise<PromiseSettledResult<unknown>[]>;
  };
  get(file: string): unknown;
  retry(): unknown;
  dispose(): void;
};
export class Autosave<T = unknown> {
  constructor(options: {
    storage: {
      get(key: string): Promise<string>;
      set(key: string, value: string): Promise<unknown>;
    };
    key: string;
    initial?: T;
    schema?: number;
    validate?: (value: T) => boolean;
    [key: string]: unknown;
  });
  load(): Promise<T | null>;
  change(value: T, options?: { immediate?: boolean }): Promise<boolean>;
  flush(): Promise<boolean>;
  snapshot(): Record<string, unknown>;
  dispose(): void;
}
export interface RigSample {
  world: Map<string, Matrix2D>;
  sockets: Record<string, Point2D & { matrix: Matrix2D }>;
  clamped: string[];
}
export function createRig2D(definition: {
  bones: {
    id: string;
    parent?: string | null;
    bind: [number, number];
    limits?: [number, number];
  }[];
  sockets?: { id: string; bone: string; offset: [number, number] }[];
}): {
  sample(options?: {
    position?: Point2D;
    scale?: number;
    pose?: Record<string, { angle?: number; x?: number; y?: number }>;
  }): RigSample;
};
export function solveTwoLink(options: {
  root: Point2D;
  target: Point2D;
  lengthA: number;
  lengthB: number;
  bend?: number;
}): { joint: Point2D; end: Point2D; reachable: boolean; error: number };
export class FootPlant {
  update(options: { supporting: boolean; worldPoint: Point2D }): Point2D;
  reset(): void;
}
export function paintBitmapRig(
  ctx: CanvasRenderingContext2D,
  sample: RigSample,
  layers: {
    bone: string;
    image: CanvasImageSource;
    x: number;
    y: number;
    width: number;
    height: number;
  }[],
): void;
export function pixiRendererPlugin(options: {
  renderer: {
    canvas: HTMLCanvasElement;
    render(options: { container: unknown }): void;
    resize(width: number, height: number, resolution?: number): void;
    destroy(removeCanvas?: boolean): void;
  };
  stage: unknown;
  ownsRenderer?: boolean;
}): Plugin;
export class CooperativeTask {
  constructor(
    loadRuntime: () => Promise<
      (host: {
        cooperative: true;
        postMessage(value: unknown, transfer?: Transferable[]): void;
        setMessageHandler(handler: (event: MessageEvent) => void): void;
        setTimeout: typeof setTimeout;
        clearTimeout: typeof clearTimeout;
        createCanvas(
          width: number,
          height: number,
        ): HTMLCanvasElement | OffscreenCanvas;
      }) => void | (() => void)
    >,
    options?: {
      Channel?: typeof MessageChannel;
      changed?: (mode: string) => void;
    },
  );
  readonly ready: Promise<void>;
  mode: string;
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((error: unknown) => void) | null;
  postMessage(value: unknown, transfer?: Transferable[]): void;
  terminate(): void;
}
export const resourcePoolPlugin: Plugin;
export const rig2DPlugin: Plugin;
export const rigbySvgPlugin: Plugin;
export function bindRigbySprite(
  snapshot: unknown,
  vectorArt: unknown,
): {
  art: unknown;
  sample(
    clip: string | null,
    time: number,
    offsets?: Record<string, [number, number]>,
  ): void;
  bones(): unknown[];
  clips: { name: string; duration: number }[];
};
export function createRenderSurface(options?: Record<string, unknown>): {
  canvas: HTMLCanvasElement;
  renderer: unknown;
  backend: string;
  fallbackReason: string | null;
};
export function bindBuiltInInput(
  input: HTMLInputElement | HTMLTextAreaElement,
  host: HTMLElement,
  options?: Record<string, unknown>,
): { dispose(): void; [key: string]: unknown };
export function bindTopInputWindow(
  element: HTMLElement,
  options?: Record<string, unknown>,
): { dispose(): void; [key: string]: unknown };

export interface ReleaseDescriptor {
  schema: 1;
  project: string;
  buildId: string;
  version: string;
  entry: string;
  entryBytes: number;
  entrySha256: string;
  stylesheet?: string;
  stylesheetBytes?: number;
  stylesheetSha256?: string;
  resources?: { file: string; bytes: number; sha256: string }[];
}
export interface ReleaseState {
  status: "current" | "available" | "waiting" | "reloading" | "disposed";
  current: string;
  available: ReleaseDescriptor | null;
  requested: boolean;
  error: string | null;
}
export function validRelease(value: unknown, project: string): boolean;
export function createReleaseMonitor(options: {
  project: string;
  buildId: string;
  url?: string;
  baseURL?: string;
  fetcher?: typeof fetch;
  environment?: unknown;
  intervalMs?: number;
  timeoutMs?: number;
  canReload?: () => boolean;
  beforeReload?: (next: ReleaseDescriptor) => unknown | Promise<unknown>;
  reload?: (url: string) => void;
  onChange?: (state: ReleaseState) => void;
}): {
  start(): void;
  check(): Promise<ReleaseState>;
  requestReload(): Promise<boolean>;
  safePoint(): Promise<boolean>;
  snapshot(): ReleaseState;
  dispose(): void;
};
export function configureAssetRevisions(
  files: Record<string, string>,
  options: { baseURL?: string; revision: string },
): () => void;
export function resolveAssetURL(value: string): string;
export type DataDecryptor = (
  key: Uint8Array,
  nonce: Uint8Array,
  ciphertext: Uint8Array,
  additionalData: Uint8Array,
) => Uint8Array;
export function openTextTable(
  packet: string,
  decrypt: DataDecryptor,
): readonly string[];
export function openAudioPacket(
  packet: string,
  decrypt: DataDecryptor,
): Uint8Array;
export function createProtectedAudio(
  source: string | { url: string },
  decrypt: DataDecryptor,
  metadata: { format: "mp3" | "m4a" | "wav"; bytes: number },
): {
  readonly format: "mp3" | "m4a" | "wav";
  readonly bytes: number;
  readonly protectedAudio: true;
  loadBytes(options?: {
    fetcher?: typeof fetch;
    signal?: AbortSignal;
    cache?: RequestCache;
  }): Promise<ArrayBuffer>;
};

export function runCooperativeSteps(
  iterator: Iterator<unknown>,
  options?: {
    signal?: AbortSignal;
    budgetMs?: number;
    maxSteps?: number;
    document?: Document;
    now?: () => number;
  },
): Promise<void>;
export function createRasterImage(
  canvas: HTMLCanvasElement,
  options?: { changed?: () => void; createBitmap?: typeof createImageBitmap },
): {
  image: HTMLCanvasElement | ImageBitmap;
  pending: boolean;
  native: boolean;
  disposed: boolean;
  dispose(): void;
};
export function createClassicModule<T extends object>(options: {
  url: string;
  document?: Document;
  timeoutMs?: number;
  autoRetry?: boolean;
  retryDelays?: number[];
}): {
  load(options?: { signal?: AbortSignal; priority?: number }): Promise<T>;
  snapshot(): unknown;
  dispose(): void;
};
export function publishClassicModule(
  value: object,
  document?: Document,
): boolean;

export class AdaptiveQuality {
  constructor(options?: {
    levels?: { id: string; detail: number }[];
    initialLevel?: string;
    windowMs?: number;
    minSamples?: number;
    downCooldownMs?: number;
    upCooldownMs?: number;
    recoveryWindows?: number;
    smoothingMs?: number;
    maxGapMs?: number;
  });
  resetSampling(): void;
  setMode(mode: string): ReturnType<AdaptiveQuality["snapshot"]>;
  observe(frame: {
    now: number;
    cpuMs: number;
    active?: boolean;
    targetFps?: number;
  }): ReturnType<AdaptiveQuality["snapshot"]>;
  snapshot(): {
    mode: string;
    level: number;
    id: string;
    detail: number;
    targetDetail: number;
    changes: number;
    reason: string;
    lastWindow: unknown;
  };
}
export const resourceRetryDelays: readonly number[];
export function waitForResourceRetry(
  ms: number,
  options?: {
    signal?: AbortSignal;
    environment?: typeof globalThis;
    document?: Document;
  },
): Promise<void>;
export function retryResource<T>(
  read: (options: { signal?: AbortSignal; attempt: number }) => Promise<T>,
  options?: {
    signal?: AbortSignal;
    delays?: readonly number[];
    onFailure?: (error: unknown, attempt: number) => void;
    environment?: typeof globalThis;
    document?: Document;
  },
): Promise<T>;
export function bindRiggedSvg(
  source: string,
): ReturnType<typeof bindRigbySprite>;
export function readBoundSvg(source: string): {
  snapshot: unknown;
  vectors: unknown;
};
export interface PaperOptions {
  style?: "courier" | "botanist";
  pose?: "idle" | "wave" | "carry" | "reach";
  mood?: "smile" | "focus" | "blink" | "surprise";
  left?: [number, number];
  right?: [number, number];
  look?: number;
  tilt?: number;
  coat?: string;
  accent?: string;
  hair?: string;
  skin?: string;
  prop?: boolean;
}
export interface PaperActor {
  sockets: RigSample["sockets"];
  misses: { id: string; error: number }[];
  width: number;
  height: number;
  layers: unknown[];
}
export function paperActor(options?: PaperOptions): PaperActor;
export function actorLayersSvg(actor: PaperActor): string;
export function paintActor(
  ctx: CanvasRenderingContext2D,
  actor: PaperActor,
  options?: { x?: number; y?: number; scale?: number; skip?: string[] },
): void;
export function wristPair(options?: {
  first?: PaperOptions;
  second?: PaperOptions;
  distance?: number;
  height?: number;
  release?: number;
}): {
  a: PaperActor;
  b: PaperActor;
  contact: boolean;
  error: number;
  distance: number;
  point: Point2D;
};
export function paintWristPair(
  ctx: CanvasRenderingContext2D,
  pair: ReturnType<typeof wristPair>,
): void;
export type StoryState = { node: string; flags?: string[] };
export type StoryGraph = Record<string, Record<string, unknown>>;
export type StoryResult = {
  id: string;
  from: string;
  next: StoryState;
  feedback: string;
  caption: string;
  bridge: string;
  action?: string;
  cut: "dissolve" | "black";
  failed: boolean;
  assets: string[];
};
export function storyScene(
  graph: StoryGraph,
  state: StoryState,
): Record<string, unknown> & { choices: { id: string; label?: string }[] };
export function chooseStory(
  graph: StoryGraph,
  state: StoryState,
  id: string,
): StoryResult;
export function storyObservationId(state: StoryState, id: string): string;
export interface SceneWindow {
  files: string[];
  nodes: string[];
  states: number;
  truncated: boolean;
}
export function planSceneWindow(
  graph: StoryGraph,
  state: StoryState,
  options?: { depth?: number; maxStates?: number },
): SceneWindow;
export function checkStory(
  graph: StoryGraph,
  state: StoryState,
  options?: { maxStates?: number; observations?: Record<string, unknown> },
): SceneWindow & {
  passed: boolean;
  playbackChecked: boolean;
  unreachable: string[];
  findings: { code: string }[];
  routes: { id: string; trail: string[][]; result: StoryResult }[];
};
export type StoryLoad = (
  file: string,
  options: { signal: AbortSignal; priority: "current" | "ahead" },
) => unknown;
export function createStoryTransition(options: {
  load: StoryLoad;
  ready: (
    result: StoryResult,
    options: { signal: AbortSignal; priority: "current"; load: StoryLoad },
  ) => unknown;
  enter: (result: StoryResult) => void;
  timeout?: number;
}): {
  cancel(): void;
  prefetch(plan: SceneWindow): Promise<unknown[]>;
  switchTo(result: StoryResult): Promise<boolean>;
};

export interface NavigationPoint {
  x: number;
  z: number;
}
export interface NavigationObstacle extends NavigationPoint {
  width: number;
  depth: number;
}
export interface NavigationOptions {
  minX?: number;
  maxX?: number;
  minZ?: number;
  maxZ?: number;
  cell?: number;
  radius?: number;
  obstacles?: NavigationObstacle[];
}
export class GridNavigation {
  constructor(options?: NavigationOptions);
  revision: number;
  obstacles: NavigationObstacle[];
  setObstacles(obstacles: NavigationObstacle[]): void;
  clear(x: number, z: number): boolean;
  segment(from: NavigationPoint, to: NavigationPoint): boolean;
  path(from: NavigationPoint, to: NavigationPoint): NavigationPoint[] | null;
  nearest(
    point: NavigationPoint,
    options?: { maxDistance?: number },
  ): NavigationPoint | null;
  move(
    actor: NavigationPoint & {
      route?: NavigationPoint[] | null;
      routeKey?: string | null;
    },
    to: NavigationPoint,
    distance: number,
  ): boolean;
}
export class CarryTransfers {
  constructor(options?: {
    duration?: number;
    stagger?: number;
    maxFlights?: number;
  });
  clear(): void;
  queue(event: {
    actorId: string;
    item: string;
    count?: number;
    kind?: "pickup" | "drop";
    position: { x: number; y: number; z: number };
    base?: number;
    origin?: { x: number; y: number; z: number };
    duration?: number;
    arc?: number;
    targetId?: string;
    stationId?: string;
    recipientId?: string;
  }): number[];
  drainFinished(): {
    id: number;
    actorId: string;
    item: string;
    kind: "pickup" | "drop";
    targetId?: string;
    stationId?: string;
    recipientId?: string;
    position: { x: number; y: number; z: number };
  }[];
  advance(seconds: number, options?: { paused?: boolean }): void;
  view(): Record<string, any>[];
  pending(actorId: string, item: string): number;
  bounce(actorId: string): number;
}
export function carryArc(
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
  progress: number,
  options?: { height?: number },
): { x: number; y: number; z: number };
export function carryItemHeight(item: string): number;
export function carryStackOffset(
  items: Record<string, number>,
  slot: number,
): { x: number; y: number; z: number };
export function createCarryVisuals(
  THREE: any,
  options?: { look?: any; batch?: boolean; frustum?: any; gradientMap?: any },
): {
  root: any;
  sync(options: Record<string, any>): void;
  snapshot(): { objects: number; flights: number; held: number };
  dispose(): void;
};
export interface StationVisit extends NavigationPoint {
  id: string;
  action?: "pick" | "drop";
  item?: string;
  ready: boolean;
  progress: number;
}
export class StationContact {
  constructor(options?: {
    radius?: number;
    releaseRadius?: number;
    dwell?: number;
    interval?: number;
    maxSpeed?: number;
    lockDirection?: boolean;
  });
  reset(): void;
  advance(
    seconds: number,
    actor: NavigationPoint,
    stations: (NavigationPoint & {
      id: string;
      action?: "pick" | "drop";
      item?: string;
    })[],
    options?: { speed?: number; paused?: boolean },
  ): StationVisit | null;
}
export type MotionValue = number | readonly number[];
export type MotionEasing =
  | "linear"
  | "hold"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "smoothstep"
  | "backOut";
export interface MotionTimeline {
  readonly durationMs: number;
  readonly trackIds: readonly string[];
  sample(timeMs: number): Record<string, number | number[]>;
}
export function createMotionTimeline(options: {
  durationMs: number;
  tracks?: {
    id: string;
    keyframes: { at: number; value: MotionValue; ease?: MotionEasing }[];
  }[];
}): MotionTimeline;
export interface MotionPreference {
  readonly reduced: boolean;
  accent(normal: number, reduced?: number): number;
}
export function createMotionPreference(
  environment?: { matchMedia?(query: string): { readonly matches: boolean } },
  options?: { followSystem?: boolean },
): MotionPreference;
export class MotionClock {
  constructor(options: {
    durationMs: number;
    maxDeltaMs?: number;
    loop?: boolean;
    rate?: number;
  });
  readonly timeMs: number;
  readonly playing: boolean;
  play(): void;
  pause(): void;
  seek(timeMs: number): number;
  stepFrames(count: number, fps: number): number;
  tick(hostTimeMs: number): number;
  snapshot(): {
    timeMs: number;
    durationMs: number;
    playing: boolean;
    loop: boolean;
    rate: number;
    closed: boolean;
  };
  dispose(): void;
}
export class DampedSpring {
  constructor(options?: {
    value?: number;
    target?: number;
    velocity?: number;
    frequencyHz?: number;
    dampingRatio?: number;
    maxDeltaMs?: number;
    restDelta?: number;
    restSpeed?: number;
  });
  readonly value: number;
  readonly velocity: number;
  readonly target: number;
  readonly settled: boolean;
  setTarget(value: number): void;
  impulse(velocity: number): void;
  snap(value?: number): void;
  advance(deltaMs: number): number;
  snapshot(): {
    value: number;
    target: number;
    velocity: number;
    settled: boolean;
    closed: boolean;
  };
  dispose(): void;
}
export interface InteractionFeedbackEvent {
  kind:
    | "take"
    | "receive"
    | "produce"
    | "serve"
    | "cash"
    | "upgrade"
    | "blocked"
    | "target";
  targetId: string;
  x: number;
  y?: number;
  z: number;
  strength?: number;
}
export class InteractionFeedback {
  constructor(options?: { maxTargets?: number; maxBursts?: number });
  emit(event: InteractionFeedbackEvent): number;
  advance(seconds: number, options?: { paused?: boolean }): void;
  view(id: string): { kind: string | null; bump: number; intensity: number };
  snapshot(): Record<string, any>;
  clear(): void;
  dispose(): void;
}
export function createInteractionFeedbackVisuals(
  THREE: any,
  options?: { maxBursts?: number; particlesPerBurst?: number },
): {
  root: any;
  update(state: any, camera: any): void;
  snapshot(): Record<string, any>;
  dispose(): void;
};
export function prepareStaticSceneAsset(options: {
  id: string;
  parts: {
    positions: number[];
    normals: number[];
    indices: number[];
    color: number[];
  }[];
  source: {
    uri: string;
    revision: string;
    license: string;
    attribution: string;
  };
  metersPerUnit?: number;
  upAxis?: "y" | "z";
  palette?: number[][];
  anchors?: Record<string, number[]>;
  maxTriangles?: number;
  maxVertices?: number;
}): Record<string, any>;
export interface FrameCost {
  samples: number;
  p50: number | null;
  p95: number | null;
  max: number | null;
}
export class FrameMonitor {
  constructor(options?: {
    size?: number;
    quality?: {
      observe(x: object): unknown;
      resetSampling(): void;
      snapshot(): unknown;
    };
    now?: () => number;
  });
  input(key: string, at?: number): void;
  applied(key: string): void;
  cancel(key: string): void;
  reset(): void;
  record(row: {
    start: number;
    updated: number;
    beforeDraw: number;
    end: number;
    active: boolean;
    fps: number;
  }): void;
  snapshot(): {
    frames: number;
    pending: number;
    dropped: number;
    ms: Record<
      "update" | "draw" | "total" | "interval" | "inputToDraw",
      FrameCost
    >;
    quality?: unknown;
  };
}
export class ActionBuffer<T = boolean> {
  constructor(options?: { windowMs?: number; capacity?: number });
  advance(dtMs: number): void;
  push(key: string, value?: T): boolean;
  take(key: string, ready?: boolean): T | undefined;
  cancel(key: string): boolean;
  clear(): void;
}
export class ResidentCache<T = unknown> {
  constructor(options: {
    maxBytes: number;
    destroy?: (value: T) => void;
    onError?: (error: unknown) => void;
  });
  acquire(
    key: string | number,
    bytes: number,
    make: () => T,
  ): { value: T; release(): boolean } | null;
  trim(target?: number): number;
  dispose(): void;
  snapshot(): Record<string, number>;
}
export interface SweepPoint {
  x: number;
  y: number;
}
export interface SweepContact {
  t: number;
  nx: number;
  ny: number;
  depth: number;
  id: string | number;
  part: number;
  bounce: number;
}
export class SweepWorld {
  constructor(options?: { cellSize?: number; maxCells?: number });
  set(
    id: string | number,
    segments: {
      a: SweepPoint;
      b?: SweepPoint;
      radius?: number;
      bounce?: number;
    }[],
  ): void;
  remove(id: string | number): boolean;
  clear(): void;
  cast(p: SweepPoint, delta: SweepPoint, radius: number): SweepContact | null;
  step(
    body: SweepPoint & { radius: number; vx: number; vy: number },
    seconds: number,
    options?: { limit?: number; restitution?: number },
  ): {
    contacts: Array<SweepContact & SweepPoint & { at: number; speed: number }>;
    unconsumed: number;
  };
}
export class PhysicsRelations {
  constructor(Matter: any, options?: { hz?: number; maxFrameMs?: number });
  add(...items: any[]): any;
  pin(id: string, body: any, point: SweepPoint): any;
  compound(
    parts: Array<
      SweepPoint &
        (
          | { kind: "disk"; radius: number }
          | { kind: "box"; width: number; height: number; angle?: number }
        )
    >,
    options?: object,
  ): any;
  connect(
    id: string,
    a: any,
    b: any,
    options?: {
      length?: number;
      stiffness?: number;
      damping?: number;
      pointA?: SweepPoint;
      pointB?: SweepPoint;
    },
  ): any;
  release(id: string): boolean;
  step(ms: number, afterStep?: (ms: number) => boolean | void): void;
  dispose(): void;
}
export interface MountedScene {
  root: any;
  anchor(key: string): any;
  play(name: string, fadeSeconds?: number): void;
  update(seconds: number): void;
  contextLost(): void;
  snapshot(): Record<string, unknown>;
  dispose(): void;
}
export interface SceneOptions {
  batch?: boolean;
  cellSize?: number;
  distances?: number[];
  maxBufferBytes?: number;
  maxTextureBytes?: number;
}
export function mountSceneAsset(
  THREE: any,
  data: object,
  options?: SceneOptions & { images?: Map<string, unknown> },
): MountedScene;
export function openSceneAsset(
  THREE: any,
  url: string,
  options?: SceneOptions & {
    signal?: AbortSignal;
    read?: (path: string, options: object) => Promise<Blob>;
    decodeImage?: (blob: Blob, signal?: AbortSignal) => Promise<unknown>;
  },
): Promise<MountedScene>;
export function createTracers(
  THREE: any,
  options?: { capacity?: number; color?: number },
): {
  root: any;
  begin(): void;
  emit(a: any, b: any, strength?: number): boolean;
  end(): void;
  snapshot(): object;
  dispose(): void;
};

export class FramePressure {
  constructor(onChange?: (busy: boolean) => void);
  hold(reason: string): () => void;
  sample(
    ms: number,
    options?: { fps?: number; drawn?: boolean; idle?: boolean },
  ): void;
  snapshot(): {
    busy: boolean;
    overBudget: boolean;
    costMs: number;
    yields: number;
    holds: string[];
  };
}

export interface LandscapeView {
  landscape: boolean;
  turn: 0 | 1;
  width: number;
  height: number;
  native: "unavailable" | "pending" | "unconfirmed" | "portrait" | "landscape";
  hostCapsule: boolean;
}
export interface LandscapeBridge {
  hasBridge(): boolean;
  call(
    group: string,
    method: string,
    params: { orientation: "landscape" | "auto" },
  ): Promise<unknown>;
}
export interface LandscapeDrag {
  active: boolean;
  x: number;
  y: number;
  originX: number;
  originY: number;
  offsetX: number;
  offsetY: number;
}
export interface ViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export function createLandscapeViewport(options: {
  main: HTMLElement;
  surface?: Element;
  landscape?: boolean;
  viewport?: () => { width: number; height: number };
  touch?: () => boolean;
  changed?: (state: LandscapeView) => void;
}): {
  view(): LandscapeView;
  resize(): LandscapeView;
  connect(bridge: LandscapeBridge | null): void;
  setLandscape(enabled: boolean): void;
  point(clientX: number, clientY: number): { x: number; y: number };
  clientPoint(x: number, y: number): { x: number; y: number };
  vector(x: number, y: number): { x: number; y: number };
  rect(rect: Pick<DOMRect, "left" | "top" | "width" | "height">): ViewportRect;
  drag<T extends LandscapeDrag>(raw: T): T;
  dispose(): void;
};
export function hostMenuLayout(
  width: number,
  height: number,
  options?: {
    enabled?: boolean;
    turn?: 0 | 1;
    minWidth?: number;
    menuHeight?: number;
    widthRatio?: number;
    insetTop?: number;
    insetRight?: number;
  },
): ViewportRect & { reserved: ViewportRect | null };
