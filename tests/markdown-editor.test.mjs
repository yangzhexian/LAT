import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { EditorView } from "@codemirror/view";
import { redo, undo } from "@codemirror/commands";

const outfile = resolve("artifacts/validation/markdown-editor-test.mjs");
await build({ entryPoints: ["src/components/LiveMarkdownEditor.tsx"], outfile, bundle: true, platform: "node", format: "esm", packages: "external", jsx: "automatic" });
const { LiveMarkdownEditor } = await import(pathToFileURL(outfile).href);

test("in-place Markdown edits source ranges, preserves CRLF, and resumes undo and cursor only for the same document", async () => {
  const dom = new JSDOM('<main id="root"></main>', { pretendToBeVisual: true });
  const w = dom.window;
  Object.assign(globalThis, { window: w, document: w.document, Window: w.Window, MutationObserver: w.MutationObserver, IS_REACT_ACT_ENVIRONMENT: true });
  w.Range.prototype.getClientRects = () => [];
  w.Range.prototype.getBoundingClientRect = () => new w.DOMRect();
  const root = createRoot(document.querySelector("main"));
  const sessionRef = { current: null };
  const initial = "# Notes\r\n\r\nA $z^2$.\n\n~~~tex\n$x$\n~~~\n\n| A | B |\n|---|---|\n| 1 | 2 |";
  let value = initial;
  let submits = 0;
  const mount = (readOnly = false) => act(async () => root.render(React.createElement(LiveMarkdownEditor, {
    value, readOnly, sessionRef, label: "原文", fontSize: 16, onChange(next) { value = next; }, onSubmit() { submits++; },
  })));
  const getView = () => EditorView.findFromDOM(document.querySelector(".cm-content"));
  const click = element => act(async () => element.dispatchEvent(new w.MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 })));
  try {
    await mount();
    const view = getView();
    assert.equal(document.querySelector(".live-markdown-block h1").textContent, "Notes");
    assert.equal(document.querySelector(".katex annotation").textContent, "z^2");
    assert.equal(document.querySelector("pre code").textContent, "$x$");
    assert.equal(document.querySelector("td:last-child").textContent, "2");
    await click(document.querySelector(".live-markdown-block pre"));
    assert.equal(document.activeElement, view.contentDOM);
    assert.equal(view.state.doc.lineAt(view.state.selection.main.head).text, "~~~tex");
    assert.equal(document.querySelector(".live-markdown-block pre"), null);
    assert.ok(document.querySelector(".live-markdown-block h1"));
    const position = view.state.doc.line(6).from;
    await act(async () => view.dispatch({ changes: { from: position, insert: "sample " }, selection: { anchor: position + 7 } }));
    assert.equal(value, initial.replace("$x$", "sample $x$"));
    await act(async () => view.contentDOM.dispatchEvent(new w.KeyboardEvent("keydown", { bubbles: true, key: "Enter", ctrlKey: true, isComposing: true })));
    assert.equal(submits, 0);
    await act(async () => view.contentDOM.dispatchEvent(new w.KeyboardEvent("keydown", { bubbles: true, key: "Enter", ctrlKey: true })));
    assert.equal(submits, 1);
    await act(async () => root.render(null));
    await mount();
    const restored = getView();
    assert.equal(restored.state.selection.main.head, position + 7);
    await act(async () => assert.equal(undo(restored), true));
    assert.equal(value, initial);
    await act(async () => assert.equal(redo(restored), true));
    assert.equal(value, initial.replace("$x$", "sample $x$"));
    value = "# New result";
    await mount(true);
    assert.equal(restored.state.readOnly, true);
    assert.equal(restored.contentDOM.getAttribute("aria-readonly"), "true");
    assert.equal(document.querySelector(".live-markdown-block h1").textContent, "New result");
    const previous = restored.state.selection;
    await click(document.querySelector(".live-markdown-block h1"));
    assert.equal(restored.state.selection, previous);
    await mount();
    assert.equal(undo(restored), false);
    // Simulated gateway appends must keep the existing view and must not feed
    // controlled changes back into the workspace or create undoable content.
    await mount(true);
    value += "\n\n$x$ and $x$";
    await mount(true);
    assert.equal(getView(), restored);
    assert.equal(restored.state.doc.toString(), value);
    assert.equal(document.querySelectorAll(".katex").length, 2);
    await mount();
    assert.equal(undo(restored), false);
    const repeated = document.querySelectorAll(".katex");
    await click(repeated[1]);
    assert.equal(restored.state.selection.main.head, value.lastIndexOf("x"));
    assert.equal(document.querySelectorAll(".live-inline-formula").length, 1);

    await act(async () => restored.contentDOM.blur());
    value = "## Typography\n\nKeep **bold** stable.";
    await mount();
    const heading = document.querySelector(".live-markdown-block h2");
    heading.closest(".live-markdown-block").getBoundingClientRect = () => new w.DOMRect(0, 0, 240, 45);
    await click(heading);
    const sourceHeading = document.querySelector(".live-source-heading.live-h2");
    assert.equal(sourceHeading.style.getPropertyValue("--live-block-height"), "45px");
    assert.equal(sourceHeading.querySelector(".live-heading-marker").textContent, "## ");
    const end = restored.state.doc.line(1).to;
    await act(async () => restored.dispatch({ changes: { from: end, insert: "编" }, selection: { anchor: end + 1 } }));
    // Chromium keeps the active composition on the original editable subtree.
    assert.equal(document.querySelector(".live-source-heading"), sourceHeading);
    const strong = restored.state.doc.toString().indexOf("bold");
    await act(async () => restored.dispatch({ selection: { anchor: strong + 1 } }));
    assert.equal(document.querySelector(".live-source-paragraph strong").textContent, "bold");
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});
