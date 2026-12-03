import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

const outfile = resolve("artifacts/validation/markdown-preview-test.mjs");
await build({ entryPoints: ["src/components/MarkdownPreview.tsx"], outfile, bundle: true, platform: "node", format: "esm", packages: "external", jsx: "automatic" });
const { MarkdownPreview } = await import(pathToFileURL(outfile).href);

async function withPreview(run) {
  const dom = new JSDOM('<main id="root"></main>');
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.querySelector("main"));
  const preview = (value) => act(async () => root.render(React.createElement(MarkdownPreview, { value })));
  try { await run(preview, dom.window.document); }
  finally { await act(async () => root.unmount()); dom.window.close(); }
}

test("Markdown renders four TeX delimiters with real KaTeX, preserves literal code and protects formulas inside emphasis", () => withPreview(async (preview, doc) => {
  const source = [
    "# Study", "", String.raw`- **strong** *calc $a*b$ here* and \(x_i\) plus $y$$z$.`,
    "", "~~~tex", String.raw`\[code\] and $literal$`, "~~~", "",
    "Price $20, see `$code$`." + String.raw` Also escaped \$1, costs $5 and $10.`,
    "", "$$", String.raw`\begin{aligned} f_i&= \boldsymbol{x}\\ &=\|y\| \end{aligned}`, "$$", "",
    String.raw`\[ z \in Z \]`, "", "| A | B |", "| --- | --- |", "| 3 | $n^2$ |",
  ].join("\n");
  await preview(source);
  assert.equal(doc.querySelector("h1").textContent, "Study");
  assert.equal(doc.querySelector("li strong").textContent, "strong");
  assert.equal(doc.querySelector("li em annotation").textContent, "a*b");
  assert.deepEqual([...doc.querySelectorAll(".katex annotation")].map(node => node.textContent.trim()), [
    "a*b", "x_i", "y", "z", String.raw`\begin{aligned} f_i&= \boldsymbol{x}\\ &=\|y\| \end{aligned}`, String.raw`z \in Z`, "n^2",
  ]);
  assert.equal(doc.querySelectorAll(".katex-display").length, 2);
  assert.equal(doc.querySelector("td:last-child annotation").textContent, "n^2");
  assert.equal(doc.querySelector("pre code").textContent, String.raw`\[code\] and $literal$`);
  assert.equal(doc.querySelector("p code").textContent, "$code$");
  assert.match(doc.body.textContent, /Price \$20, see \$code\$\./);
  assert.match(doc.body.textContent, /escaped \$1, costs \$5 and \$10/);
}));

test("unfinished formulas remain readable, then update on editing, clearing or fixing invalid TeX", () => withPreview(async (preview, doc) => {
  await preview(String.raw`Before \(x`);
  assert.equal(doc.querySelector(".markdown-document").textContent, String.raw`Before \(x`);
  assert.equal(doc.querySelector(".katex"), null);
  await preview(String.raw`Before \(x+1\)`);
  assert.equal(doc.querySelector("annotation").textContent, "x+1");
  await preview(String.raw`$$\frac{1}{$$`);
  assert.equal(doc.querySelector(".markdown-formula-source").textContent, String.raw`$$\frac{1}{$$`);
  await preview(String.raw`$$\frac{1}{2}$$`);
  assert.equal(doc.querySelector(".katex-display annotation").textContent, String.raw`\frac{1}{2}`);
  await preview("");
  assert.equal(doc.querySelector(".katex"), null);
  assert.match(doc.querySelector(".markdown-document").textContent, /暂无内容/);
}));

test("raw HTML and external assets stay inert and TeX definitions are private to each formula", () => withPreview(async (preview, doc) => {
  const src = [
    '<u title="raw">literal</u>', "", "![Diagram](https://example.org/diagram.png) and [notes](notes.md)",
    "", String.raw`$\includegraphics{https://example.org/figure.png}$ $\gdef\latname{q}\latname$ $\latname$`,
  ].join("\n");
  await preview(src);
  assert.equal(doc.querySelector("img, u, [href], iframe"), null);
  assert.match(doc.querySelector(".markdown-document").textContent, /<u title="raw">literal<\/u>/);
  assert.equal(doc.querySelector(".markdown-image").textContent, "Diagram");
  assert.equal(doc.querySelector(".markdown-link").title, "notes.md");
  assert.equal(doc.querySelector(".markdown-formula-source:last-child").textContent, String.raw`$\latname$`);
}));

test("long previews bound initial work and can reveal the end without modifying the Markdown", () => withPreview(async (preview, doc) => {
  const source = "$x$ ".repeat(90) + "body ".repeat(3400) + "\n\n## Final heading";
  await preview(source);
  assert.equal(doc.querySelectorAll(".katex").length, 80);
  assert.equal(doc.querySelector("h2"), null);
  await act(async () => doc.querySelector(".markdown-more button").click());
  assert.equal(doc.querySelectorAll(".katex").length, 90);
  assert.equal(doc.querySelector("h2").textContent, "Final heading");
  assert.equal(doc.querySelector(".markdown-more"), null);
}));
