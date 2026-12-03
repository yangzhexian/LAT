import { Fragment, memo, useDeferredValue, useMemo, useState, type ReactNode } from "react";
import katex from "katex";
import "./markdownPreview.css";
import type { MarkedToken, Token } from "marked";
import { MARKDOWN_PAGE_CHARS, MARKDOWN_PAGE_FORMULAS, tokenizeMarkdown, type MathToken } from "../lib/markdown";

const Formula = memo(function Formula({ tex, display, raw }: { tex: string; display: boolean; raw: string }) {
  try {
    // Only KaTeX's trusted renderer supplies markup. Macros are scoped to this conversion.
    const html = katex.renderToString(tex, {
      displayMode: display, trust: false, throwOnError: true, strict: "ignore",
      maxExpand: 500, maxSize: 20, macros: {},
    });
    return <span className="markdown-formula" dangerouslySetInnerHTML={{ __html: html }} />;
  } catch {
    return <code className="markdown-formula-source" title="公式暂时无法排版">{raw}</code>;
  }
});

function decodeText(text: string): string {
  if (!text.includes("&")) return text;
  // Marked keeps HTML character references in text. Decode only isolated references,
  // never turn a user's HTML tag into a DOM element.
  return text.replace(/&(?:#(?:x[\da-f]+|\d+)|[a-z][a-z\d]*);/gi, (entity) => {
    const decoder = document.createElement("textarea");
    decoder.innerHTML = entity;
    return decoder.value;
  });
}

function documentNodes(tokens: Token[], formulaLimit: number) {
  let formulas = 0;
  function children(items: Token[]): ReactNode {
    return items.map((item, i) => <Fragment key={i}>{render(item)}</Fragment>);
  }
  function render(item: Token): ReactNode {
    if (item.type === "latMath") {
      const { raw, display, text } = item as MathToken;
      if (++formulas > formulaLimit) return <code>{raw}</code>;
      return <Formula tex={text} display={display} raw={raw} />;
    }
    // Only the Markdown elements below can be created from user input; raw HTML,
    // link destinations and image URLs cannot introduce active nodes or requests.
    const token = item as MarkedToken;
    switch (token.type) {
      case "space": case "def": return null;
      case "hr": return <hr />;
      case "br": return <br />;
      case "heading": {
        const Heading = (["h1", "h2", "h3", "h4", "h5", "h6"] as const)[token.depth - 1];
        return <Heading>{children(token.tokens)}</Heading>;
      }
      case "paragraph": return <p>{children(token.tokens)}</p>;
      case "blockquote": return <blockquote>{children(token.tokens)}</blockquote>;
      case "list": return token.ordered
        ? <ol start={typeof token.start === "number" ? token.start : undefined}>{children(token.items)}</ol>
        : <ul>{children(token.items)}</ul>;
      case "list_item": return <li>{children(token.tokens)}</li>;
      case "checkbox": return <input type="checkbox" checked={token.checked} disabled />;
      case "strong": return <strong>{children(token.tokens)}</strong>;
      case "em": return <em>{children(token.tokens)}</em>;
      case "del": return <del>{children(token.tokens)}</del>;
      case "code": return <pre><code>{token.text}</code></pre>;
      case "codespan": return <code>{token.text}</code>;
      case "html": case "escape": return token.text;
      case "text": return token.tokens ? children(token.tokens) : decodeText(token.text);
      case "image": return <span className="markdown-image" title={token.href}>{token.text || "图片"}</span>;
      case "link": return <a className="markdown-link" title={token.href}>{children(token.tokens)}</a>;
      case "table": return <table>
        <thead><tr>{token.header.map((cell, i) => <th key={i} style={{ textAlign: cell.align ?? undefined }}>{children(cell.tokens)}</th>)}</tr></thead>
        <tbody>{token.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} style={{ textAlign: cell.align ?? undefined }}>{children(cell.tokens)}</td>)}</tr>)}</tbody>
      </table>;
    }
  }
  const nodes = children(tokens);
  return { nodes, limited: formulas > formulaLimit };
}

export const MarkdownPreview = memo(function MarkdownPreview({ value, label }: { value: string; label?: string }) {
  const deferred = useDeferredValue(value);
  const [pages, setPages] = useState(1);
  let end = Math.min(deferred.length, pages * MARKDOWN_PAGE_CHARS);
  if (end < deferred.length && /[\uD800-\uDBFF]/.test(deferred[end - 1])) end--;
  const source = deferred.slice(0, end);
  const preview = useMemo(() => {
    try {
      return documentNodes(tokenizeMarkdown(source), pages * MARKDOWN_PAGE_FORMULAS);
    } catch {
      // Deeply nested or incomplete markup must not interrupt the editor.
      return { nodes: <pre>{source}</pre>, limited: false };
    }
  }, [source, pages]);
  return <div className="markdown-preview tex2jax_ignore" aria-label={label}>
    <article className="markdown-body markdown-document">{source ? preview.nodes : <span className="empty-hint">暂无内容</span>}</article>
    {(end < deferred.length || preview.limited) && <div className="markdown-more">
      <span>已预览 {end.toLocaleString()} / {deferred.length.toLocaleString()} 个字符{preview.limited ? "，其余公式暂以源码显示" : ""}。</span>
      <button type="button" onClick={() => setPages((count) => count + 1)}>继续预览</button>
    </div>}
  </div>;
});
