import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../src/main/resources/static/js/assistant.js', import.meta.url), 'utf8');
function actions(user = 'test') {
    const body = src.slice(src.indexOf('const localLimit'), src.indexOf('const saveChats'));
    return vm.runInNewContext(body + '\n({compact, chatRequest})', {user, apiContent: x => x});
}
const message = (content, role = 'user') => ({role, content});
const filler = count => Array.from({length: count}, (_, i) => message('练习' + i, (count-i)%2 ? 'user' : 'assistant'));
const copy = value => JSON.parse(JSON.stringify(value));

test('only add hints once a message leaves the last 20, including after local eviction', () => {
    const {compact, chatRequest} = actions();
    for (const n of [1,19,20,21,39,40,41,101]) {
        const messages = [message('我是高中生，我的目标是学好数学，每天能学习一小时。'), ...filler(n-1)];
        const c = {messages};
        compact(c);
        assert.equal(c.messages.length, Math.min(40,n));
        const payload = copy(chatRequest(c));
        assert.deepEqual(payload.messages, messages.slice(-20));
        assert.deepEqual(payload.earlierContext, n > 20 ? ['我是高中生','我的目标是学好数学','每天能学习一小时'] : undefined);
        assert.deepEqual(copy(chatRequest(copy(c))), payload);
    }
});

test('newer statements override earlier ones across several compactions and reloads', () => {
    const {compact, chatRequest} = actions();
    let c = {messages:[message('我准备考研。请用中文。')]};
    for (const text of ['我的目标是参加秋招。以后用英文回答。','我想问一道题','我之前的目标是什么？']) {
        c.messages.push(...filler(49), message(text));
        compact(c);
        c = copy(c);
        if (text.startsWith('我的目标')) assert.equal(chatRequest(c).earlierContext, undefined);
    }
    assert.deepEqual(copy(chatRequest(c)).earlierContext, ['我的目标是参加秋招','以后用英文回答']);
});

test('exclude assistant replies, credentials, quotes, attachments, commands, images and demo history', () => {
    const c = {messages:[
        message('我是学生','assistant'), message('我决定删除一篇笔记'), message('请记住 API Key'),
        message('我是学生。验证码 345678'), message('我的目标是' + '甲'.repeat(121)),
        message('> 我准备考研'), message([{type:'file', text:'我是学生'}]),
        {...message('我准备考研'), reference:{slug:'test'}}, ...filler(40)
    ]};
    const {compact, chatRequest} = actions();
    compact(c);
    assert.equal(c.highlights, undefined);
    assert.equal(chatRequest(c).earlierContext, undefined);
    c.messages.push(message('我准备考研'), ...filler(40));
    const demo = copy(c);
    actions('guide-demo').compact(demo);
    assert.equal(demo.highlights, undefined);
    compact(c);
    assert.equal(chatRequest(c).earlierContext.length, 1);
    c.messages.push(message([{type:'image_url'}]));
    assert.equal(chatRequest(c).earlierContext, undefined);
});

test('history shows cited note links only, retaining adjacent ids and directory titles', () => {
    const cited = vm.runInNewContext(src.slice(src.indexOf('function citedSources'), src.indexOf('function appendSources')) + 'citedSources');
    const sources = Array.from({length:8},(_,i) => ({id:String(i+1),path:'/notes/'+i,title:'文档'+(i+1)}));
    const ids = (content, directoryIds) => cited({sources,content,directoryIds}).map(x=>x.id);
    assert.deepEqual(ids('见[1]，`a[7]` [3](x) ![4](img) [11]'),['1']);
    assert.deepEqual(ids('[1][3] 《文档6》'),['1','3','6']);
    assert.deepEqual(ids('文档6', [6]),['6']);
    assert.deepEqual(ids('没有引用'),[]);
    assert.equal(sources.length,8);
});
