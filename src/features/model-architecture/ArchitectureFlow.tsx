import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { architectureTypesetEvent } from "./ArchitectureFormula";
import "./flow.css";

export function ArchitectureArrow({ direction = "right", size = 14, className = "" }: { direction?: "right" | "left" | "external" | "chevron"; size?: number; className?: string }) {
  const paths = { right: "M4 12h15m-5-5 5 5-5 5", left: "M20 12H5m5-5-5 5 5 5", external: "M7 17 17 7M7 7h10v10", chevron: "m9 6 6 6-6 6" };
  return <svg className={`ma-arrow-icon ${className}`} width={size} height={size} style={{ width: size, height: size, minWidth: size, maxWidth: size, flexShrink: 0 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[direction]} /></svg>;
}

export function ResidualSum({ label = "残差相加", flowNode }: { label?: string; flowNode?: string }) {
  return <span className="ma-sum-symbol" role="img" aria-label={label}><svg width="36" height="36" style={{ width: 36, height: 36, flexShrink: 0 }} viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle data-flow-node={flowNode} cx="18" cy="18" r="13" /><path d="M12 18h12M18 12v12" /></svg></span>;
}

export type FlowAnchor = "left" | "right" | "top" | "bottom";
export interface FlowEdge {
  id: string;
  from: string;
  to: string;
  source?: FlowAnchor;
  target?: FlowAnchor;
  route?: "auto" | "vertical" | "above" | "below" | "left" | "right" | "outside-right" | "right-below";
  offset?: number;
  kind?: "main" | "residual" | "feedback";
  active?: boolean;
  label?: string;
  detail?: string;
}
export interface FlowRect { left: number; top: number; width: number; height: number }
interface Point { x: number; y: number }
interface FlowBounds { top: number; bottom: number; left: number; right: number }
const round = (value: number) => Number(value.toFixed(2));

export function connectionBounds(rectangles: Record<string, FlowRect>): FlowBounds {
  let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
  for (const rect of Object.values(rectangles)) {
    top = Math.min(top, rect.top);
    bottom = Math.max(bottom, rect.top + rect.height);
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.left + rect.width);
  }
  return { top, bottom, left, right };
}

function anchor(rect: FlowRect, side: FlowAnchor) {
  return { x: round(side === "left" ? rect.left : side === "right" ? rect.left + rect.width : rect.left + rect.width / 2), y: round(side === "top" ? rect.top : side === "bottom" ? rect.top + rect.height : rect.top + rect.height / 2) };
}

function coordinates(point: Point) {
  return `${round(point.x)},${round(point.y)}`;
}

function roundedRoute(points: Point[]) {
  const route: Point[] = [];
  for (const point of points) {
    const last = route.at(-1), previous = route.at(-2);
    if (last && point.x === last.x && point.y === last.y) continue;
    if (previous && last && ((point.x === last.x && point.x === previous.x)
      || (point.y === last.y && point.y === previous.y))) route.pop();
    route.push(point);
  }
  let path = `M${coordinates(route[0])}`;
  for (let i = 1; i < route.length - 1; i++) {
    const previous = route[i - 1], corner = route[i], next = route[i + 1];
    const dx = corner.x - previous.x, dy = corner.y - previous.y;
    const nx = next.x - corner.x, ny = next.y - corner.y;
    const radius = Math.min(12, Math.hypot(dx, dy) / 2, Math.hypot(nx, ny) / 2);
    const entry = { x: corner.x - Math.sign(dx) * radius, y: corner.y - Math.sign(dy) * radius };
    const exit = { x: corner.x + Math.sign(nx) * radius, y: corner.y + Math.sign(ny) * radius };
    path += ` L${coordinates(entry)} Q${coordinates(corner)} ${coordinates(exit)}`;
  }
  return `${path} L${coordinates(route[route.length - 1])}`;
}

