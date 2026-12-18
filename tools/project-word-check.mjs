export const requiredPackageWords = ["￥"];

export function findProjectWords(
  source,
  {
    file,
    officialIdentifiers = [],
    words = ["games", "game", "游戏"],
    protectedAudio = [],
    inlineDepth = 0,
  } = {},
) {
  words = [...new Set([...requiredPackageWords, ...words])];
  let text = source,
    map = Array.from({ length: source.length }, (_, i) => i);
  const escape =
    /\\u\{([a-f\d]{1,6})\}|\\u([a-f\d]{4})|\\x([a-f\d]{2})|&#x([a-f\d]+);?|&#(\d+);?|(?:%[a-f\d]{2})+|\\(00ffe5|0?ffe5(?![a-f\d]))/gi;
  for (let layer = 0; layer < 3; layer++) {
    let next = "",
      indices = [],
      last = 0;
    for (const m of text.matchAll(escape)) {
      next += text.slice(last, m.index);
      for (let j = last; j < m.index; j++) indices.push(map[j]);
      let decoded = m[0];
      if (m[0][0] === "%") {
        decoded = Buffer.from(m[0].replaceAll("%", ""), "hex").toString("utf8");
      } else {
        const n = parseInt(
          m[1] || m[2] || m[3] || m[4] || m[5] || m[6],
          m[5] ? 10 : 16,
        );
        if (n <= 0x10ffff) decoded = String.fromCodePoint(n);
      }
      next += decoded;
      for (let j = 0; j < decoded.length; j++) indices.push(map[m.index]);
      last = m.index + m[0].length;
    }
    next += text.slice(last);
    for (let j = last; j < text.length; j++) indices.push(map[j]);
    if (next === text) break;
    text = next;
    map = indices;
  }
  const hits = [];
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  for (const m of text.matchAll(new RegExp(escaped.join("|"), "giu"))) {
    const index = map[m.index],
      end = map[m.index + m[0].length - 1] + 1;
    const approved = officialIdentifiers.find((item) => {
      if (!item.files.includes(file)) return false;
      const offset = item.value.toLowerCase().indexOf(m[0].toLowerCase()),
        start = m.index - offset,
        quote = text[start - 1];
      return (
        offset >= 0 &&
        start >= 1 &&
        (quote === '"' || quote === "'") &&
        text.slice(start, start + item.value.length) === item.value &&
        text[start + item.value.length] === quote
      );
    });
    const before = source.slice(0, index);
    hits.push({
      word: m[0],
      index,
      line: before.split("\n").length,
      column: index - before.lastIndexOf("\n"),
      encoded: source.slice(index, end) !== m[0],
      snippet: source
        .slice(Math.max(0, index - 35), Math.min(source.length, end + 65))
        .replace(/[\r\n\t]/g, " "),
      officialIdentifier: approved?.value ?? null,
      source: approved?.source ?? null,
      ...(protectedAudio.some(
        (span) => span.start <= index && index + m[0].length <= span.end,
      )
        ? { protectedAudioData: true }
        : {}),
    });
  }
  // Check textual data URLs as well as files. Leave binary images and audio opaque.
  if (inlineDepth < 3) {
    const inline =
      /data:(?:image\/svg\+xml|text\/[\w.+-]+|application\/(?:json|javascript|xml))(?:;charset=[\w-]+)?;base64,([a-z0-9+/=]+)/gi;
    for (const match of source.matchAll(inline)) {
      const value = Buffer.from(match[1], "base64").toString("utf8");
      const before = source.slice(0, match.index);
      for (const hit of findProjectWords(value, {
        file,
        words,
        inlineDepth: inlineDepth + 1,
      })) {
        hits.push({
          ...hit,
          index: match.index,
          line: before.split("\n").length,
          column: match.index - before.lastIndexOf("\n"),
          encoded: true,
          inline: true,
        });
      }
    }
  }
  return hits;
}
