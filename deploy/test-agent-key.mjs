import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/main/resources/static/js/agent-key.js', import.meta.url), 'utf8');
function device(localKey, bound = false) {
    let state = {bound, revision:bound ? 'v1' : 'new', enabled:true};
    const calls = [], window = {};
    const storage = new Map(localKey ? [['agent-key:甲', localKey]] : []);
    vm.runInNewContext(source, {
        window, document:{querySelector:() => ({content:'甲'})}, App:{root:'/app',csrf:() => 'csrf'},
        localStorage:{getItem:k => storage.get(k),removeItem:k => storage.delete(k)},
        fetch:async (url, init) => {
            calls.push(init);
            assert.equal(url, '/app/api/agent/key');
            assert.equal(init.mode, 'same-origin');
            assert.equal(init.redirect, 'error');
            assert.equal(init.headers['X-Agent-Account'], encodeURIComponent('甲'));
            if (init.method !== 'GET') {
                assert.equal(init.headers['X-CSRF-TOKEN'], 'csrf');
                if (init.headers['X-Key-Revision'] !== state.revision)
                    return {ok:false,json:async () => ({error:'冲突'})};
                state = {bound:init.method==='POST',revision:'v2',enabled:true};
            }
            return {ok:true,json:async () => ({...state})};
        },
    });
    return {key:window.AgentKey, storage, calls, replace:next => { state = {...state, ...next}; }};
}

test('旧 Key 仍可用于本机，只有主动点击才迁移，成功后删除本机副本',async () => {
    const {key,storage,calls} = device('legacy');
    await key.refresh();
    assert.ok(key.legacy());
    assert.equal((await key.headers())['X-Agent-Key'],'legacy');
    assert.ok(calls.every(c => c.method==='GET' && !c.body && !c.headers['X-Agent-Key']));
    await key.bind('');
    assert.equal(calls.at(-1).body,'legacy');
    assert.equal(storage.size,0);
    assert.ok(key.available());
    assert.ok(!('X-Agent-Key' in await key.headers()));
});

test('手机登录即用账号绑定，不在浏览器保存替换后的 Key',async () => {
    const {key,storage,calls} = device(null,true);
    await key.refresh();
    assert.ok(key.available());
    assert.ok(!('X-Agent-Key' in await key.headers()));
    await key.bind('replacement');
    assert.equal(calls.at(-1).headers['X-Key-Revision'],'v1');
    assert.equal(storage.size,0);
    await key.clear();
    assert.equal(calls.at(-1).method,'DELETE');
    await assert.rejects(key.headers(),/绑定/);
});

test('设备间冲突不覆盖其他绑定或清除旧副本，解绑后旧密钥不能自行恢复',async () => {
    const {key,storage,replace} = device('legacy');
    await key.refresh();
    replace({bound:true, revision:'other'});
    await assert.rejects(key.bind(''),/冲突/);
    assert.equal(storage.size,1);
    assert.ok(!('X-Agent-Key' in await key.headers()));
    replace({bound:false, revision:'deleted'});
    await key.refresh();
    assert.ok(!key.available());
    await assert.rejects(key.headers(),/绑定/);
});
