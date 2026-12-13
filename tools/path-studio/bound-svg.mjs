// Static SVG viewers render the ordinary paths. Only the engine consumes metadata.
const escape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export function boundSvg({ snapshot, vectors }) {
  const { width, height, layers, anchor } = vectors;
  const order =
    vectors.order ??
    layers.flatMap((layer, i) => layer.paths.map((_, j) => [i, j]));
  const parts = order.map(([i, j]) => {
    const { commands, color, fillRule } = layers[i].paths[j];
    if (!CSS.supports("color", color)) throw Error("Expected solid color");
    return (
      '<path data-layer="' +
      i +
      '" data-part="' +
      j +
      '" fill="' +
      escape(color) +
      '" fill-rule="' +
      (fillRule === "evenodd" ? "evenodd" : "nonzero") +
      '" d="' +
      commands.map((c) => c.join(" ")).join(" ") +
      '"/>'
    );
  });
  const json = JSON.stringify({
    schema: 1,
    anchor,
    snapshot,
    slots: layers.map((l) => l.slot),
  });
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '" viewBox="0 0 ' +
    width +
    " " +
    height +
    '">\n<metadata id="rigby-2d">' +
    escape(json) +
    "</metadata>\n" +
    parts.join("\n") +
    "\n</svg>\n"
  );
}