export function connectionPath(edge: FlowEdge, rectangles: Record<string, FlowRect>, bounds = connectionBounds(rectangles)) {
  const from = rectangles[edge.from];
  const to = rectangles[edge.to];
  if (!from || !to) return "";
  const overlapX = from.left < to.left + to.width && to.left < from.left + from.width;
  const below = from.top + from.height <= to.top;
  const above = to.top + to.height <= from.top;
  const stacked = overlapX && (below || above);
  const backwards = to.left + to.width <= from.left;
  let source = edge.source ?? (stacked ? below ? "bottom" : "top" : backwards ? "left" : "right");
  let target = edge.target ?? (stacked ? below ? "top" : "bottom" : backwards ? "right" : "left");
  let route = edge.route;
  // In the single-column layout, bypass the intervening nodes along the rail.
  if (stacked && edge.kind === "residual" && (route === "above" || route === "vertical" || edge.id === "ffn-input-residual")) {
    source = target = "left";
    route = "left";
  } else if (stacked && edge.kind === "residual" && route === "right-below") {
    source = target = "right";
    route = "outside-right";
  }
  const start = anchor(from, source);
  const end = anchor(to, target);
  const offset = edge.offset ?? 12;
  const top = round(bounds.top - offset);
  const bottom = round(bounds.bottom + offset);
  const right = round(bounds.right + offset);
  const left = round(bounds.left - offset);
  const begin = `M${start.x},${start.y}`;
  if (route === "above" || route === "below") {
    const y = route === "above" ? top : bottom;
    return roundedRoute([start, { x: start.x, y }, { x: end.x, y }, end]);
  }
  if (route === "left" || route === "right" || route === "outside-right") {
    const x = route === "left" ? left : right;
    return roundedRoute([start, { x, y: start.y }, { x, y: end.y }, end]);
  }
  if (route === "right-below") {
    return roundedRoute([start, { x: right, y: start.y }, { x: right, y: bottom }, { x: end.x, y: bottom }, end]);
  }
  if (route === "vertical") return roundedRoute([start, { x: start.x, y: end.y }, end]);
  if (edge.id === "ffn-input-residual") {
    const middle = (start.y + end.y) / 2;
    return roundedRoute([start, { x: start.x, y: middle }, { x: end.x, y: middle }, end]);
  }

  // Aim through the centre of the narrower port (especially the sum circle).
  // If that centre lands on the other node's face, one straight line suffices.
  const vertical = source === "top" || source === "bottom";
  const axis = vertical ? "x" : "y";
  const extent = vertical ? "width" : "height";
  const smaller = from[extent] <= to[extent] ? start : end;
  const larger = smaller === start ? end : start;
  if (Math.abs(larger[axis] - smaller[axis]) <= Math.max(from[extent], to[extent]) / 2 - 8) {
    larger[axis] = smaller[axis];
  }
  if (start.x === end.x || start.y === end.y) return `M${coordinates(start)} L${coordinates(end)}`;
  const middle = round(vertical ? (start.y + end.y) / 2 : (start.x + end.x) / 2);
  return vertical
    ? `${begin} C${start.x},${middle} ${end.x},${middle} ${coordinates(end)}`
    : `${begin} C${middle},${start.y} ${middle},${end.y} ${coordinates(end)}`;
}

export function overviewFlowEdges(count: number, step = 0): FlowEdge[] {
  if (!count) return [];
  return [
    { id: "embedding-to-layers", from: "embedding", to: "stack", source: "bottom", target: "top", active: step === 0 },
    { id: "layers-to-output", from: "stack", to: "output", source: "bottom", target: "top", active: step === 2 },
    { id: "next-token-feedback", from: "output", to: "embedding", source: "right", target: "right", route: "outside-right", offset: 18, kind: "feedback", active: step === 3 },
  ];
}

