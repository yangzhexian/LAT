import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import ts from 'typescript';
import 'fake-indexeddb/auto';

async function loadTS(file, transform = (s) => s) {
  const source = transform(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
  return import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
}
const history = await loadTS('src/lib/history.ts');
const { modelDisplayName } = await loadTS('src/lib/modelName.ts');
const textBundle = await build({ entryPoints: ['src/lib/text.ts'], bundle: true, format: 'esm', write: false });
const text = await import('data:text/javascript;base64,' + Buffer.from(textBundle.outputFiles[0].contents).toString('base64'));
const api = await loadTS('src/lib/api.ts', (s) => s.replace('import.meta.env.VITE_GATEWAY_URL', 'undefined').replace('import.meta.env.DEV', 'false'));

test('history persists newest 30 records, supports deletion and clear', async () => {
  await history.updateHistory({ clear: true });
  await Promise.all(Array.from({ length: 35 }, (_, i) => history.updateHistory({ add: {
    id: String(i), createdAt: i, source: '原文'.repeat(17000), submittedText: '原文', translation: 'translation', sourceLanguage: 'zh', targetLanguage: 'en', model: 'test',
  } })));
  let rows = await history.readHistory();
  assert.equal(rows.length, 30);
  assert.equal(rows[0].id, '34');
  assert.equal(rows.at(-1).id, '5');
  assert.equal(rows[0].source.length, 34000);
  await history.updateHistory({ remove: '34' });
  assert.equal((await history.readHistory()).length, 29);
  await history.updateHistory({ clear: true });
  assert.deepEqual(await history.readHistory(), []);
});

test('line joining preserves math backslashes', () => {
  const formula = String.raw`$$\boldsymbol{x} \in A, \|x\|^2$$`;
  assert.equal(text.normalizeForTranslation('one\ntwo\n\n' + formula, true), 'one two\n\n' + formula);
});

test('saved model IDs and old labels share one display name without changing custom models', () => {
  for (const id of ['hy-mt2-7b:q6_k', 'Hy-MT2 7B · Q6_K', 'HY-MT2-7B-Q6_K.gguf']) {
    assert.equal(modelDisplayName(id), 'Hy-MT2 7B (Q6_K)');
  }
  for (const id of ['index-nativelong-9b-v1.1:q4_k_m', 'Index-NativeLong 9B v1.1 (Q4_K_M)', 'Index-NativeLong v1.1 9B (Q4_K_M)']) {
    assert.equal(modelDisplayName(id), 'Index-NativeLong v1.1 9B (Q4_K_M)');
  }
  assert.equal(modelDisplayName('hy-mt2-1.8b:1.25bit'), 'Hy-MT2 1.8B (1.25-bit)');
  assert.equal(modelDisplayName('custom:q7'), 'custom:q7');
  assert.equal(modelDisplayName('custom:q7', 'My model'), 'My model');
});

test('only prose soft breaks are joined around Markdown blocks and explicit hard breaks', () => {
  const sections = [
    ['# 标题\n第一\n段落', '# 标题\n第一段落'],
    ['Subheading\n----------'],
    ['1. First\n2. Second\n   - Nested\n     - [ ] Task\n   continuation'],
    ['- One\n- Two\n+ Three\n* Four'],
    ['Excerpt\n2) first copied item\n3) another'],
    ['> Quote\n> continues'],
    ['A | B\n--- | ---\nx | y'],
    ['~~~md\n1. one\n\n  - two\n~~~'],
    ['    four space indent\n\tsecond line'],
    ['[source]: /report.md\n  "Title"'],
    ['$$\nx_1 + x_2\n= y\n$$'],
    ['\\[\na\n+ b\n\\]'],
    ['before\n\\(a\n+b\\)\nafter', 'before \\(a\n+b\\) after'],
    ['\\(a\nb\n+ c\\)'],
    ['A span `one\ntwo` follows\nhere', 'A span `one\ntwo` follows here'],
    ['one  \ntwo\\\nthree\nfour', 'one  \ntwo\\\nthree four'],
    ['3.14\nis not a list', '3.14 is not a list'],
    ['```cpp\n  int x;\n\nstill code\n'],
  ];
  const source = sections.map(([input]) => input).join('\n\n');
  const expected = sections.map(([input, output = input]) => output).join('\n\n');
  assert.equal(text.normalizeForTranslation(source, true), expected);
  assert.equal(text.normalizeForTranslation(source, false), source);
});

test('line joining preserves mixed structural line endings and handles long documents', () => {
  const input = 'Title\r\n=====\r\n\r\n1. A\r2. B\n\none\r\ntwo\r\n\r\n中\r文\r';
  const expected = 'Title\r\n=====\r\n\r\n1. A\r2. B\n\none two\r\n\r\n中文\r';
  assert.equal(text.normalizeForTranslation(input, true), expected);
  assert.equal(text.normalizeForTranslation(input, false), input);
  assert.equal(text.normalizeForTranslation('Wrapped\nsentence\n\n- Item\n- Next\n\n'.repeat(1000), true),
    'Wrapped sentence\n\n- Item\n- Next\n\n'.repeat(1000));
});

test('SSE completion, error and truncated transport are distinguished', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('data: {"type":"progress"}\n\n');
    await assert.rejects(api.translateStream({}, () => {}), /提前结束/);
    globalThis.fetch = async () => new Response('data: {"type":"error","message":"failed"}\n\n');
    await assert.rejects(api.translateStream({}, () => {}), /failed/);
    globalThis.fetch = async () => new Response('data: {"type":"error","message":"busy","code":"translation_busy"}\n\n');
    await assert.rejects(api.translateStream({}, () => {}), (error) => error instanceof api.GatewayError && error.code === 'translation_busy');
    globalThis.fetch = async () => Response.json({ error: { message: 'not loaded', code: 'model_not_ready' } }, { status: 503 });
    await assert.rejects(api.translateStream({}, () => {}), (error) => error.code === 'model_not_ready');
    globalThis.fetch = async () => new Response('data: {"type":"complete","translation":"完成"}\n\n');
    const events = [];
    await api.translateStream({}, (event) => events.push(event));
    assert.equal(events[0].translation, '完成');
    const controller = new AbortController();
    globalThis.fetch = async (_url, init) => { assert.equal(init.signal, controller.signal); throw new DOMException('Aborted', 'AbortError'); };
    await assert.rejects(api.translateStream({}, () => {}, controller.signal), { name: 'AbortError' });
  } finally { globalThis.fetch = originalFetch; }
});

test('history capacity can grow and trims oldest records atomically', async () => {
  await history.updateHistory({ clear: true });
  for (let i = 0; i < 60; i++) await history.updateHistory({ add: { id: String(i), createdAt: i } }, 50);
  let rows = await history.readHistory();
  assert.equal(rows.length, 50);
  await history.updateHistory({ trim: true }, 10);
  rows = await history.readHistory();
  assert.deepEqual(rows.map((row) => row.id), Array.from({ length: 10 }, (_, i) => String(59 - i)));
  await history.updateHistory({ clear: true });
});
