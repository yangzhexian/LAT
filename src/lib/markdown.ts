import { Hooks, Lexer, Marked, type Token, type TokenizerExtension, type Tokens } from "marked";

export const MARKDOWN_PAGE_CHARS = 16_000;
export const MARKDOWN_PAGE_FORMULAS = 80;

export interface MathToken extends Tokens.Generic {
  type: "latMath";
  text: string;
  display: boolean;
}

function mathAt(source: string): MathToken | undefined {
  const opener = source.startsWith("$$") ? "$$" : source.startsWith("\\[") ? "\\["
    : source.startsWith("\\(") ? "\\(" : source[0] === "$" ? "$" : "";
  if (!opener || (opener === "$" && /\s/.test(source[1] ?? ""))) return;
  const closer = opener === "\\[" ? "\\]" : opener === "\\(" ? "\\)" : opener;
  const display = opener === "$$" || opener === "\\[";
  for (let i = opener.length; i < source.length; i++) {
    if (source.startsWith(closer, i)) {
      // A dollar preceded by a space or followed by a digit can start another price.
      if (opener === "$" && (/\s/.test(source[i - 1]) || /\d/.test(source[i + 1] ?? ""))) return;
      const text = source.slice(opener.length, i);
      if (!text.trim()) return;
      return { type: "latMath", text, display, raw: source.slice(0, i + closer.length) };
    }
    // A price or unfinished expression must not take its closing dollar from inline code.
    if (!display && (source[i] === "\n" || source[i] === "`")) return;
    if (source[i] === "\\") {
      if (opener.startsWith("\\") && source.startsWith(opener, i)) return;
      i++; // An escaped dollar or backslash cannot close this expression.
    }
  }
}

const inlineMath: TokenizerExtension = {
  name: "latMath", level: "inline",
  start(source) { return source.search(/\\[(\[]|\$/); },
  tokenizer(source) {
    const formula = mathAt(source);
    if (formula) return formula;
    // CommonMark treats \( and \[ as escapes. Keep an unfinished opener visible while typing.
    const opener = /^(?:\\[(\[]|\$\$?)/.exec(source)?.[0];
    if (opener) return { type: "text", raw: opener, text: opener };
  },
};

const displayMath: TokenizerExtension = {
  name: "latDisplay", level: "block",
  start(source) {
    const match = /\n(?= {0,3}(?:\$\$|\\\[))/.exec(source);
    if (match) return match.index + 1;
  },
  tokenizer(source) {
    const indent = /^( {0,3})(?=\$\$|\\\[)/.exec(source);
    if (!indent) return;
    const formula = mathAt(source.slice(indent[0].length));
    if (!formula) return;
    const rawLength = indent[0].length + formula.raw.length;
    const lineEnd = /^[ \t]*(?:\n|$)/.exec(source.slice(rawLength));
    if (lineEnd) return { ...formula, raw: source.slice(0, rawLength + lineEnd[0].length) };
  },
};

// Marked scans ahead for the end of emphasis and strikethrough. An asterisk in TeX
// must not close an outer emphasis span. Preserve the offsets in its existing mask.
function maskMath(source: string, masked: string): string {
  if (!/[*_~]/.test(source)) return masked;
  const markers = /\\.|[$]/gs;
  const pieces: string[] = [];
  let start = 0;
  for (let match = markers.exec(source); match; match = markers.exec(source)) {
    const i = match.index;
    if (source[i] === "$" && masked[i] !== "$") continue;
    const formula = mathAt(source.slice(i));
    if (!formula) continue;
    pieces.push(masked.slice(start, i), "a".repeat(formula.raw.length));
    start = i + formula.raw.length;
    markers.lastIndex = i + formula.raw.length;
  }
  return pieces.length ? pieces.join("") + masked.slice(start) : masked;
}

const markdown = new Marked({ gfm: true, extensions: [displayMath, inlineMath] });

class MathLexer extends Lexer {
  private inlineSource = "";
  constructor() {
    const hooks = new Hooks();
    super({ ...markdown.defaults, hooks });
    // The hook receives Marked's mask (including escaped punctuation). Refer to the
    // original paragraph to recognize backslash math, and only scan it once per inline run.
    hooks.emStrongMask = (masked) => maskMath(this.inlineSource, masked);
  }
  override inlineTokens(source: string, tokens?: Token[]): Token[] {
    this.inlineSource = source;
    return super.inlineTokens(source, tokens);
  }
}

export function tokenizeMarkdown(source: string) {
  return new MathLexer().lex(source);
}
