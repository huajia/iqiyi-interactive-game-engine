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
  readonly signal: AbortSignal;
  listen(target: EventTarget, type: string, listener: EventListener, options?: AddEventListenerOptions | boolean): () => void;
  own(cleanup: (reason?: unknown) => void): () => void;
  dispose(reason?: unknown): void;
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

export interface RoleMemory {v:1;scope:string;turn:number;lines:object[];facts:object[];hits:object[]}
export interface RoleContext {scope:string;card?:string;lore?:object[];budget?:number}
export function createTavern(config:RoleContext&{keep?:number;maxFacts?:number},saved?:RoleMemory):{
  prepare(opts:{input?:string;scene:string;stage?:string;topics?:string[];recall?:string[]}):{id:string;pe:string};
  commit(token:{id:string;pe:string},opts:{reply:string;remember?:object[];drop?:string[];privateTurn?:boolean}):string;
  forget(source:string):void;snapshot():RoleMemory;dispose():void};
export function createRoleScene(config:RoleContext&{bridge:ConstructorParameters<typeof TaodouRoles>[0];role:{id:string;name:string};saved?:RoleMemory;accept?:(text:string)=>boolean|Promise<boolean>}):{
  draft(opts:{input:string;scene:string;stage?:string;topics?:string[];recall?:string[];maxTokens?:number;signal?:AbortSignal}):Promise<
    {status:'draft';choices:readonly [string,string];select(index:0|1):{status:'accepted';turn:number;entryId:string;text:string}|{status:'cancelled'|'rejected'};discard():void}|
    {status:'cancelled'|'busy'|'unavailable'|'rejected'|'edit';reason?:string}>;
  readonly busy:boolean;reply(opts:{input:string;scene:string;stage?:string;topics?:string[];recall?:string[];maxTokens?:number;voice?:boolean;signal?:AbortSignal}):Promise<
    {status:'accepted';turn:number;entryId:string;text:string;audioUrl?:string}|{status:'cancelled'|'busy'|'unavailable'|'rejected'|'edit';reason?:string}>;
  cancel():void;forget(source:string):void;snapshot():RoleMemory;dispose():void};
export interface TaodouCard {
  roleId:string; roleName:string; qVersionImage:string; briefDesc:string;
}
export interface TaodouPage {
  current:number; size:number; total:number; pages:number; items:TaodouCard[];
}
export interface TaodouPrompt {
  roleId:string; pe?:string; maxTokens?:number; generateVoice?:boolean;
}
export interface TaodouReply { text:string; audioUrl?:string; requestId?:string }
export interface TaodouOptions {
  createAudio?:null | ((url:string) => HTMLAudioElement);
  onRequestId?:(info:{method:string;requestId:string;code:number}) => void;
}
export class TaodouRoles {
  constructor(bridge:{call(group:string, method:string, params:object, options:{timeoutMs:number;signal?:AbortSignal}):Promise<unknown>}, options?:TaodouOptions);
  readonly busy:boolean;
  readonly retryAfterMs:number;
  readonly lastRequestId:string | undefined;
  isTextOnly(roleId:string):boolean;
  list(query?:{searchKey?:string;page?:number;size?:number}, options?:{signal?:AbortSignal}):Promise<TaodouPage>;
  get(roleId:string | readonly string[], options?:{signal?:AbortSignal}):Promise<TaodouCard | TaodouCard[]>;
  speak(params:TaodouPrompt):Promise<TaodouReply>;
  send(params:TaodouPrompt):Promise<TaodouReply>;
  clearContext(roleId?:string):void;
  stopVoice():void;
  dispose():void;
}

