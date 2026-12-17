import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/main/resources/static/js/note-check.js', import.meta.url), 'utf8');
const sample = (title = '前一篇') => ({
    target: {title:'当前', key:'n1-2', path:'/a', text:'原文'},
    choices: [{key:'n2-3', title, path:'/b', text:'对照'}],
});
const response = data => ({ok:true, json:async () => data});
const flush = () => new Promise(resolve => setImmediate(resolve));

// In-memory stand-ins keep the order of network completions under each test's control.
class Element {
    children = [];
    dataset = {};
    classList = {add() {}};
    value = '';
    hidden = false;
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    all() { return [this, ...this.children.flatMap(n => n.all())]; }
    querySelectorAll(q) { return this.all().filter(n => q === 'input:checked' && n.checked); }
    setAttribute() {}
    scrollIntoView() {}
    remove() { this.removed = true; }
    showModal() { this.open = true; }
    close() { this.open = false; }
}

function load() {
    const elements = new Map(), jobs = new Map(), calls = [], storage = new Map();
    const get = q => {
        if (!elements.has(q)) elements.set(q, new Element());
        return elements.get(q);
    };
    get('#note-check').querySelector = get;
    get('[data-note-slug]').dataset = {noteSlug:'note', noteTitle:'当前'};
    get('meta[name="user-name"]').content = 'test';
    get('#nc-report').hidden = true;
    let onSave, seq = 0, now = 100000;
    const document = {
        body:new Element(), querySelector:q => q.startsWith('.doc-head') ? null : get(q),
        createElement:() => new Element(),
        addEventListener(type, cb) { if (type === 'note-saved') onSave = cb; },
    };
    vm.runInNewContext(source, {
        document, Date:{now:() => now}, App:{root:'/app', csrf:() => ''}, AgentKey:{headers:async () => ({'X-Agent-Account':'test'})},
        sessionStorage:{setItem:(k,v) => storage.set(k,v), getItem:k => storage.get(k), removeItem:k => storage.delete(k)},
        setTimeout(fn) { jobs.set(++seq, fn); return seq; },
        clearTimeout:id => jobs.delete(id),
        fetch:(url, init) => new Promise(resolve => calls.push({url, body:JSON.parse(init.body), headers:init.headers, resolve})),
    });
    const card = () => document.body.children.find(n => !n.removed);
    return {
        calls, get, card, storage,
        edit:(previous, body, offset = 0) => onSave({detail:{previous, body, offset}}),
        pending:() => jobs.size,
        advance:ms => { now += ms; },
        save:(offset, slug) => onSave({detail:{offset, slug}}),
        run() {
            assert.equal(jobs.size, 1);
            const [id, fn] = [...jobs][0];
            jobs.delete(id);
            return fn();
        },
        click:label => card().all().find(n => n.textContent === label).onclick(),
    };
}

test('回车、空格、排版、分散的错别字均静默，主动检查仍可查找', async () => {
    const c = load(), text = '正文里的知识点'.repeat(100);
    c.edit(text, '## **正文**\n\n' + text.slice(2) + '  ');
    c.edit(text, '改' + text.slice(1,-1) + '字');
    assert.equal(c.pending(), 0);
    assert.equal(c.storage.size, 0);
    c.get('.check-open').onclick();
    assert.equal(c.calls.length, 1);
    assert.ok(!('X-Agent-Key' in c.calls[0].headers));
});

test('多次小段输入累计触发，连续编辑只提示一次，停手一分钟后重新判断', async () => {
    const c = load(), line = '一二三四五六七八九十';
    c.edit('',line);
    assert.equal(c.pending(), 0);
    c.edit(line,line.repeat(2),10);
    assert.equal(c.pending(), 1);
    assert.ok(![...c.storage.values()][0].includes(line));
    const pending = c.run();
    c.calls[0].resolve(response(sample()));
    await pending;
    assert.ok(c.card());
    c.click('×');
    c.advance(50000);
    c.edit(line.repeat(2),line.repeat(6));
    c.advance(11000);
    c.edit(line.repeat(6),line.repeat(9));
    assert.equal(c.pending(), 0);
    c.advance(60000);
    c.edit(line.repeat(9),'甲'.repeat(20) + line.repeat(7));
    assert.equal(c.pending(), 1);
});

test('撤回大段编辑会取消提醒，过期请求不能恢复卡片', async () => {
    const c = load(), extra = '补充'.repeat(20);
    c.edit('原文','原文'+extra);
    const pending = c.run();
    c.edit('原文'+extra,'原文');
    c.calls[0].resolve(response(sample()));
    await pending;
    assert.equal(c.card(), undefined);
    assert.equal(c.pending(), 0);
    assert.equal(c.storage.size, 0);
});

