import { readMediaFile } from "./media-file.mjs";
import { retryResource } from "./resource-recovery.mjs";
import { mountSceneAsset } from "./three-scene.mjs";

// Timeout and cancellation cover decode, including an image that never settles.
async function decode(blob, signal) {
  const image = new Image(),
    uri = URL.createObjectURL(blob);
  let timer, abort;
  try {
    image.src = uri;
    return await Promise.race([
      image.decode().then(() => image),
      new Promise((_, fail) => {
        abort = () => fail(signal.reason);
        if (signal?.aborted) return abort();
        signal?.addEventListener("abort", abort, { once: true });
        timer = setTimeout(() => fail(Error("Image decode timeout")), 12000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    URL.revokeObjectURL(uri);
  }
}
export async function openSceneAsset(
  T,
  url,
  { signal, read = readMediaFile, decodeImage = decode, ...options } = {},
) {
  const load = (file, convert) =>
    retryResource(
      async () => {
        const blob = await read(file, { signal, idleMs: 12000 });
        signal?.throwIfAborted();
        return convert(blob, signal);
      },
      { signal },
    );
  const data = await load(url, async (b) => JSON.parse(await b.text()));
  if (
    data.schema !== 2 ||
    !Array.isArray(data.images) ||
    data.images.length > 64
  )
    throw Error("Invalid scene descriptor");
  const images = new Map();
  try {
    for (const { file } of data.images) {
      if (!/^[a-f0-9]{64}\.(png|jpeg|webp)$/.test(file))
        throw Error("Invalid scene texture");
      if (!images.has(file))
        images.set(
          file,
          await load(
            url.slice(0, url.lastIndexOf("/") + 1) + file,
            decodeImage,
          ),
        );
    }
    signal?.throwIfAborted();
    const result = mountSceneAsset(T, data, { ...options, images });
    const dispose = result.dispose;
    result.dispose = () => {
      dispose();
      release();
    };
    return result;
  } catch (error) {
    release();
    throw error;
  }
  function release() {
    for (const img of images.values()) img.close?.();
    images.clear();
  }
}