export class FixedStep {
 constructor(options?:{hz?:number;maxSteps?:number});
 readonly alpha:number; reset():void;
 advance(deltaMs:number,tick:(seconds:number,index:number)=>boolean|void):{steps:number;alpha:number;droppedMs:number};
}
export class AdaptiveDownloads {
 constructor(options:{apply:(limits:{concurrency:number;backgroundConcurrency:number})=>void;initial?:number;min?:number;max?:number;windowMs?:number});
 observe(row:object):void;snapshot():object;
}
export interface MediaCache {
 acquire(file:string,options?:{signal?:AbortSignal;priority?:number}):Promise<{url:string;release():void}>;
 pipeline:{setBackgroundPaused(value:boolean):void};prefetch(files:string[],options?:{priority?:number}):void;
 snapshot():object;dispose():void;
}
export function createMediaCache(index:object,options:{namespace:string;[key:string]:unknown}):MediaCache;
export function createStagedImages(cache:MediaCache,options?:object):{image(file:string,group:string):HTMLImageElement;ready(group:string,priority?:number):Promise<HTMLImageElement[]>;dispose():void};
export function createVideoTrack(video:HTMLVideoElement,cache:MediaCache,options?:object):{
 select(file:string):Promise<boolean>;prefetch(files:string[]):void;play():Promise<boolean>;pause(value?:boolean):void;unlock():void;snapshot():object;dispose():void};
export type PhonePalette=Partial<Record<'night'|'sun'|'aqua'|'light',string>>;
export type PhoneButton={face?:'crest'|'plate';id:string;x:number;y:number;icon?:string;label?:string;w?:number;h?:number;spot?:boolean;main?:boolean;disabled?:boolean};
export type PhoneTarget=PhoneButton&{w:number;h:number;round:boolean;icon:string};
export type PhoneGesture={kind:'tap'|'hold'|'drag'|'swipe';dx?:number;dy?:number}&({target:string;x?:number;y?:number}|SweepPoint&{target?:string});
export interface PhoneActions {move?:boolean;primary?:boolean|string;secondary?:boolean|string;pause?:boolean|string;buttons?:PhoneButton[]}
export type PhoneHUD<N extends object>=Omit<PhoneActions,'buttons'>&{
  buttons?:PhoneButton[]|((g:Game<N>)=>PhoneButton[]);
  hint?:PhoneGesture|false|((g:Game<N>)=>PhoneGesture|null);
};
export type ImpactKind='damage'|'critical'|'loss'|'heal'|'gain';
export type ImpactEvent={id:string|number;target:string|number;group:string|number;at:number;before:number;after:number;x:number;y:number;kind?:ImpactKind;direction?:number;label?:string;unit?:string};
export type ImpactBox={x:number;y:number;width:number;height:number};
export type ImpactView={width:number;height:number;avoid?:ImpactBox[];reduced?:boolean;colors?:Partial<Record<ImpactKind,string>>};
export type ImpactSample=SweepPoint&{target:string|number;group:string|number;amount:number;count:number;kind:ImpactKind;text:string;w:number;h:number;size:number;alpha:number};
export function createImpactNumbers(options?:{capacity?:number;mergeMs?:number;duration?:number}):{
  record(change:ImpactEvent):boolean;sample(ms:number,view:ImpactView):ImpactSample[];draw(ctx:CanvasRenderingContext2D,ms:number,view:ImpactView):ImpactSample[];clear():void};
