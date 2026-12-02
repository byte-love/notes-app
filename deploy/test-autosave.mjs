import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = fs.readFileSync(new URL('../src/main/resources/static/js/doc-edit.js', import.meta.url), 'utf8');

test('在途请求不会清掉更新的输入；保存失败后可以重试', async () => {
    const events = new Map();
    const node = {nodeType: 3, textContent: '初稿'};
    const body = {
        childNodes: [node], dataset: {save: '/test/body'},
        before() {}, getAttribute: () => 'true',
        addEventListener: (type, fn) => events.set(type, fn),
    };
    const calls = [];
    let timer;
    let settle;
    let retry;
    const document = {
        querySelector: selector => selector === '.doc .markdown' ? body : null,
        getElementById: () => null, addEventListener() {},
        createElement: () => ({
            setAttribute() {}, after() {},
            addEventListener: (_, handler) => { retry = handler; },
        }),
    };
    vm.runInNewContext(source, {
        document, window: {addEventListener() {}},
        setTimeout: fn => { timer = fn; return 1; }, clearTimeout() {},
        App: {saveBody: (_, markdown) => {
            calls.push(markdown.trim());
            return new Promise((resolve, reject) => { settle = {resolve, reject}; });
        }},
    });
    const type = text => { node.textContent = text; events.get('input')(); };
    type('第一稿');
    const first = timer();
    type('最后一字');
    await timer();
    settle.resolve();
    await Promise.resolve();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls, ['第一稿', '最后一字']);
    settle.reject(new Error('离线'));
    await first;
    const retried = retry();
    settle.resolve();
    await retried;
    await events.get('blur')();
    assert.deepEqual(calls, ['第一稿', '最后一字', '最后一字']);
});
