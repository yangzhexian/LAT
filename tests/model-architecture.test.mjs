import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';

const fixture = () => ({
  available: true, source: 'gguf', model: 'hy-mt2-7b-q6_k', architecture: 'hunyuan-dense', name: 'Fixture Hunyuan Dense',
  block_count: 32, embedding_length: 4096, attention_heads: 32, kv_heads: 8, feed_forward_length: 14336,
  context_length: 262144, expert_count: null, expert_used_count: null, tensor_count: 355, parameter_count: 7504568320,
  quantization: 'Q6_K', message: '', vocab_size: 128167, head_dim: 128, block_tensors_truncated: false,
  block_tensors: [
    { layer: 32, name: 'blk.31.attn_k.weight', shape: [4096, 1024], elements: 4194304 },
    { layer: 32, name: 'blk.31.ffn_down.weight', shape: [14336, 4096], elements: 58720256 },
    { layer: 2, name: 'blk.1.attn_q.weight', shape: [4096, 4096], elements: 16777216 },
  ],
});
let bundle;
async function load() {
  if (!bundle) {
    await build({ stdin: { contents: 'export * from "./src/features/model-architecture/ModelArchitecturePage"; export * from "./src/features/model-architecture/architectureModel"; export * from "./src/lib/architectureNavigation";', resolveDir: process.cwd() }, outfile: 'artifacts/validation/model-architecture-test.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external', jsx: 'automatic', define: { 'import.meta.env.VITE_GATEWAY_URL': 'undefined', 'import.meta.env.DEV': 'false' } });
    bundle = await import(pathToFileURL(resolve('artifacts/validation/model-architecture-test.mjs')).href);
  }
  return bundle;
}
async function harness(props, page = false) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
  let scrolls = 0;
  const motionListeners = new Set();
  const media = { matches: false, addEventListener: (_name, listener) => motionListeners.add(listener), removeEventListener: (_name, listener) => motionListeners.delete(listener) };
  dom.window.matchMedia = () => media;
  dom.window.HTMLElement.prototype.scrollIntoView = () => { scrolls++; };
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { ArchitectureExplorer, ModelArchitecturePage } = await load();
  const Component = page ? ModelArchitecturePage : ArchitectureExplorer;
  const root = createRoot(document.getElementById('root'));
  const render = async (next) => React.act(async () => root.render(React.createElement(Component, next)));
  const selectLayer = async (layer) => React.act(async () => {
    const control = document.querySelector('[aria-label="选择参数层编号"]');
    assert.ok(control, 'the actual layer selector exists');
    if (control.tagName === 'SELECT') { control.value = String(layer); control.dispatchEvent(new window.Event('change', { bubbles: true })); }
    else { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(control, String(layer)); control.dispatchEvent(new window.Event('input', { bubbles: true })); }
  });
  const enterLayer = async (layer) => { await selectLayer(layer); await React.act(async () => document.querySelector('[aria-label="查看层结构"]').click()); };
  const explainNext = async () => React.act(async () => { const buttons = [...document.querySelectorAll('.ma-step-track button')]; const index = buttons.findIndex((button) => button.getAttribute('aria-pressed') === 'true'); buttons[(index + 1) % buttons.length].click(); });
  await render(props);
  return { dom, React, render, selectLayer, enterLayer, explainNext, leave: async () => React.act(async () => root.render(null)), scrolls: () => scrolls, reduceSystem: async (value) => React.act(async () => { media.matches = value; for (const listener of motionListeners) listener(); }), click: async (selector) => React.act(async () => document.querySelector(selector).click()), close: async () => { await React.act(async () => root.unmount()); dom.window.close(); } };
}
const telemetry = (architecture) => ({ architecture });