export function phoneTargets(layout:ReturnType<typeof controlLayout>,actions?:PhoneActions):PhoneTarget[];
export function phoneHit(targets:PhoneTarget[],point:SweepPoint):string|null;
export function drawGesture(ctx:CanvasRenderingContext2D,gesture:PhoneGesture&SweepPoint,ms:number,options?:{reduced?:boolean;palette?:PhonePalette}):void;
export function createPhoneArt():{paint(ctx:CanvasRenderingContext2D,target:PhoneTarget,palette:Required<PhonePalette>,pressed:boolean,axis:SweepPoint):void;snapshot():{paints:number;reuses:number;retained:number};dispose():void};
export interface PhoneStyle {palette?:PhonePalette;paintIcon?:(ctx:CanvasRenderingContext2D,t:PhoneTarget,color:string)=>boolean}
export function drawPhoneUI(ctx:CanvasRenderingContext2D,targets:PhoneTarget[],options?:PhoneStyle&{ms?:number;input?:PadInput;gesture?:PhoneGesture&SweepPoint;reduced?:boolean;art?:ReturnType<typeof createPhoneArt>}):void;
export interface GameState<N extends object> {
  hud?:PhoneHUD<N>;
  focus?:keyof N & string;hintAfter?:number;
  enter?:(g:Game<N>,payload?:unknown)=>void;exit?:(g:Game<N>)=>void;
  update?:(g:Game<N>,seconds:number)=>void;on?:Record<string,(g:Game<N>,value:any)=>void>;
}
export interface Game<N extends object> {
  readonly state:string;readonly paused:boolean;readonly signal:AbortSignal;readonly ms:number;
  readonly layout?:ReturnType<typeof controlLayout>|{width:number;height:number};
  readonly session?:ReturnType<typeof createPlaySession>;readonly move:PadInput;
  readonly impacts:ReturnType<typeof createImpactNumbers>;
  readonly cue:N[keyof N]|null;readonly fx:ReturnType<typeof createFeedbackTrack>;
  node<K extends keyof N>(name:K):N[K];go(name:string,payload?:unknown):void;
  emit(name:string,value?:unknown):boolean;on(name:string,fn:(g:Game<N>,value:any)=>void):()=>boolean;
  after(seconds:number,fn:(g:Game<N>)=>void):()=>boolean;own(cleanup:()=>void):()=>void;
  step(dt:number):void;moveTo(x:number,y:number):void;progress():void;pause(value?:boolean):void;
  invalidate():void;snapshot():object;dispose():void;
}
export function createGame<N extends object>(options:{
  initial:string;states:Record<string,GameState<N>>;nodes?:N;canvas?:HTMLCanvasElement;ctx?:CanvasRenderingContext2D;
  ui?:false|PhoneStyle&{colors?:ImpactView['colors'];avoid?:(g:Game<N>)=>ImpactBox[]};
  controls?:boolean;external?:boolean;insets?:()=>Partial<Record<'top'|'right'|'bottom'|'left',number>>;
  viewport?:{view():{width:number;height:number;turn?:number};point(x:number,y:number):SweepPoint};
  audio?:AudioUnlockOptions;cache?:MediaCache;session?:Parameters<typeof createPlaySession>[0];
  update?:(g:Game<N>,dt:number)=>void;draw?:(g:Game<N>,alpha:number,detail:number)=>boolean|void;
}):Game<N>;
export interface AudioUnlockOptions {
  context:AudioContext|(()=>AudioContext);document?:Document;enabled?:()=>boolean;
  onReady?:(ctx:AudioContext)=>void;onError?:(error:unknown)=>void;timeoutMs?:number;
}
export function bindAudioUnlock(options:AudioUnlockOptions):{
  pause(value?:boolean):void;dispose():void;snapshot():{state:string;ready:boolean;pending:boolean;attempts:number;failures:number;last:string|null}};
export interface RenderSize {width:number;height:number;dpr:number;detail:number;ratio:number;pixelWidth:number;pixelHeight:number}
export interface RenderSurfaceOptions {
  view:()=>{width:number;height:number;dpr?:number};ctx?:CanvasRenderingContext2D;
  resize?:(size:RenderSize)=>void;maxRatio?:number;maxPixels?:number;maxSide?:number;
}
export function createRenderBudget(options:RenderSurfaceOptions):{apply(quality:AdaptiveQuality):RenderSize;snapshot():object};
export type MobileEngine='babylon'|'playcanvas'|'phaser'|'layaair';
export interface MobileRendererOptions {
  fps?:number;quality?:AdaptiveQuality;pipeline?:MediaCache['pipeline'];active?:()=>boolean;signal?:AbortSignal;
  maxPixels?:number;maxRatio?:number;maxSide?:number;view?:RenderSurfaceOptions['view'];
}
export type MobileOptions<K extends MobileEngine>=MobileRendererOptions & {onDetail?:(size:K extends 'phaser'?number:RenderSize)=>void};
export function mobileRendererPlugin<K extends MobileEngine>(kind:K,instance:object,options?:MobileOptions<K>):Plugin;
export function loadMobileRenderer<K extends MobileEngine,T extends object>(registry:PluginRegistry,kind:K,
  factories:Partial<Record<MobileEngine,(signal?:AbortSignal)=>Promise<{instance:T;dispose?():void}>>>,options?:MobileOptions<K>):
  Promise<{instance:T;observer:ReturnType<typeof observePhaser>;dispose():void}>;
