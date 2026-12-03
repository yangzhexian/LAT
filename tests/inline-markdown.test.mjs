import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { EditorSelection } from "@codemirror/state";
import { build } from "esbuild";

const outfile = resolve("artifacts/validation/inline-markdown-test.mjs");
await build({
  stdin: {
    contents: 'export { inlineMarkdownDecorations } from "./src/lib/inlineMarkdownDecorations"; export { tokenizeMarkdown } from "./src/lib/markdown";',
    resolveDir: resolve("."),
  },
  outfile, bundle: true, platform: "node", format: "esm", packages: "external",
});
const { inlineMarkdownDecorations, tokenizeMarkdown } = await import(pathToFileURL(outfile).href);

test("the active paragraph typesets other inline formulas and formatting at their original document positions", () => {
  const raw = '## Memo **bold** \\(x\\) and $y$ plus `$code$`';
  const token = tokenizeMarkdown(raw)[0];
  const from = 12;
  function ranges(start, end = start) {
    return inlineMarkdownDecorations(token, raw, from, EditorSelection.single(from + start, from + end))
      .map(r => ({ source: raw.slice(r.from - from, r.to - from), spec: r.value.spec }));
  }
  const idle = ranges(raw.indexOf("Memo"));
  assert.deepEqual(idle.filter(r => r.spec.widget).map(r => r.source), [String.raw`\(x\)`, "$y$"]);
  assert.ok(idle.some(r => r.source === "bold" && r.spec.tagName === "strong"));
  assert.ok(idle.some(r => r.source === "$code$" && r.spec.tagName === "code"));
  const editing = ranges(raw.indexOf("x"));
  assert.deepEqual(editing.filter(r => r.spec.widget).map(r => r.source), ["$y$"]);
  // A selection exposes all source markers and TeX, but keeps the natural
  // advance of bold and code text when moving the caret or selecting a range.
  assert.deepEqual(ranges(0, raw.length).map(r => [r.source, r.spec.tagName]), [
    ["bold", "strong"], ["$code$", "code"],
  ]);
  assert.deepEqual(ranges(raw.indexOf("$y$") + 3).filter(r => r.spec.widget).map(r => r.source), [String.raw`\(x\)`, "$y$"]);
});

test("a formula-dense paragraph uses its typesetting budget around the current edit", () => {
  const source = "$x$ ".repeat(120) + "end";
  const ranges = inlineMarkdownDecorations(tokenizeMarkdown(source)[0], source, 0, EditorSelection.single(source.length));
  const formulas = ranges.filter(range => range.value.spec.widget);
  assert.equal(formulas.length, 80);
  assert.ok(formulas.some(range => range.from === source.lastIndexOf("$x$")));
});