export function layerFlowEdges(step = 0): FlowEdge[] {
  return [
    { id: "input-to-norm", from: "input", to: "norm-1", active: step === 0 },
    { id: "norm-to-attention", from: "norm-1", to: "attention", active: step === 1 },
    { id: "attention-to-sum", from: "attention", to: "sum-1", active: step === 2 },
    { id: "sum-to-ffn-norm", from: "sum-1", to: "norm-2", active: step === 2 },
    { id: "ffn-norm-to-ffn", from: "norm-2", to: "ffn", active: step === 3 },
    { id: "ffn-to-sum", from: "ffn", to: "sum-2", active: step === 4 },
    { id: "sum-to-output", from: "sum-2", to: "output", active: step === 4 },
    { id: "input-residual", from: "input", to: "sum-1", source: "top", target: "top", route: "above", offset: 25, kind: "residual", active: step === 2 },
    { id: "ffn-residual", from: "sum-1", to: "sum-2", source: "right", target: "bottom", route: "right-below", offset: 18, kind: "residual", active: step === 4 },
  ];
}

const portNames: Record<string, string> = {
  embedding: "嵌入", stack: "解码层", input: "隐藏表示", output: "输出", attention: "注意力",
  "norm-1": "注意力归一化", "norm-2": "前馈归一化", ffn: "前馈网络",
  "sum-1": "注意力残差汇合", "sum-2": "前馈残差汇合", "attention-input": "隐藏表示",
  query: "Query", key: "Key", value: "Value", cache: "KV 缓存", score: "注意力计算", projection: "输出投影",
  "ffn-input": "前馈输入", "ffn-norm": "归一化", gate_proj: "门控投影", up_proj: "上投影",
  activation: "激活", down: "输出投影", "ffn-sum": "残差汇合", "ffn-output": "层输出",
  tokens: "Token", lookup: "嵌入查表", vector: "隐藏向量", "final-norm": "最终隐藏表示",
  head: "词表投影", logits: "词表分数", sample: "采样", "next-token": "下一词元",
  "linear-input": "输入投影", "linear-state": "递归状态", "linear-output": "输出投影",
};

const edgeDetails: Record<string, string> = {
  "embedding-to-layers": "词元查得的隐藏向量进入第一层解码器。",
  "layers-to-output": "最后一层的隐藏表示进入输出投影，生成词表分数。",
  "next-token-feedback": "将生成的词元作为下一位置的输入，继续解码。",
  "input-to-norm": "当前层先对输入隐藏表示做归一化。",
  "norm-to-attention": "归一化后的表示作为注意力模块的输入。",
  "attention-to-sum": "将注意力模块的输出与该模块的原始输入相加。",
  "sum-to-ffn-norm": "汇合后的隐藏表示送往前馈网络的归一化步骤。",
  "ffn-norm-to-ffn": "归一化后的表示进入前馈网络。",
  "ffn-to-sum": "将前馈输出加回进入前馈模块前的隐藏表示。",
  "sum-to-output": "汇合结果传入下一层，最后一层的结果传给输出模块。",
  "input-residual": "保留层输入，绕过归一化和注意力计算，在加号处与注意力输出相加。",
  "ffn-residual": "保留注意力残差汇合结果，绕过前馈计算，在加号处与前馈输出相加。",
  "linear-input-to-state": "用当前词元的投影更新线性注意力的递归状态。",
  "linear-state-to-output": "根据更新后的状态计算当前词元的表示，再经输出投影返回。",
  "input-to-query": "将当前隐藏表示投影为用于匹配历史信息的查询。",
  "input-to-key": "将隐藏表示投影为供查询匹配的键。",
  "input-to-value": "将隐藏表示投影为注意力加权汇总的值。",
  "key-to-cache": "将当前位置的键追加到本层缓存。",
  "value-to-cache": "将当前位置的值追加到本层缓存。",
  "query-to-score": "用当前查询与可见位置的键计算注意力分数。",
  "cache-to-score": "取出缓存中的键和值，计算注意力权重并加权汇总。",
  "score-to-projection": "合并各个查询头的注意力结果，再投影回隐藏维度。",
  "ffn-input-to-norm": "将前馈输入送入归一化，旁路保留原表示。",
  "norm-to-gate_proj": "将归一化的输入送入门控投影。",
  "norm-to-up_proj": "将归一化的输入映射到前馈中间维度。",
  "norm-to-输入投影": "将归一化的输入映射到前馈网络的中间维度。",
  "gate_proj-to-activation": "根据门控分支计算逐元素缩放系数。",
  "up_proj-to-activation": "将上投影的结果与门控分支逐元素相乘。",
  "输入投影-to-activation": "对投影后的中间表示做非线性变换。",
  "activation-to-down": "将变换后的中间表示投影回隐藏维度。",
  "down-to-residual-sum": "将前馈投影结果送入残差加法。",
  "ffn-input-residual": "原始隐藏表示绕过前馈网络，在加号处接回。",
  "ffn-sum-to-output": "将前馈输出与原始隐藏表示的和作为层输出。",
  "token-to-lookup": "用词元编号索引嵌入矩阵的一行。",
  "lookup-to-vector": "取出的嵌入向量构成该位置的初始隐藏表示。",
  "final-norm-to-head": "将最后一层的隐藏表示送入词表投影。",
  "head-to-logits": "为词表中的每个候选词元计算一个分数。",
  "logits-to-sample": "运行时依据词表分数和采样设置选择词元。",
  "sample-to-next-token": "将本步选中的候选词元作为下一步输入。",
  "next-token-to-final-state": "新词元从嵌入层开始经过解码层，产生下一步的最终隐藏表示。",
};