test('all actual layers drill into Attention and FFN, restore breadcrumbs, and focus the new view', async () => {
  const architecture = fixture();
  const h = await harness({ architecture, reduceMotion: true });
  try {
    assert.equal(document.querySelectorAll('.ma-layer-diagram').length, 1);
    assert.match(document.querySelector('.ma-layer-stack').textContent, /Dense Decoder.*各层参数独立.*×32 层/);
    assert.equal(h.scrolls(), 0);
    await h.enterLayer(32);
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'layer');
    assert.match(document.querySelector('.ma-breadcrumb').textContent, /模型框架.*共享层结构/);
    assert.equal(document.activeElement, document.querySelector('.ma-canvas-heading h2'));
    assert.equal(h.scrolls(), 1);
    await h.React.act(async () => [...document.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === '张量列表').click());
    assert.equal(document.querySelectorAll('.ma-tensors tbody tr').length, 2);
    assert.match(document.querySelector('.ma-tensors').textContent, /14,336 × 4,096.*GGUF 原生存储顺序/);
    await h.click('.ma-layer-attention');
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'attention');
    assert.equal(document.querySelectorAll('.ma-head-grid button').length, 32);
    await h.click('[aria-label="Query head 32"]');
    assert.match(document.querySelector('.ma-head-explanation').textContent, /Query 头 32 对应 KV 组 8.*每组 4.*头维度为 128/);
    assert.equal(document.querySelector('.ma-key [data-selected="true"]').textContent, 'K8');
    assert.equal(document.querySelector('.ma-value [data-selected="true"]').textContent, 'V8');
    assert.equal(document.querySelectorAll('.ma-head-grid [data-group="true"]').length, 4);
    await h.selectLayer(2);
    assert.match(document.querySelector('.ma-breadcrumb').textContent, /共享层结构/);
    await h.React.act(async () => [...document.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === '张量列表').click());
    assert.match(document.querySelector('.ma-tensors').textContent, /blk\.1\.attn_q\.weight/);
    await h.React.act(async () => document.querySelectorAll('.ma-breadcrumb button')[1].click());
    await h.click('.ma-layer-ffn');
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'ffn');
    assert.match(document.querySelector('.ma-ffn-diagram').textContent, /gate_proj.*up_proj.*down_proj/);
    assert.match(document.querySelector('.ma-ffn-diagram').textContent, /输入 4,096 维，输出 14,336 维/);
    await h.explainNext();
    assert.match(document.querySelector('.ma-step-explanation').textContent, /gate 分支.*未读取具体激活函数类型/);
    await h.React.act(async () => document.querySelector('.ma-breadcrumb button').click());
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'overview');
    const navigated = h.scrolls();
    assert.equal(navigated, 5);
    await h.render({ architecture: { ...architecture } });
    assert.equal(h.scrolls(), navigated);
  } finally { await h.close(); }
});

test('embedding lookup and output sampling use explicit examples with actual model dimensions', async () => {
  const h = await harness({ architecture: fixture(), reduceMotion: true });
  try {
    await h.click('.ma-embedding-node');
    assert.match(document.querySelector('.ma-embedding-table').textContent, /128,167 词表 × 4,096 隐藏维度/);
    await h.click('[aria-label="查看示例 token γ"]');
    assert.match(document.querySelector('.ma-embedding-row[data-selected="true"]').textContent, /IDγ/);
    assert.match(document.querySelector('.ma-demo-caption').textContent, /不是当前文本的分词结果或模型权重/);
    await h.explainNext();
    await h.explainNext();
    assert.equal(document.querySelector('.ma-embedding-vector').dataset.active, 'true');
    await h.React.act(async () => document.querySelector('.ma-breadcrumb button').click());
    await h.click('.ma-output-node');
    assert.match(document.querySelector('.ma-output-head').textContent, /隐藏 4,096 维，词表 128,167 项/);
    assert.match(document.querySelector('.ma-logits').textContent, /示意分数，非真实概率/);
    await h.explainNext();
    await h.explainNext();
    assert.equal(document.querySelector('.ma-sampled-token').dataset.active, 'true');
    assert.match(document.querySelector('.ma-step-explanation').textContent, /运行配置决定采样策略/);
    assert.doesNotMatch(document.body.textContent, /实时逐参数计算中|当前 token 概率|SiLU|GELU/);
  } finally { await h.close(); }
});

