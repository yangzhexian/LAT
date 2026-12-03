import { lazy, memo, Suspense, useId } from "react";
import { Tabs } from "../../components/Controls";
import { BoundedLatexPreview } from "./BoundedLatexPreview";
import { LanguageSelect } from "./LanguageSelect";
import "./textPane.css";

const MarkdownPreview = lazy(() => import("../../components/MarkdownPreview").then(({ MarkdownPreview }) => ({ default: MarkdownPreview })));

const paneModes = [
  { value: "text", label: "文本" },
  { value: "latex", label: "LaTeX 预览" },
  { value: "markdown", label: "Markdown" },
] as const;

export type PaneMode = typeof paneModes[number]["value"];

interface TextPaneProps {
  title: string;
  language: string;
  value: string;
  mode: PaneMode;
  visible?: boolean;
  fontSize: number;
  readOnly?: boolean;
  languageDisabled?: boolean;
  onLanguageChange: (value: string) => void;
  onChange?: (value: string) => void;
  onModeChange: (value: PaneMode) => void;
  onSubmit?: () => void;
}

export const TextPane = memo(function TextPane({
  title,
  language,
  value,
  mode,
  visible = true,
  fontSize,
  readOnly,
  languageDisabled,
  onLanguageChange,
  onChange,
  onModeChange,
  onSubmit,
}: TextPaneProps) {
  const id = useId();
  const markdown = mode === "markdown" && visible;
  return (
    <section className="text-pane">
      <header className="pane-header">
        <div>
          <span className="pane-title">{title}</span>
          <LanguageSelect value={language} onChange={onLanguageChange} disabled={languageDisabled} />
        </div>
        <Tabs id={id} label={title + "显示模式"} value={mode} options={paneModes}
          onChange={onModeChange} className="pane-actions" />
      </header>
      <div id={`${id}-${mode}-panel`} role="tabpanel" aria-labelledby={`${id}-${mode}-tab`}
        className={markdown ? "pane-body pane-split" : "pane-body"}>
        {mode === "latex" && visible ? <BoundedLatexPreview value={value} /> : (
          <div className="pane-editor">
            {markdown && <label htmlFor={id + "-editor"} className="pane-caption">Markdown 源码</label>}
            <textarea id={id + "-editor"} className="text-editor" aria-label={title} style={{ fontSize }}
              value={value} readOnly={readOnly} onChange={(event) => onChange?.(event.target.value)}
              onKeyDown={(event) => {
                if (!readOnly && onSubmit && !event.nativeEvent.isComposing && event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  onSubmit();
                }
              }}
              placeholder={onSubmit ? "输入或粘贴需要翻译的文本" : "译文会显示在这里"} spellCheck={false} />
          </div>
        )}
        {markdown && <div className="pane-preview">
          <span className="pane-caption">实时预览</span>
          <div className="pane-markdown-preview" role="region" aria-label={title + " Markdown 预览"} tabIndex={0}>
            <Suspense fallback={<span className="empty-hint">正在载入预览…</span>}>
              <MarkdownPreview value={value} />
            </Suspense>
          </div>
        </div>}
      </div>
      {paneModes.filter(option => option.value !== mode).map(option => (
        <div key={option.value} id={`${id}-${option.value}-panel`} role="tabpanel"
          aria-labelledby={`${id}-${option.value}-tab`} hidden />
      ))}
    </section>
  );
});