function edgeLabel(edge: FlowEdge) {
  return edge.label ?? `${portNames[edge.from] ?? edge.from} → ${portNames[edge.to] ?? edge.to}`;
}

interface EdgeInspection {
  id: string;
  trigger: SVGPathElement;
  point: Point;
  pinned: boolean;
  anchor?: Point;
}

function focusPoint(path: SVGPathElement): Point {
  const transform = path.getScreenCTM?.();
  if (transform && path.getTotalLength) {
    const middle = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(transform);
    return { x: middle.x, y: middle.y };
  }
  const rect = path.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export function ArchitectureConnections({ containerRef, edges }: { containerRef: RefObject<HTMLDivElement | null>; edges: FlowEdge[] }) {
  const marker = useId().replace(/:/g, "");
  const popupId = `${marker}-detail`;
  const [inspection, setInspection] = useState<EdgeInspection | null>(null);
  const popup = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const suppressFocusPreview = useRef(false);
  const [layout, setLayout] = useState<{ width: number; height: number; rectangles: Record<string, FlowRect> }>({ width: 1, height: 1, rectangles: {} });
  // Manual explanation highlights never invalidate geometry; CSS flow animation does not render React frames.
  const signature = JSON.stringify(edges.map(({ active: _active, label: _label, detail: _detail, ...geometry }) => geometry));
  const geometry = useMemo(() => JSON.parse(signature) as FlowEdge[], [signature]);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const endpoints = new Set(geometry.flatMap((edge) => [edge.from, edge.to]));
    const scope = container.closest("[data-flow-scope]");
    const nodes = [...container.querySelectorAll<HTMLElement>("[data-flow-node]")].filter((node) => endpoints.has(node.dataset.flowNode!) && node.closest("[data-flow-scope]") === scope);
    let stopped = false;
    let frame: number | null = null;
    const refresh = () => {
      frame = null;
      if (stopped) return;
      const outer = container.getBoundingClientRect();
      if (!outer.width || !outer.height) return;
      const rectangles: Record<string, FlowRect> = {};
      nodes.forEach((node) => {
        const rect = node.getBoundingClientRect();
        rectangles[node.dataset.flowNode!] = { left: rect.left - outer.left, top: rect.top - outer.top, width: rect.width, height: rect.height };
      });
      setLayout((previous) => {
        const keys = Object.keys(rectangles);
        if (previous.width === outer.width && previous.height === outer.height && keys.length === Object.keys(previous.rectangles).length && keys.every((key) => {
          const before = previous.rectangles[key], after = rectangles[key];
          return before && before.left === after.left && before.top === after.top && before.width === after.width && before.height === after.height;
        })) return previous;
        return { width: outer.width, height: outer.height, rectangles };
      });
    };
    const schedule = () => { if (!stopped && frame === null) frame = window.requestAnimationFrame(refresh); };
    refresh();
    const observer = typeof window.ResizeObserver === "function" ? new window.ResizeObserver(schedule) : null;
    observer?.observe(container);
    nodes.forEach((node) => observer?.observe(node));
    window.addEventListener("resize", schedule);
    container.addEventListener(architectureTypesetEvent, schedule);
    document.fonts?.addEventListener("loadingdone", schedule);
    if (document.fonts?.status === "loading") void document.fonts.ready.then(schedule);
    return () => { stopped = true; observer?.disconnect(); window.removeEventListener("resize", schedule); container.removeEventListener(architectureTypesetEvent, schedule); document.fonts?.removeEventListener("loadingdone", schedule); if (frame !== null) window.cancelAnimationFrame(frame); };
  }, [containerRef, geometry]);
  const paths = useMemo(() => {
    const bounds = connectionBounds(layout.rectangles);
    return geometry.map((edge) => connectionPath(edge, layout.rectangles, bounds));
  }, [geometry, layout]);
  const selected = edges.find((edge) => edge.id === inspection?.id);
  function cancelHide() { window.clearTimeout(hideTimer.current); }
  function hide() {
    cancelHide();
    hideTimer.current = window.setTimeout(() => setInspection((open) =>
      open?.pinned || (open && document.activeElement === open.trigger) ? open : null), 160);
  }
  function inspect(id: string, trigger: SVGPathElement, point: Point, pin: boolean, keyboardFocus = false) {
    cancelHide();
    const rect = pin ? trigger.getBoundingClientRect() : null;
    const anchor = rect ? {
      x: rect.width ? (point.x - rect.left) / rect.width : 0,
      y: rect.height ? (point.y - rect.top) / rect.height : 0,
    } : undefined;
    setInspection((open) => {
      if (open?.pinned && !pin && (!keyboardFocus || id === open.id)) return open;
      if (pin && open?.pinned && open.id === id) return null;
      return { id, trigger, point, pinned: pin, anchor };
    });
  }
  function focusWithoutPreview(trigger: SVGPathElement) {
    suppressFocusPreview.current = true;
    trigger.focus({ preventScroll: true });
    suppressFocusPreview.current = false;
  }
  function dismiss(restoreFocus = false) {
    cancelHide();
    if (restoreFocus && inspection && document.activeElement !== inspection.trigger) {
      focusWithoutPreview(inspection.trigger);
    }
    setInspection(null);
  }
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);
  useLayoutEffect(() => {
    const element = popup.current;
    if (!inspection || !element) return;
    const position = () => {
      let { x, y } = inspection.point;
      if (inspection.anchor) {
        const rect = inspection.trigger.getBoundingClientRect();
        x = rect.left + inspection.anchor.x * rect.width;
        y = rect.top + inspection.anchor.y * rect.height;
      }
      const { width, height } = element.getBoundingClientRect();
      const left = Math.max(8, Math.min(x - width / 2, window.innerWidth - width - 8));
      const preferredTop = y >= height + 16 ? y - height - 10 : y + 10;
      const top = Math.max(8, Math.min(preferredTop, window.innerHeight - height - 8));
      Object.assign(element.style, { left: `${left}px`, top: `${top}px` });
    };
    position();
    if (!inspection.pinned) return;
    let frame = 0;
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(() => { frame = 0; position(); });
    };
    document.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      document.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [inspection, selected?.detail, selected?.label, layout]);
  useEffect(() => {
    if (!inspection) return;
    const outside = (event: Event) => {
      if (event.type === "focusin" && (event.target as Element).closest?.("svg") === inspection.trigger.closest("svg")
        && (event.target as Element).classList?.contains("ma-edge-hit")) return;
      if (inspection.trigger !== event.target && !popup.current?.contains(event.target as Node)) setInspection(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss(Boolean(popup.current?.contains(document.activeElement)));
      }
    };
    const moved = () => { if (!inspection.pinned) setInspection(null); };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    document.addEventListener("scroll", moved, true);
    window.addEventListener("resize", moved);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("scroll", moved, true);
      window.removeEventListener("resize", moved);
    };
  }, [inspection]);
  return <><svg className="ma-connections" viewBox={`0 0 ${layout.width} ${layout.height}`} preserveAspectRatio="none" role="group" aria-label="计算路径">
    <defs><marker id={marker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="m2 2 6 3-6 3" fill="none" stroke="context-stroke" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></marker></defs>
    {edges.map((edge, index) => <path key={edge.id} aria-hidden="true" data-connection={edge.id} data-from={edge.from} data-to={edge.to} data-kind={edge.kind ?? "main"} data-active={Boolean(edge.active)} data-inspected={inspection?.id === edge.id} d={paths[index]} markerEnd={`url(#${marker})`} />)}
    <g className="ma-flow-particles" aria-hidden="true">{geometry.map((edge, index) => <path key={edge.id} data-flow-particle={edge.id} data-kind={edge.kind ?? "main"} d={paths[index]} pathLength="100" style={{ "--flow-delay": `${index * -.27}s` } as CSSProperties} />)}</g>
    <g>{edges.map((edge, index) => paths[index] && <path key={edge.id} className="ma-edge-hit" d={paths[index]} role="button" tabIndex={0}
      aria-label={edgeLabel(edge)} aria-expanded={inspection?.id === edge.id && inspection.pinned} aria-haspopup="dialog"
      aria-describedby={inspection?.id === edge.id && !inspection.pinned ? popupId : undefined}
      aria-controls={inspection?.id === edge.id && inspection.pinned ? popupId : undefined}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch" && !document.querySelector('.ma-edge-popover[role="dialog"]'))
          inspect(edge.id, event.currentTarget, { x: event.clientX, y: event.clientY }, false);
      }}
      onPointerLeave={hide}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        // Native pointer focus would open a keyboard preview at the midpoint
        // of a long rail, potentially intercepting pointerup and the click.
        event.preventDefault();
        focusWithoutPreview(event.currentTarget);
      }}
      onFocus={(event) => { if (!suppressFocusPreview.current) inspect(edge.id, event.currentTarget, focusPoint(event.currentTarget), false, true); }}
      onBlur={hide}
      onClick={(event) => inspect(edge.id, event.currentTarget, event.detail ? { x: event.clientX, y: event.clientY } : focusPoint(event.currentTarget), true)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (!event.repeat) inspect(edge.id, event.currentTarget, focusPoint(event.currentTarget), true);
        }
      }}
    />)}</g>
  </svg>{inspection && selected && createPortal(
    <div id={popupId} ref={popup} className="ma-edge-popover" role={inspection.pinned ? "dialog" : "tooltip"}
      aria-labelledby={inspection.pinned ? `${popupId}-title` : undefined}
      onPointerEnter={cancelHide} onPointerLeave={hide}>
      <strong id={`${popupId}-title`}>{edgeLabel(selected)}</strong>
      <p>{selected.detail ?? edgeDetails[selected.id] ?? "沿箭头方向传递隐藏表示。"}</p>
      {inspection.pinned && <button type="button" aria-label="关闭连线说明" onClick={() => dismiss(true)}>×</button>}
    </div>, document.body)}</>;
}