test('teaching animation is independent of inference and stops for pause, reduced motion, hidden and disconnected pages', async () => {
  const h = await harness({ architecture: fixture() });
  const motion = () => document.querySelector('.ma-explorer').dataset.motion;
  try {
    assert.equal(motion(), 'playing');
    assert.match(document.querySelector('.ma-animation-label').textContent, /并行循环的结构示意.*不表示实时推理进度/);
    await h.click('.ma-playback button');
    assert.equal(motion(), 'paused');
    await h.explainNext();
    assert.match(document.querySelector('.ma-step-track [aria-pressed="true"]').textContent, /逐层处理/);
    await h.click('.ma-playback button');
    assert.equal(motion(), 'playing');
    await h.render({ architecture: fixture(), reduceMotion: true });
    assert.equal(motion(), 'paused');
    assert.equal(document.querySelector('.ma-playback button').disabled, true);
    assert.match(document.querySelector('.ma-animation-label').textContent, /选择模块查看说明/);
    await h.explainNext();
    assert.match(document.querySelector('.ma-step-track [aria-pressed="true"]').textContent, /输出投影/);
    await h.render({ architecture: fixture() });
    await h.reduceSystem(true);
    assert.equal(motion(), 'paused');
    await h.reduceSystem(false);
    assert.equal(motion(), 'playing');
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await h.React.act(async () => document.dispatchEvent(new window.Event('visibilitychange')));
    assert.equal(motion(), 'paused');
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    await h.React.act(async () => document.dispatchEvent(new window.Event('visibilitychange')));
    assert.equal(motion(), 'playing');
    await h.render({ architecture: fixture(), connected: false });
    assert.equal(motion(), 'paused');
    assert.match(document.querySelector('.ma-animation-label').textContent, /连接中断/);
  } finally { await h.close(); }
});

test('unknown fields, limited descriptor lists and different architectures never fabricate dense model details', async () => {
  const architecture = { ...fixture(), architecture: 'unknown-architecture', embedding_length: null, feed_forward_length: null, vocab_size: null, head_dim: null, block_tensors: [], block_tensors_truncated: true };
  const h = await harness({ architecture, reduceMotion: true });
  try {
    assert.doesNotMatch(document.querySelector('.ma-layer-stack').textContent, /Dense Decoder/);
    await h.enterLayer(1);
    assert.match(document.querySelector('.ma-layer-inout').textContent, /—/);
    assert.doesNotMatch(document.querySelector('.ma-layer-diagram').textContent, /RMSNorm/);
    assert.match(document.querySelector('.ma-tensors').textContent, /达到读取上限.*列表已截断/);
    await h.click('.ma-layer-ffn');
    assert.doesNotMatch(document.querySelector('.ma-ffn-diagram').textContent, /gate_proj|up_proj|down_proj|密集/);
    assert.match(document.querySelector('.ma-ffn-diagram').textContent, /具体激活类型未读取/);
    await h.render({ architecture: { ...architecture, model: 'different-model', block_count: 4 }, reduceMotion: true });
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'overview');
    assert.equal(document.querySelectorAll('.ma-layer-diagram').length, 1);
    assert.equal(document.querySelector('.ma-stack-count').textContent, '×4 层');
    await h.enterLayer(4);
    await h.click('.ma-layer-attention');
    assert.match(document.querySelector('.ma-head-explanation').textContent, /无法确认均衡 GQA 分组/);
  } finally { await h.close(); }
});

test('large metadata bounds drawings while retaining selectors and honest range messages', async () => {
  const architecture = { ...fixture(), block_count: 1500, attention_heads: 256, kv_heads: 64 };
  const h = await harness({ architecture, reduceMotion: true });
  try {
    assert.equal(document.querySelectorAll('.ma-layer-diagram').length, 1);
    assert.equal(document.querySelectorAll('.ma-layer-select option').length, 0);
    assert.equal(document.querySelectorAll('.ma-stack-back').length, 2);
    assert.match(document.querySelector('.ma-layer-stack').textContent, /×1,500 层/);
    await h.enterLayer(1);
    assert.equal(document.querySelector('[aria-label="选择参数层编号"]').max, '1500');
    await h.React.act(async () => { const input = document.querySelector('[aria-label="选择参数层编号"]'); Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, '1500'); input.dispatchEvent(new window.Event('input', { bubbles: true })); });
    assert.match(document.querySelector('.ma-canvas-heading').textContent, /共享层结构/);
    await h.click('.ma-layer-attention');
    assert.equal(document.querySelectorAll('.ma-head-grid button').length, 128);
    assert.match(document.querySelector('.ma-head-selector').textContent, /最多绘制前 128/);
    assert.equal(document.querySelector('[aria-label="选择 Query head 编号"]').max, '256');
    await h.React.act(async () => { const input = document.querySelector('[aria-label="选择 Query head 编号"]'); Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, '256'); input.dispatchEvent(new window.Event('input', { bubbles: true })); });
    assert.match(document.querySelector('.ma-head-explanation').textContent, /Query 头 256 对应 KV 组 64/);
    const { gqaGroup } = await load();
    assert.deepEqual(gqaGroup(architecture, 256), { group: 64, queriesPerGroup: 4 });
    assert.equal(gqaGroup(architecture, 257), null);
    assert.equal(gqaGroup({ ...architecture, kv_heads: 63 }, 32), null);
  } finally { await h.close(); }
});

