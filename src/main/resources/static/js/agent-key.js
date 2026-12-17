// 账号绑定只向客户端返回状态。旧版 Key 由用户主动迁移，不在登录时上传。
window.AgentKey = (() => {
    const user = document.querySelector('meta[name="user-name"]')?.content;
    const slot = 'agent-key:' + user;
    const endpoint = App.root + '/api/agent/key';
    const account = {'X-Agent-Account': encodeURIComponent(user)};
    let state, sequence = 0;
    function local() {
        try { return localStorage.getItem(slot) || ''; } catch { return ''; }
    }
    function removeLocal() {
        try { localStorage.removeItem(slot); } catch { return false; }
        return true;
    }
    const legacy = () => state?.revision === 'new' && !!local();
    const available = () => !!state?.bound || legacy();
    async function request(method, body) {
        const id = ++sequence;
        const headers = {...account};
        if (method !== 'GET') {
            headers['X-CSRF-TOKEN'] = App.csrf();
            headers['X-Key-Revision'] = state.revision;
            if (body) headers['Content-Type'] = 'text/plain;charset=UTF-8';
        }
        const res = await fetch(endpoint, {method, headers, body, cache:'no-store', redirect:'error', mode:'same-origin'});
        const data = await res.json().catch(() => null);
        if (!res.ok || typeof data?.bound !== 'boolean' || !data.revision) {
            throw new Error(data?.error || '无法确认账号绑定，请刷新页面后重试。');
        }
        if (id === sequence) state = data;
        return data;
    }
    let pendingWrite;
    const refresh = () => pendingWrite || request('GET');
    async function write(method, body) {
        if (pendingWrite) throw new Error('请等待当前操作完成。');
        pendingWrite = request(method, body);
        try { return await pendingWrite; }
        finally { pendingWrite = null; }
    }
    async function bind(value) {
        const previous = local();
        const migrated = value || (legacy() && previous);
        if (!migrated) throw new Error('请先输入 Key。');
        await write('POST', migrated);
        // 只有写入成功且本机内容未被另一个标签页改动，才移除旧副本。
        if (previous && local() === previous && !removeLocal()) throw new Error('已绑定，浏览器未能清除本机副本。');
    }
    async function clear() {
        if (state.bound) await write('DELETE');
        else if (legacy() && !removeLocal()) throw new Error('浏览器无法清除本机 Key。');
    }
    async function headers() {
        if (!state || !available() || legacy()) await refresh();
        if (!available()) throw new Error('请先在笔记助手的钥匙图标里绑定 DeepSeek API Key。');
        return legacy() ? {...account, 'X-Agent-Key':local()} : {...account};
    }
    return {refresh, available, legacy, headers, bind, clear, get state() { return state; }};
})();
