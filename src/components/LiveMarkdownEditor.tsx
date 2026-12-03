import { useLayoutEffect, useRef, type RefObject } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Compartment, EditorState, StateEffect, StateField, Transaction, type ChangeSet, type Extension, type Range } from "@codemirror/state";
import { BlockWrapper, Decoration, EditorView, keymap, placeholder, WidgetType } from "@codemirror/view";
import { history, historyField, historyKeymap, standardKeymap } from "@codemirror/commands";
import type { MarkedToken, Token } from "marked";
import { MARKDOWN_PAGE_CHARS, tokenizeMarkdown } from "../lib/markdown";
import { inlineMarkdownDecorations } from "../lib/inlineMarkdownDecorations";
import { MarkdownBlock } from "./MarkdownPreview";
import "./liveMarkdownEditor.css";

interface Block {
  from: number;
  to: number;
  token: Token;
}

// The lexer normalizes line endings. CodeMirror's document offsets likewise count
// each line break once. Use original source widths (including markers and tabs).
function blocksOf(source: string): Block[] {
  const blocks: Block[] = [];
  let offset = 0;
  try {
    for (const token of tokenizeMarkdown(source)) {
      if (!source.startsWith(token.raw, offset)) return [];
      const from = offset;
      offset += token.raw.length;
      const to = from + token.raw.replace(/\n+$/, "").length;
      if (to > from && token.type !== "space" && token.type !== "def") blocks.push({ from, to, token });
    }
  } catch {
    // If the lexer cannot represent the input, keep the full source editable.
  }
  return blocks;
}

const focusChanged = StateEffect.define<boolean>();
const focused = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(focusChanged)) return effect.value;
    return value;
  },
});
function sameRendering(first: Token, second: Token) {
  // A reference definition elsewhere can change an otherwise untouched block.
  return first === second || (first.raw === second.raw && JSON.stringify(first) === JSON.stringify(second));
}
const blocks = StateField.define<Block[]>({
  create: state => blocksOf(state.doc.toString()),
  update(value, tr) {
    if (!tr.docChanged) return value;
    const previous = new Map(value.map(block => [tr.changes.mapPos(block.from, 1), block.token]));
    const next = blocksOf(tr.newDoc.toString());
    // Keep the measured layout of unchanged blocks across edits elsewhere.
    for (const block of next) {
      const original = previous.get(block.from);
      if (original && sameRendering(original, block.token)) block.token = original;
    }
    return next;
  },
});

const widgetRoots = new WeakMap<HTMLElement, Root>();
const measuredHeight = new WeakMap<Token, number>();
const widgetTokens = new WeakMap<Element, Token>();
let blockObserver: ResizeObserver | undefined;

function observeBlock(dom: HTMLElement, token: Token) {
  if (typeof ResizeObserver === "undefined") return;
  blockObserver ??= new ResizeObserver(entries => {
    for (const entry of entries) {
      const token = widgetTokens.get(entry.target);
      const height = entry.borderBoxSize[0]?.blockSize;
      if (token && height) measuredHeight.set(token, height);
    }
  });
  widgetTokens.set(dom, token);
  blockObserver.observe(dom);
}

function headingPrefix(raw: string) {
  return /^ {0,3}#{1,6}[ \t]+/.exec(raw)?.[0];
}

function hitOffset(dom: HTMLElement, raw: string, event: MouseEvent) {
  const doc = dom.ownerDocument;
  const caret = doc.caretRangeFromPoint?.(event.clientX, event.clientY);
  const formula = (event.target as Element).closest(".markdown-formula");
  const hit = formula ?? caret?.startContainer;
  if (!hit || !dom.contains(hit)) return 0;
  // Consume rendered leaves in reading order. Two identical formulas (or bold
  // words) must map to the one that was clicked. KaTeX's visual and accessible
  // subtrees both represent the same TeX, so visit only their common wrapper.
  const filter = doc.defaultView!.NodeFilter;
  const walker = doc.createTreeWalker(dom, filter.SHOW_ELEMENT | filter.SHOW_TEXT, node => {
    if (node.nodeType === 1 && (node as Element).matches(".markdown-formula")) return filter.FILTER_ACCEPT;
    if (node.parentElement?.closest(".markdown-formula")) return filter.FILTER_REJECT;
    return node.nodeType === 3 ? filter.FILTER_ACCEPT : filter.FILTER_SKIP;
  });
  let offset = 0;
  for (let leaf = walker.nextNode(); leaf; leaf = walker.nextNode()) {
    const text = leaf.nodeType === 1 ? (leaf as Element).querySelector("annotation")?.textContent : leaf.textContent;
    if (!text) continue;
    const index = raw.indexOf(text, offset);
    if (index < 0) continue;
    if (leaf === hit) return index + (formula ? 0 : caret!.startOffset);
    offset = index + text.length;
  }
  return 0;
}