test('architecture page reads actual metadata, switches official config links and retains disconnected data', async () => {
  const originalFetch = globalThis.fetch;
  const architecture = fixture();
  globalThis.fetch = async () => Response.json(telemetry(architecture));
  const h = await harness({ interval: 100, models: [{ name: architecture.model, label: "Hy-MT2 7B · Q6_K" }] }, true);
  try {
    assert.equal(document.querySelector('.ma-model-identity strong').textContent, 'Hy-MT2 7B (Q6_K)');
    assert.match(document.querySelector('.ma-model-identity').textContent, /7\.50 B.*262,144.*Q6_K/);
    assert.match(document.querySelector('.ma-sources a:last-child').href, /Hy-MT2-7B/);
    assert.match(document.querySelector('.ma-model-identity [title]').title, /不等于活跃参数/);
    globalThis.fetch = async () => { throw new Error('offline'); };
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await h.React.act(async () => document.dispatchEvent(new window.Event('visibilitychange')));
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    await h.React.act(async () => document.dispatchEvent(new window.Event('visibilitychange')));
    assert.match(document.querySelector('.ma-notice').textContent, /连接中断.*保留上次元数据/);
    assert.equal(document.querySelectorAll('.ma-layer-diagram').length, 1);
    assert.equal(document.querySelector('.ma-explorer').dataset.motion, 'paused');
    globalThis.fetch = async () => Response.json({ timestamp: Date.now() / 1000, gpus: [], samples: [], message: '' });
    await h.render({ interval: 99 });
    assert.equal(document.querySelector('.ma-explorer'), null);
    assert.match(document.querySelector('.ma-unavailable').textContent, /网关尚未提供架构信息.*不会猜测层数/);
  } finally { await h.close(); globalThis.fetch = originalFetch; }
});

test('Index models link their own configurations in the hybrid architecture view', async () => {
  const { architectureReferences, isDense } = await load();
  for (const [model, repo] of [['index-translate-9b:q4_k_m', 'Index-Translate-9B'], ['index-nativelong-9b-v1.1:q4_k_m', 'Index-Nailong-9B']]) {
    const architecture = { ...fixture(), model, architecture: 'qwen35' };
    assert.equal(isDense(architecture), false);
    assert.deepEqual(architectureReferences(architecture).map((source) => source.url), [`https://huggingface.co/IndexTeam/${repo}/blob/main/config.json`]);
  }
});