export function observePhaser(game:{events:object},options?:{fps?:number;quality?:AdaptiveQuality;pipeline?:MediaCache['pipeline'];onDetail?:(detail:number)=>void;now?:()=>number;active?:()=>boolean}):{
  monitor:FrameMonitor;pressure:FramePressure;quality:AdaptiveQuality;dispose():void;snapshot():object};
export function createPlaySession(options:{audio?:AudioUnlockOptions;surface?:RenderSurfaceOptions;pipeline?:MediaCache['pipeline'];quality?:AdaptiveQuality;step?:{hz?:number;maxSteps?:number};update?:(seconds:number,index:number)=>boolean|void;draw?:(time:number,alpha:number,detail:number)=>boolean|void;policy?:()=>FramePolicy;onPause?:(paused:boolean)=>void;[key:string]:unknown}):{
 host:FrameHost;sound:ReturnType<typeof bindAudioUnlock>|null;budget:ReturnType<typeof createRenderBudget>|null;monitor:FrameMonitor;pressure:FramePressure;quality:AdaptiveQuality;start():void;invalidate():void;pause(value?:boolean):void;readonly paused:boolean;snapshot():object;dispose():void};
export function createDecodePool<T>(options:{decode:(key:string,options:{signal:AbortSignal})=>Promise<T>;bytes:(value:T)=>number;maxBytes:number;destroy?:(value:T)=>void;onError?:(error:unknown)=>void}):{
 acquire(key:string,options?:{signal?:AbortSignal}):{ready:Promise<T>;release():boolean};trim(target?:number):void;snapshot():object;dispose():void};
export function createPixiLayer(options:{renderer:any;stage:object;invalidate?:()=>void}):{draw(animated?:boolean):boolean;resize(w:number,h:number,resolution?:number):boolean;invalidate():void;snapshot():object;dispose():void};
export type ActionCircle={x:number;y:number;r:number};
export function controlLayout(view:{width:number;height:number;turn?:number;hostCapsule?:boolean},insets?:Partial<Record<'top'|'left'|'bottom'|'right',number>>):{
 width:number;height:number;move:ActionCircle;primary:ActionCircle;secondary:ActionCircle;pause:ActionCircle;size:number;safe:ImpactBox;reserved:ImpactBox|null;allowed(p:SweepPoint):boolean;hit(p:SweepPoint):string|null};
export interface PadAction extends SweepPoint {role:string;id:number;dx:number;dy:number;at:number;direction:string;strength:number;moved:boolean;cancelled:boolean}
export interface PadInput extends SweepPoint {actions:PadAction[]}
export function bindDualControls(element:HTMLElement,options:{layout:()=>ReturnType<typeof controlLayout>;point?:(x:number,y:number)=>SweepPoint;fixed?:boolean;enabled?:()=>boolean;epoch?:()=>unknown;choose?:(p:SweepPoint,l:ReturnType<typeof controlLayout>)=>string|null;validRelease?:(q:PadAction,p:SweepPoint)=>boolean;onPress?:(q:PadAction)=>void;onAction?:(q:PadAction)=>void;onChange?:(v:PadInput)=>void}):{read():PadInput;cancel():void;dispose():void};
export type TerrainTile={key:string;min:number[];max:number[];count:number;positions:Float32Array;attributes:Record<string,Float32Array>};
export function partitionTerrain(p:ArrayLike<number>,options?:{span?:number;attributes?:Record<string,{size:number;values:ArrayLike<number>}>}):TerrainTile[];
export function visibleTerrain(tiles:TerrainTile[],view:{x:number;z:number;y?:number;width:number;height:number;pitch?:number;yaw?:number;margin?:number}):TerrainTile[];
export function createGuidedPath<T>(steps:Array<{id:string;done:(s:T)=>boolean;focus?:(s:T)=>unknown;after?:number}>):{update(state:T,seconds:number,options?:{progress?:boolean}):null|{id:string;index:number;idle:number;focus:unknown;cue:boolean};reset():void};
export interface VisualEvent extends SweepPoint {id:string|number;kind?:'hit'|'flight';at:number;duration?:number;amount?:number}
export function createFeedbackTrack(options?:{capacity?:number}):{push(e:VisualEvent):boolean;sample(now:number,target?:SweepPoint):Array<VisualEvent&{alpha:number;scale:number;u:number}>;clear():void};
