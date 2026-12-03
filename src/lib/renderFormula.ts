import katex from "katex";

/** Only the local typesetter can produce markup for a formula. Each call owns its macros. */
export function renderFormulaHtml(tex: string, display: boolean): string | null {
  try {
    return katex.renderToString(tex, {
      displayMode: display, trust: false, throwOnError: true, strict: "ignore",
      maxExpand: 500, maxSize: 20, macros: {},
    });
  } catch {
    return null;
  }
}