test('both Index GGUFs expose linear and gated full attention, preserve navigation and distinguish prediction blocks', async () => {
  for (const [model, prediction] of [['index-translate-9b:q4_k_m', true], ['index-nativelong-9b-v1.1:q4_k_m', false]]) {
    const architecture = { ...fixture(), model, architecture: 'qwen35', block_count: prediction ? 33 : 32, attention_heads: 16, kv_heads: 4, head_dim: 256 };
    if (prediction) architecture.block_tensors.push({ layer: 33, name: 'blk.32.nextn.eh_proj.weight', shape: [8192, 4096], elements: 33554432 });
    const h = await harness({ architecture, reduceMotion: true });
    try {
      assert.match(document.querySelector('.ma-stack-heading').textContent, /3 层线性注意力.*1 层全注意力.*共 32 层/);
      assert.equal(document.querySelector('.ma-stack-footer').textContent.includes('1 个 NextN 预测块'), prediction);
      assert.equal(document.querySelector('[aria-label="选择参数层编号"]').max, prediction ? '33' : '32');
      assert.equal(document.querySelector('.ma-residual-legend'), null);
      assert.doesNotMatch(document.querySelector('.ma-canvas').textContent, /0[1-8] [A-Z]|残差 [12]|MODEL ATLAS/);
      await h.click('.ma-layer-attention');
      assert.equal(document.querySelector('.ma-explorer').dataset.level, 'linear-attention');
      assert.match(document.querySelector('.ma-linear-diagram').textContent, /短卷积.*Gated DeltaNet.*门控归一化/);
      assert.equal(document.querySelector('.ma-attention-cache'), null);
      await h.explainNext();
      await h.leave();
      await h.render({ architecture, reduceMotion: true });
      assert.match(document.querySelector('.ma-step-explanation').textContent, /递归状态|递归更新|更新状态/);
      await h.click('.ma-attention-modes button:nth-child(2)');
      assert.match(document.querySelector('.ma-query strong').textContent, /Query 与输出门/);
      assert.match(document.querySelector('.ma-attention-cache').textContent, /全注意力层的 KV 缓存/);
      await h.click('[aria-label="Query head 16"]');
      assert.match(document.querySelector('.ma-head-explanation').textContent, /KV 组 4.*每组 4/);
      await h.click('.ma-attention-modes button:first-child');
      assert.equal(document.querySelector('.ma-step-track [aria-pressed="true"]').textContent, '输入投影');
    } finally { await h.close(); }
  }
});

test('hidden request cancellation ignores late metadata and cleanup stops polling', async () => {
  const originalFetch = globalThis.fetch;
  let finish;
  let signal;
  let calls = 0;
  globalThis.fetch = async (_url, init) => { calls++; signal = init.signal; return new Promise((resolve) => { finish = resolve; }); };
  const h = await harness({ interval: 100 }, true);
  try {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await h.React.act(async () => document.dispatchEvent(new window.Event('visibilitychange')));
    assert.equal(signal.aborted, true);
    assert.equal(signal.reason, 'hidden');
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    await h.React.act(async () => { document.dispatchEvent(new window.Event('visibilitychange')); finish(Response.json(telemetry(fixture()))); });
    assert.equal(document.querySelector('.ma-explorer'), null);
    assert.equal(document.querySelector('.ma-notice'), null);
    await h.close();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; if (document.querySelector('#root')?.childNodes.length) await h.close(); }
});

test('architecture polling uses only conditional metadata requests with a five-second minimum', async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url, etag: init.headers.get('If-None-Match') });
    if (requests.length > 1) return new Response(null, { status: 304 });
    return Response.json({ architecture: { ...fixture(), available: false } }, { headers: { ETag: '"architecture-only"' } });
  };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let h;
  try {
    h = await harness({ interval: .5, reduceMotion: true }, true);
    assert.equal(requests.length, 1);
    assert.ok(requests[0].url.endsWith('/admin/architecture'));
    await h.React.act(async () => t.mock.timers.tick(4999));
    assert.equal(requests.length, 1, '0.5-second telemetry setting must not accelerate architecture polling');
    await h.React.act(async () => t.mock.timers.tick(1));
    assert.equal(requests.length, 2);
    assert.equal(requests[1].etag, '"architecture-only"');
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await h.React.act(async () => document.dispatchEvent(new window.Event('visibilitychange')));
    await h.React.act(async () => t.mock.timers.tick(10000));
    assert.equal(requests.length, 2, 'hidden architecture page stops polling');
  } finally { if (h) await h.close(); t.mock.timers.reset(); globalThis.fetch = originalFetch; }
});

