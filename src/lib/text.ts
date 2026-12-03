import { tokenizeMarkdown } from "./markdown";

const cjk = /[\u3400-\u9fff]/;
// CommonMark only lets an ordered list starting at 1 interrupt a paragraph.
// Pasted excerpts often keep their original numbering after an introductory line.
const numberedItem = /^ {0,3}\d{1,9}[.)](?:[ \t]|$)/;

function paragraphBreaks(source: string): Set<number> {
  const breaks = new Set<number>();
  let blockStart = 0;
  for (const block of tokenizeMarkdown(source)) {
    if (!source.startsWith(block.raw, blockStart)) return new Set();
    if (block.type === "paragraph" && block.tokens && block.text.includes("\n")) {
      let offset = blockStart;
      for (const token of block.tokens) {
        // Only ordinary inline text has soft breaks. Code spans, TeX, links
        // and explicit Markdown hard breaks retain their literal source.
        if (!source.startsWith(token.raw, offset)) return new Set();
        if (token.type === "text" && !token.escaped) {
          for (let i = token.raw.indexOf("\n"); i >= 0; i = token.raw.indexOf("\n", i + 1)) {
            breaks.add(offset + i);
          }
        }
        offset += token.raw.length;
      }
    }
    blockStart += block.raw.length;
  }
  // The preview's inline math stops at a newline. Keep the source of a
  // pasted multiline \(...\) expression intact for the translation backend.
  if (breaks.size && source.includes("\\(")) {
    let open = -1;
    for (const marker of source.matchAll(/\\[\\()]/g)) {
      if (marker[0] === "\\(") open = marker.index;
      if (marker[0] !== "\\)" || open < 0) continue;
      for (const newline of source.slice(open, marker.index).matchAll(/\n/g)) {
        breaks.delete(open + newline.index);
      }
      open = -1;
    }
  }
  return breaks;
}

export function normalizeForTranslation(value: string, removeLineBreaks: boolean): string {
  if (!removeLineBreaks || !/[\r\n]/.test(value)) return value;
  // Marked counts one character per newline. Edit the original lines so even
  // mixed line endings and the indentation of structural blocks survive.
  let breaks: Set<number>;
  try {
    breaks = paragraphBreaks(value.replace(/\r\n?/g, "\n"));
  } catch {
    return value;
  }
  if (!breaks.size) return value;
  const parts = value.split(/(\r\n?|\n)/);
  let offset = 0;
  let trimStart = false;
  for (let i = 0; i < parts.length; i += 2) {
    const raw = parts[i];
    let line = trimStart ? raw.trimStart() : raw;
    offset += raw.length;
    const next = parts[i + 2];
    const join = next !== undefined && breaks.has(offset) && !numberedItem.test(raw) && !numberedItem.test(next);
    if (join) {
      line = line.trimEnd();
      parts[i + 1] = cjk.test(line.at(-1) ?? "") || cjk.test(next.trimStart()[0] ?? "") ? "" : " ";
    }
    parts[i] = line;
    trimStart = join;
    offset++;
  }
  return parts.join("");
}