class BlockWidget extends WidgetType {
  constructor(readonly token: Token) { super(); }

  eq(other: BlockWidget) { return sameRendering(this.token, other.token); }

  get estimatedHeight() { return measuredHeight.get(this.token) ?? -1; }

  toDOM(view: EditorView) {
    const dom = view.dom.ownerDocument.createElement("div");
    dom.className = "live-markdown-block markdown-document";
    const token = this.token as MarkedToken;
    dom.dataset.kind = token.type;
    if (token.type === "code" && /^ {0,3}(?:`{3,}|~{3,})/.test(token.raw)) dom.classList.add("live-fenced-code");
    // Both representations share a footprint, including code fences, hidden
    // destinations and multi-line math. The ghost occupies no accessible or
    // selectable content and is only mounted for visible CodeMirror widgets.
    if (token.type !== "heading" && (token.type !== "paragraph" ||
        token.tokens.some(child => child.type !== "text"))) {
      dom.dataset.source = token.raw.replace(/\n+$/, "");
    }
    if (token.type === "heading") {
      const prefix = headingPrefix(token.raw);
      if (prefix) dom.style.setProperty("--live-heading-prefix", JSON.stringify(prefix));
    }
    observeBlock(dom, this.token);
    const root = createRoot(dom);
    widgetRoots.set(dom, root);
    // React commits the detached root after CodeMirror inserts its widget.
    // Keep a returning block at its last size through that first measurement.
    const previousHeight = measuredHeight.get(this.token);
    if (previousHeight) dom.style.minHeight = `${previousHeight}px`;
    root.render(<div className="live-markdown-rendered" ref={element => {
      if (element) dom.style.removeProperty("min-height");
    }}><MarkdownBlock token={this.token} /></div>);
    dom.addEventListener("mousedown", event => {
      if (event.button !== 0 || view.state.readOnly) return;
      event.preventDefault();
      measuredHeight.set(this.token, dom.getBoundingClientRect().height);
      // Prefer the clicked text over a geometric estimate (e.g. the same word in
      // a rendered heading starts after its # marker in the source).
      const head = view.posAtDOM(dom) + hitOffset(dom, this.token.raw, event);
      view.dispatch({ selection: { anchor: event.shiftKey ? view.state.selection.main.anchor : head, head },
        effects: focusChanged.of(true) });
      view.focus();
    });
    return dom;
  }

  destroy(dom: HTMLElement) {
    blockObserver?.unobserve(dom);
    const root = widgetRoots.get(dom);
    // CodeMirror may be destroyed inside its parent's React commit.
    if (root) queueMicrotask(() => root.unmount());
    widgetRoots.delete(dom);
  }
}

function project(state: EditorState) {
  const ranges: Range<Decoration>[] = [];
  const wrappers: Range<BlockWrapper>[] = [];
  const activeHeights = new Map<number, number>();
  const editable = state.field(focused) && !state.readOnly;
  for (const block of state.field(blocks)) {
    const active = editable && state.selection.ranges.some(range => range.from <= block.to && range.to >= block.from);
    if (!active) {
      ranges.push(Decoration.replace({ block: true, widget: new BlockWidget(block.token) }).range(block.from, block.to));
    } else {
      const token = block.token as MarkedToken;
      const first = state.doc.lineAt(block.from);
      const last = state.doc.lineAt(block.to);
      const height = measuredHeight.get(token);
      if (height) activeHeights.set(first.from, height);
      const classes = ["live-markdown-source", `live-source-${token.type}`];
      if (token.type === "heading") classes.push(`live-h${token.depth}`);
      wrappers.push(BlockWrapper.create({ tagName: "div", attributes: { class: classes.join(" ") } }).range(first.from, block.to));
      ranges.push(Decoration.line({ class: "live-block-start" }).range(first.from));
      ranges.push(Decoration.line({ class: "live-block-end" }).range(last.from));
      // These rows can use heading/code fonts or stretch to a formula's height.
      // Mark their runs so CodeMirror measures its normal prose probe when
      // estimating offscreen lines, never a short styled line picked at random.
      ranges.push(Decoration.mark({ class: "live-source-text" }).range(block.from, block.to));
      if (token.type === "heading") {
        const prefix = headingPrefix(first.text);
        if (prefix) ranges.push(Decoration.mark({ class: "live-heading-marker" }).range(first.from, first.from + prefix.length));
      }
      if (token.type === "list" || token.type === "blockquote") {
        for (let line = first; ; line = state.doc.line(line.number + 1)) {
          const marker = token.type === "list" ? /^ {0,3}(?:[-+*]|\d+[.)])[ \t]+/.exec(line.text) : /^ {0,3}> ?/.exec(line.text);
          if (marker) ranges.push(Decoration.mark({ class: "live-block-marker" }).range(line.from, line.from + marker[0].length));
          if (line.number === last.number) break;
        }
      }
      if ((token.type === "paragraph" || token.type === "heading") && block.to - block.from <= MARKDOWN_PAGE_CHARS) {
        ranges.push(...inlineMarkdownDecorations(token, state.sliceDoc(block.from, block.to), block.from, state.selection));
      }
    }
  }
  return { decorations: Decoration.set(ranges, true), wrappers: BlockWrapper.set(wrappers), activeHeights };
}

const projection = StateField.define({
  create: project,
  update: (value, tr) => tr.docChanged || tr.selection || tr.reconfigured || tr.effects.some(e => e.is(focusChanged))
    ? project(tr.state) : value,
  provide: field => [EditorView.decorations.from(field, value => value.decorations),
    EditorView.blockWrappers.from(field, value => value.wrappers)],
});

// Translate logical CM offsets back to the original Markdown. Unedited CRLFs
// and LF-only sections of a mixed-ending document stay byte-for-byte intact.
function changedSource(source: string, changes: ChangeSet): string {
  const breaks = /\r\n/g;
  let next = breaks.exec(source), extra = 0, previous = 0;
  const result: string[] = [];
  const eol = /\r\n?|\n/.exec(source)?.[0] ?? "\n";
  function originalOffset(position: number) {
    while (next && next.index < position + extra) { extra++; next = breaks.exec(source); }
    return position + extra;
  }
  changes.iterChanges((from, to, _newFrom, _newTo, inserted) => {
    result.push(source.slice(previous, originalOffset(from)), inserted.sliceString(0, inserted.length, eol));
    previous = originalOffset(to);
  });
  result.push(source.slice(previous));
  return result.join("");
}

interface ReadingPosition {
  scroll: StateEffect<unknown>;
  bottomGap?: number;
}

function readingPosition(view: EditorView): ReadingPosition {
  const scroller = view.scrollDOM;
  const max = scroller.scrollHeight - scroller.clientHeight;
  const gap = Math.max(0, max - scroller.scrollTop);
  if (max > 0 && gap <= view.defaultLineHeight) {
    return { scroll: EditorView.scrollIntoView(view.state.doc.length, { y: "end" }), bottomGap: gap };
  }
  const head = view.state.selection.main.head;
  const caret = view.coordsAtPos(head);
  const frame = scroller.getBoundingClientRect();
  if (caret && caret.bottom > frame.top && caret.top < frame.bottom) {
    return { scroll: EditorView.scrollIntoView(head, { y: "start", yMargin: Math.max(0, caret.top - frame.top) }) };
  }
  return { scroll: view.scrollSnapshot() };
}

export interface LiveMarkdownSession extends ReadingPosition {
  state: EditorState;
  value: string;
}

interface Props {
  value: string;
  label: string;
  fontSize: number;
  readOnly?: boolean;
  onChange?: (value: string) => void;
  onSubmit?: () => void;
  sessionRef?: RefObject<LiveMarkdownSession | null>;
}

const access = new Compartment();
const undoHistory = new Compartment();
function accessPolicy(readOnly: boolean, label: string) {
  return [EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly),
    EditorView.contentAttributes.of({ "aria-label": label, "aria-readonly": String(readOnly), "aria-multiline": "true", tabindex: "0", spellcheck: "false" })];
}

export function LiveMarkdownEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const current = useRef(props);
  current.current = props;
  const source = useRef(props.value);
  const configuration = useRef<Extension>([]);
  const releasePosition = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    const { value, label, readOnly, sessionRef } = current.current;
    let beforeBlur: ReadingPosition | undefined;
    const extensions = [
      access.of(accessPolicy(!!readOnly, label)), undoHistory.of(history()), focused, blocks, projection, EditorView.lineWrapping,
      EditorView.focusChangeEffect.of((_state, focus) => focusChanged.of(focus)),
      EditorView.domEventObservers({
        blur(_event, view) { beforeBlur = readingPosition(view); },
        focus() { beforeBlur = undefined; },
      }),
      placeholder(label === "原文" ? "输入或粘贴需要翻译的文本" : "译文会显示在这里"),
      EditorView.domEventHandlers({ keydown(event, view) {
        if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.isComposing || view.composing ||
          view.state.readOnly || !current.current.onSubmit) return false;
        event.preventDefault();
        current.current.onSubmit();
        return true;
      } }),
      keymap.of([...historyKeymap, ...standardKeymap]),
      EditorView.updateListener.of(update => {
        if (update.state.field(projection) !== update.startState.field(projection) || update.viewportChanged) {
          // A BlockWrapper's attributes participate in its DOM identity.
          // Changing them on the first IME input would detach the composing
          // text node. Update this presentation-only size on the existing DOM.
          const heights = update.state.field(projection).activeHeights;
          for (const node of update.view.contentDOM.querySelectorAll<HTMLElement>(".live-markdown-source")) {
            const height = heights.get(update.view.posAtDOM(node));
            node.style.setProperty("--live-block-height", height ? `${height}px` : "");
          }
        }
        if (!update.docChanged || update.transactions.some(tr => tr.annotation(Transaction.remote))) return;
        source.current = changedSource(source.current, update.changes);
        current.current.onChange?.(source.current);
      }),
    ];
    const saved = sessionRef?.current;
    const restore = saved && saved.value === value;
    configuration.current = extensions;
    const state = restore ? saved.state.update({ effects: [StateEffect.reconfigure.of(extensions), focusChanged.of(false)] }).state
      : EditorState.create({ doc: value, extensions });
    source.current = value;
    const view = new EditorView({ parent: host.current!, state, scrollTo: restore ? saved.scroll : undefined });
    editor.current = view;
    // Projected blocks receive their React content after CodeMirror measures the
    // virtual document. Keep an end-of-document reader on the same last line as
    // those heights settle. Any deliberate interaction immediately releases it.
    let endObserver: ResizeObserver | undefined;
    const gap = restore ? saved.bottomGap : undefined;
    function alignEnd() {
      if (gap === undefined || !endObserver) return;
      const scroller = view.scrollDOM;
      scroller.scrollTop = scroller.scrollHeight - scroller.clientHeight - gap;
    }
    function release() {
      beforeBlur = undefined;
      endObserver?.disconnect();
      endObserver = undefined;
    }
    releasePosition.current = release;
    if (gap !== undefined && typeof ResizeObserver !== "undefined") {
      endObserver = new ResizeObserver(alignEnd);
      endObserver.observe(view.contentDOM);
      view.requestMeasure({ read: () => null, write: alignEnd });
    }
    const interactions = ["wheel", "touchstart", "pointerdown", "keydown", "beforeinput"];
    for (const event of interactions) view.dom.addEventListener(event, release, { capture: true, passive: true });
    return () => {
      if (sessionRef) sessionRef.current = { state: view.state, value: source.current, ...(beforeBlur ?? readingPosition(view)) };
      release();
      releasePosition.current = null;
      for (const event of interactions) view.dom.removeEventListener(event, release, true);
      editor.current = null;
      view.destroy();
    };
  }, []);

  useLayoutEffect(() => {
    const view = editor.current;
    if (!view) return;
    const policy = accessPolicy(!!props.readOnly, props.label);
    if (source.current !== props.value) {
      releasePosition.current?.();
      if (view.state.readOnly && props.readOnly && props.value.startsWith(source.current)) {
        const appended = props.value.slice(source.current.length);
        source.current = props.value;
        // Keep the user's scroll anchor during streaming. An external result
        // never joins the editable document's undo history.
        view.dispatch({ changes: { from: view.state.doc.length, insert: appended },
          effects: view.state.field(historyField, false) ? undoHistory.reconfigure([]) : [],
          annotations: [Transaction.remote.of(true), Transaction.addToHistory.of(false)] });
        return;
      }
      // A new translation, swap or restored history is a separate document.
      // Never let Undo replay the previous document into this one.
      source.current = props.value;
      const next = EditorState.create({ doc: props.value, extensions: configuration.current });
      view.setState(next.update({ effects: [access.reconfigure(policy), focusChanged.of(view.hasFocus)] }).state);
    } else if (view.state.readOnly !== !!props.readOnly || view.contentDOM.getAttribute("aria-label") !== props.label) {
      const effects = [access.reconfigure(policy)];
      if (!props.readOnly && !view.state.field(historyField, false)) effects.push(undoHistory.reconfigure(history()));
      view.dispatch({ effects });
    }
  }, [props.value, props.label, props.readOnly]);

  return <div className="live-markdown-editor tex2jax_ignore" ref={host} style={{ fontSize: props.fontSize }} />;
}
