import { type EditorSelection, type Range } from "@codemirror/state";
import { Decoration, type EditorView, WidgetType } from "@codemirror/view";
import type { MarkedToken, Token } from "marked";
import { MARKDOWN_PAGE_FORMULAS, type MathToken } from "./markdown";
import { renderFormulaHtml } from "./renderFormula";

class InlineFormula extends WidgetType {
  constructor(private readonly formula: MathToken) { super(); }

  eq(other: InlineFormula) { return this.formula.raw === other.formula.raw; }

  toDOM(view: EditorView): HTMLElement {
    const node = view.dom.ownerDocument.createElement("span");
    node.className = "live-inline-formula";
    const html = renderFormulaHtml(this.formula.text, this.formula.display);
    if (html === null) node.textContent = this.formula.raw;
    else node.innerHTML = html;
    node.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      const start = view.posAtDOM(node);
      const openerLength = this.formula.raw.startsWith("$") && !this.formula.display ? 1 : 2;
      view.dispatch({ selection: { anchor: start + openerLength } });
      view.focus();
    });
    return node;
  }

  ignoreEvent() { return false; }
}

const hidden = Decoration.replace({});
const styles = {
  strong: Decoration.mark({ tagName: "strong" }),
  em: Decoration.mark({ tagName: "em" }),
  del: Decoration.mark({ tagName: "del" }),
  codespan: Decoration.mark({ tagName: "code", class: "live-inline-code" }),
  link: Decoration.mark({ class: "live-inline-link" }),
};

/** Keep inactive inline expressions typeset while editing elsewhere in the same paragraph. */
export function inlineMarkdownDecorations(
  token: Token, source: string, from: number, selection: EditorSelection,
): Range<Decoration>[] {
  const block = token as MarkedToken;
  if (block.type !== "paragraph" && block.type !== "heading") return [];
  const contentStart = source.indexOf(block.text);
  if (contentStart < 0) return [];
  const result: Range<Decoration>[] = [];
  const formulas: Range<Decoration>[] = [];

  function visit(children: Token[], start: number) {
    let pos = start;
    for (const child of children) {
      const raw = child.raw;
      if (!source.startsWith(raw, pos)) return;
      const left = from + pos;
      const right = left + raw.length;
      const active = selection.ranges.some(range => range.empty
        ? range.head >= left && range.head < right
        : range.from < right && range.to > left);
      const item = child as MarkedToken;
      if (child.type === "latMath") {
        if (!active && !raw.includes("\n")) {
          formulas.push(Decoration.replace({ widget: new InlineFormula(child as MathToken) }).range(left, right));
        }
      } else if (item.type === "strong" || item.type === "em" || item.type === "del" || item.type === "codespan" || item.type === "link") {
        // Preserve Marked's interpretation of escapes, nested delimiters and inline code.
        const offset = raw.indexOf(item.text);
        if (offset >= 0 && item.text.length && !raw.includes("\n")) {
          const body = left + offset;
          const end = body + item.text.length;
          if (!active) {
            if (left < body) result.push(hidden.range(left, body));
            result.push(styles[item.type].range(body, end));
            if (end < right) result.push(hidden.range(end, right));
          }
          if ("tokens" in item) visit(item.tokens, pos + offset);
        }
      }
      pos += raw.length;
    }
  }
  visit(block.tokens, contentStart);
  if (formulas.length > MARKDOWN_PAGE_FORMULAS) {
    const cursor = selection.main.head;
    formulas.sort((a, b) => Math.abs(a.from - cursor) - Math.abs(b.from - cursor));
    formulas.length = MARKDOWN_PAGE_FORMULAS;
  }
  return result.concat(formulas);
}