test('unmount and return restore module, layer, tensor, tab, step and actual outer document scroll while paused', async () => {
  const architecture = fixture();
  const h = await harness({ architecture, reduceMotion: true });
  try {
    await h.enterLayer(32);
    await h.click('.ma-layer-attention');
    await h.click('[aria-label="查看 blk.31.ffn_down.weight"]');
    await h.click('[role="tab"]:nth-child(2)');
    await h.explainNext();
    await h.explainNext();
    const scrolls = h.scrolls();
    document.documentElement.scrollTop = 720;
    document.documentElement.scrollLeft = 9;
    document.dispatchEvent(new window.Event('scroll'));
    await h.leave(); // Cleanup flushes a pending scroll frame before the page DOM disappears.
    assert.equal(document.querySelector('.ma-explorer'), null);
    document.documentElement.scrollTop = 0;
    document.documentElement.scrollLeft = 0;
    await h.render({ architecture });
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'attention');
    assert.match(document.querySelector('.ma-breadcrumb').textContent, /共享层结构/);
    assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').textContent, '张量列表');
    assert.match(document.querySelector('.ma-step-track [aria-pressed="true"]').textContent, /KV 缓存/);
    assert.equal(document.documentElement.scrollTop, 720);
    assert.equal(document.documentElement.scrollLeft, 9);
    assert.equal(h.scrolls(), scrolls, 'restoration does not navigate, focus or scroll to the heading');
    assert.equal(document.querySelector('.ma-explorer').dataset.motion, 'paused');
    assert.equal(document.querySelector('.ma-playback button').textContent, '播放动画');
    await h.click('[role="tab"]');
    assert.match(document.querySelector('.ma-weight-info').textContent, /blk\.31\.ffn_down\.weight/);
    await h.click('.ma-playback button');
    assert.equal(document.querySelector('.ma-explorer').dataset.motion, 'playing');
  } finally { await h.close(); }
});

test('navigation isolates models and invalidates changed layers or tensor descriptors', async () => {
  const architecture = fixture();
  const h = await harness({ architecture, reduceMotion: true });
  try {
    await h.enterLayer(32);
    await h.click('.ma-layer-ffn');
    await h.explainNext();
    const other = { ...fixture(), model: 'second-model' };
    await h.render({ architecture: other, reduceMotion: true });
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'overview');
    await h.click('.ma-embedding-node');
    await h.render({ architecture, reduceMotion: true });
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'ffn');
    assert.match(document.querySelector('.ma-breadcrumb').textContent, /共享层结构/);
    await h.render({ architecture: other, reduceMotion: true });
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'embedding');
    await h.render({ architecture: { ...architecture, block_count: 16 }, reduceMotion: true });
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'overview');
    await h.enterLayer(2);
    await h.render({ architecture: { ...architecture, block_count: 16, block_tensors: architecture.block_tensors.map((tensor) => ({ ...tensor, shape: [8, 8] })) }, reduceMotion: true });
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'overview', 'same tensor count with new shapes invalidates navigation');
  } finally { await h.close(); }
});

test('storage schema rejects malformed navigation, is bounded and tolerates disabled storage', async () => {
  const { architectureNavigationKey, architectureSignature, readArchitectureNavigation, writeArchitectureNavigation, defaultArchitectureNavigation } = await load();
  const architecture = fixture();
  const signature = architectureSignature(architecture);
  const h = await harness({ architecture, reduceMotion: true });
  try {
    await h.leave();
    const valid = { model: architecture.model, signature, ...defaultArchitectureNavigation() };
    for (const corrupt of ['{', '{}', JSON.stringify([ { ...valid, view: { level: 'attention', layer: 999 } } ]), JSON.stringify([ { ...valid, step: 900 } ]), JSON.stringify([ { ...valid, tensor: { tab: 'unexpected', selectedName: null } } ]), JSON.stringify([ { ...valid, tensor: { tab: 'matrix', selectedName: 'missing.weight' } } ]), JSON.stringify([ { ...valid, scrollTop: -1 } ])]) {
      window.sessionStorage.setItem(architectureNavigationKey, corrupt);
      assert.equal(readArchitectureNavigation(architecture, signature), null);
      await h.render({ architecture, reduceMotion: true });
      assert.equal(document.querySelector('.ma-explorer').dataset.level, 'overview');
      await h.leave();
    }
    for (let index = 0; index < 12; index++) writeArchitectureNavigation(`model-${index}`, signature, defaultArchitectureNavigation());
    assert.equal(JSON.parse(window.sessionStorage.getItem(architectureNavigationKey)).length, 8);
    Object.defineProperty(window, 'sessionStorage', { configurable: true, get() { throw new Error('storage disabled'); } });
    assert.equal(readArchitectureNavigation(architecture, signature), null);
    await h.render({ architecture, reduceMotion: true });
    await h.enterLayer(2);
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'layer');
  } finally { await h.close(); }
});

