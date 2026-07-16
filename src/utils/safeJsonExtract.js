export function safeJsonExtract(text) {
  if (typeof text !== "string") return null;
  const firstBrace = text.indexOf("{");
  const firstBracket = text.indexOf("[");
  let start = -1;
  if (firstBrace !== -1 && firstBracket !== -1) start = Math.min(firstBrace, firstBracket);
  else start = firstBrace !== -1 ? firstBrace : firstBracket;
  if (start < 0) return null;
  const slice = text.slice(start);
  try {
    return JSON.parse(slice);
  } catch {
    const lastBrace = slice.lastIndexOf("}");
    const lastBracket = slice.lastIndexOf("]");
    const end = Math.max(lastBrace, lastBracket);
    if (end <= 0) return null;
    const trimmed = slice.slice(0, end + 1);
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
}