test('连续保存只查最后一次，不带密钥，确认后只发一次', async () => {
    const c = load();
    c.save(5);
    c.save(16);
    const pending = c.run();
    assert.deepEqual(c.calls[0].body, {savedOffset:16});
    assert.ok(!('X-Agent-Key' in c.calls[0].headers));
    c.calls[0].resolve(response(sample()));
    await pending;
    assert.equal(c.storage.size, 0);
    c.click('查看摘录');
    assert.equal(c.calls.length, 1);
    c.get('.nc-go').onclick();
    c.get('.nc-go').onclick();
    await flush();
    assert.equal(c.calls.length, 2);
    assert.equal(c.calls[1].headers['X-Agent-Account'], 'test');
    assert.ok(!('X-Agent-Key' in c.calls[1].headers));
    assert.deepEqual(c.calls[1].body, {savedOffset:16, selected:['n2-3'], revision:'n1-2'});
    c.calls[1].resolve(response({compared:1, findings:[]}));
    await flush();
    c.click('查看结果');
    assert.equal(c.calls.length, 2);
});

test('旧查询晚到不能覆盖新提醒，没有相关笔记不打扰', async () => {
    const c = load();
    c.save(1);
    const old = c.run();
    c.save(2);
    const fresh = c.run();
    c.calls[1].resolve(response(sample('新结果')));
    await fresh;
    c.calls[0].resolve(response(sample()));
    await old;
    assert.ok(c.card().all().some(n => n.textContent.includes('新结果')));
    c.save(3);
    const empty = c.run();
    c.calls[2].resolve(response({...sample(), choices:[]}));
    await empty;
    assert.equal(c.card(), undefined);
});

test('预览后又保存，旧窗口不能继续提交核对', async () => {
    const c = load();
    c.save(1);
    const pending = c.run();
    c.calls[0].resolve(response(sample()));
    await pending;
    c.click('查看摘录');
    c.save(2);
    assert.ok(c.get('.nc-go').disabled);
    c.get('.nc-go').onclick();
    assert.equal(c.calls.length, 1);
});

test('手动查找期间修改同一篇笔记，过期的响应不能重新启用提交', async () => {
    const c = load();
    c.get('.check-open').onclick();
    c.save(1);
    c.calls[0].resolve(response(sample()));
    await flush();
    assert.ok(c.get('.nc-go').disabled);
    assert.equal(c.get('[role=alert]').hidden, false);
});

test('其他笔记的保存不打断当前手动查找', async () => {
    const c = load();
    c.get('.check-open').onclick();
    c.save(0, 'other');
    c.calls[0].resolve(response(sample()));
    await flush();
    assert.equal(c.get('.nc-go').disabled, false);
    assert.equal(c.get('[role=alert]').hidden, true);
});

test('服务端返回版本变化时保留提醒，重新查找不自动调用模型', async () => {
    const c = load();
    c.save(3);
    const first = c.run();
    c.calls[0].resolve(response(sample()));
    await first;
    c.click('用 AI 核对');
    await flush();
    c.calls[1].resolve({ok:false, status:409, json:async () => ({message:'资料已变化'})});
    await flush();
    assert.equal(c.get('[role=alert]').hidden, false);
    assert.ok(c.get('.nc-go').disabled);
    const fresh = c.run();
    assert.deepEqual(c.calls[2].body, {savedOffset:3});
    c.calls[2].resolve(response(sample('更新后的资料')));
    await fresh;
    assert.ok(c.card().all().some(n => n.textContent.includes('更新后的资料')));
});

test('按来源归组并保留同名笔记的独立链接，首条展开，重新查看不再调用 AI', async () => {
    const c = load();
    c.save(0);
    const pending = c.run(), data = sample('同名笔记');
    data.choices.push({...data.choices[0],key:'n3-2',path:'/c'});
    c.calls[0].resolve(response(data));
    await pending;
    c.click('用 AI 核对');
    await flush();
    const findings = [0,1,0].map((id,i) => ({
        status:'outdated', topic:'差异'+i, reason:'要核对', suggestion:'改写',
        original:{...data.target,quote:'当前原文'}, other:{...data.choices[id],quote:'对照'+i},date:'2026-12-11'
    }));
    c.calls[1].resolve(response({compared:2,findings}));
    await flush();
    const groups = () => c.get('#nc-report').children.filter(e => e.className === 'nc-group');
    const rows = group => group.children.filter(e => e.className === 'nc-finding');
    const sources = row => row.all().filter(e => e.className === 'nc-source').map(e => e.href);
    assert.deepEqual(groups().map(g => rows(g).length),[2,1]);
    assert.deepEqual(groups().flatMap(g => rows(g).map(r => r.open)),[true,false,false]);
    assert.deepEqual(sources(rows(groups()[0])[1]),['/app/a','/app/b']);
    assert.deepEqual(sources(rows(groups()[1])[0]),['/app/a','/app/c']);
    c.get('.nc-go').onclick();
    c.click('查看结果');
    assert.equal(groups().length,2);
    assert.equal(c.calls.length,2);
});