test('restoration uses a scrolling ancestor when the document is not the page scroller', async () => {
  const architecture = fixture();
  const h = await harness({ architecture, reduceMotion: true });
  try {
    await h.leave();
    const outer = document.getElementById('root');
    outer.style.overflowY = 'auto';
    await h.render({ architecture, reduceMotion: true });
    await h.enterLayer(2);
    outer.scrollTop = 411;
    document.documentElement.scrollTop = 37;
    await h.leave();
    outer.scrollTop = 0;
    await h.render({ architecture, reduceMotion: true });
    assert.equal(outer.scrollTop, 411);
    assert.equal(document.documentElement.scrollTop, 37);
  } finally { await h.close(); }
});

test('whole architecture page waits for metadata before restoring a removed detail page', async () => {
  const originalFetch = globalThis.fetch;
  const architecture = fixture();
  globalThis.fetch = async () => Response.json(telemetry(architecture));
  const h = await harness({ interval: 100, reduceMotion: true }, true);
  try {
    assert.equal(document.querySelector('.model-architecture-page h1'), null, 'the workspace already supplies the global page heading');
    await h.enterLayer(32);
    await h.click('.ma-layer-ffn');
    await h.click('[role="tab"]:nth-child(2)');
    document.documentElement.scrollTop = 888;
    await h.leave();
    document.documentElement.scrollTop = 0;
    let resolveMetadata;
    globalThis.fetch = async () => new Promise((resolve) => { resolveMetadata = resolve; });
    await h.render({ interval: 100 });
    assert.equal(document.querySelector('.ma-explorer'), null);
    assert.match(document.querySelector('.ui-empty-state').textContent, /正在读取模型结构/);
    await h.React.act(async () => resolveMetadata(Response.json(telemetry(architecture))));
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'ffn');
    assert.equal(document.querySelector('.ma-explorer').dataset.motion, 'paused');
    assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').textContent, '张量列表');
    assert.equal(document.documentElement.scrollTop, 888);
    assert.equal(document.querySelector('.ma-model-identity strong').textContent, 'Hy-MT2 7B (Q6_K)');
  } finally { await h.close(); globalThis.fetch = originalFetch; }
});

test('unknown and zero layer counts never fabricate a layer; one layer has no repeated backing pages', async () => {
  for (const blockCount of [null, 0, -1, 1.5]) {
    const h = await harness({ architecture: { ...fixture(), block_count: blockCount }, reduceMotion: true });
    try {
      assert.equal(document.querySelector('.ma-layer-diagram'), null);
      assert.equal(document.querySelector('.ma-layer-stack'), null);
      assert.equal(document.querySelector('.ma-layer-select'), null);
      assert.equal(document.querySelector('.ma-stack-back'), null);
      assert.match(document.querySelector('.ma-stack-unavailable').textContent, /层数未知.*未提供有效层数/);
      assert.equal(document.querySelector('.ma-overview-diagram > .ma-connections > path'), null);
      assert.doesNotMatch(document.querySelector('.ma-overview-diagram').textContent, /第 1 层|×1 层/);
      await h.click('.ma-embedding-node');
      assert.match(document.querySelector('.ma-embedding-vector').textContent, /后续层数未知/);
    } finally { await h.close(); }
  }
  const h = await harness({ architecture: { ...fixture(), block_count: 1 }, reduceMotion: true });
  try {
    assert.equal(document.querySelectorAll('.ma-layer-diagram').length, 1);
    assert.equal(document.querySelector('.ma-stack-back'), null);
    assert.equal(document.querySelectorAll('.ma-layer-select option').length, 0);
    assert.match(document.querySelector('.ma-stack-heading').textContent, /单层结构.*×1 层/);
    assert.match(document.querySelector('.ma-layer-exit').textContent, /传入后续层或最终输出/);
    await h.enterLayer(1);
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'layer');
  } finally { await h.close(); }
});

test('a huge layer count keeps bounded DOM, rejects invalid input and allows the actual final layer', async () => {
  const h = await harness({ architecture: { ...fixture(), block_count: 1000000 }, reduceMotion: true });
  try {
    assert.equal(document.querySelectorAll('.ma-layer-diagram').length, 1);
    assert.equal(document.querySelectorAll('.ma-stack-back').length, 2);
    assert.equal(document.querySelectorAll('.ma-layer-select option').length, 0);
    assert.ok(document.querySelector('.ma-overview-diagram').querySelectorAll('*').length < 300);
    await h.selectLayer(1000000);
    assert.equal(document.querySelector('[aria-label="选择参数层编号"]').value, '1000000');
    assert.match(document.querySelector('.ma-layer-exit').textContent, /传入后续层或最终输出/);
    for (const invalid of [0, -1, 1000001, 2.5]) {
      await h.selectLayer(invalid);
      assert.equal(document.querySelector('[aria-label="选择参数层编号"]').value, '1000000');
    }
    await h.click('.ma-layer-attention');
    assert.match(document.querySelector('.ma-breadcrumb').textContent, /共享层结构/);
  } finally { await h.close(); }
});

test('the selected stack layer survives module navigation, embedding/output visits and page remount', async () => {
  const architecture = fixture();
  const h = await harness({ architecture, reduceMotion: true });
  try {
    await h.selectLayer(32);
    await h.click('.ma-layer-attention');
    assert.match(document.querySelector('.ma-attention-cache').textContent, /每层独立的上下文缓存/);
    await h.click('.ma-breadcrumb button');
    assert.equal(document.querySelector('[aria-label="选择参数层编号"]').value, '32');
    await h.click('.ma-layer-ffn');
    assert.match(document.querySelector('.ma-breadcrumb').textContent, /共享层结构/);
    await h.click('.ma-breadcrumb button');
    for (const module of ['.ma-embedding-node', '.ma-output-node']) {
      await h.click(module);
      await h.click('.ma-breadcrumb button');
      assert.equal(document.querySelector('[aria-label="选择参数层编号"]').value, '32');
    }
    await h.explainNext();
    document.documentElement.scrollTop = 643;
    await h.leave();
    document.documentElement.scrollTop = 0;
    await h.render({ architecture });
    assert.equal(document.querySelector('.ma-explorer').dataset.level, 'overview');
    assert.equal(document.querySelector('[aria-label="选择参数层编号"]').value, '32');
    assert.equal(document.querySelector('[aria-label="选择参数层编号"]').value, '32');
    assert.equal(document.querySelector('.ma-explorer').dataset.motion, 'paused');
    assert.match(document.querySelector('.ma-step-track [aria-pressed="true"]').textContent, /逐层处理/);
    assert.equal(document.documentElement.scrollTop, 643);
  } finally { await h.close(); }
});

test('parallel architecture motion never advances explanations, remounts the canvas or duplicates layers', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const h = await harness({ architecture: fixture() });
  try {
    const canvas = document.querySelector('.ma-diagram-stage');
    const layer = document.querySelector('.ma-layer-diagram');
    const selected = document.querySelector('.ma-step-track [aria-pressed="true"]');
    assert.equal(document.querySelector('.ma-canvas input, .ma-canvas select'), null, 'architecture has no per-layer selector');
    assert.equal(document.querySelectorAll('.ma-tensors [aria-label="选择参数层编号"]').length, 1);
    assert.equal(document.querySelectorAll('.ma-layer-select option').length, 0);
    assert.ok(document.querySelectorAll('[data-flow-particle]').length >= 12, 'all main and residual routes have independent flow overlays');
    await h.React.act(async () => t.mock.timers.tick(240000));
    assert.equal(document.querySelector('.ma-diagram-stage'), canvas);
    assert.equal(document.querySelector('.ma-step-track [aria-pressed="true"]'), selected, 'elapsed animation time never changes the explanation');
    await h.explainNext();
    assert.equal(document.querySelector('.ma-explorer').dataset.motion, 'playing', 'manual explanations do not control parallel animations');
    await h.selectLayer(32);
    assert.equal(document.querySelector('.ma-layer-diagram'), layer, 'parameter selection does not replace the shared layer');
    assert.equal(document.querySelectorAll('.ma-layer-diagram').length, 1);
    assert.equal(document.querySelector('.ma-tensors [aria-label="选择参数层编号"]').value, '32');
    for (const svg of document.querySelectorAll('svg:not(.ma-connections)')) {
      assert.ok(svg.style.width && svg.style.height, 'decorative icon sizes are explicitly locked');
    }
    assert.doesNotMatch(document.querySelector('.ma-canvas').textContent, / · | → /);
  } finally { await h.close(); t.mock.timers.reset(); }
});
