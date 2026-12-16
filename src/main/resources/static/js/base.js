// 页面通用小工具。以前这几段在 7 个 js 里各写一遍（读 CSRF、拼 urlencoded POST、转义 &<>），
// 改一处容易漏，所以收到这里，其它文件用 App.csrf() / App.post() / App.esc()。
// 由 layout.html 在其它延迟执行的脚本之前加载。
window.App = (() => {
    const root = (document.querySelector('meta[name="app-root"]')?.content
        ?? document.querySelector('meta[name="csrf-endpoint"]')?.content.replace(/csrf$/, '')
        ?? '/').replace(/\/$/, '');
    // 页面里的 token 会随会话换新（csrf.js 会改写 <meta>），所以每次提交时现读，别在加载时缓存
    const csrf = () => {
        const meta = document.querySelector('meta[name="_csrf"]');
        return meta ? meta.getAttribute('content') : '';
    };

    // 从 /csrf 换一份新 token，写回 meta 和页面里所有表单
    const refreshCsrf = async () => {
        const endpointMeta = document.querySelector('meta[name="csrf-endpoint"]');
        if (!endpointMeta) return '';
        try {
            const res = await fetch(endpointMeta.getAttribute('content'),
                { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) return '';
            const data = await res.json();
            const token = (data && data.token) || '';
            if (!token) return '';
            document.querySelectorAll('meta[name="_csrf"]').forEach((m) => m.setAttribute('content', token));
            document.querySelectorAll('input[name="_csrf"]').forEach((i) => {
                i.value = token;
            });
            return token;
        } catch (e) {
            return '';
        }
    };

    // 表单式 POST：自动带 _csrf、same-origin、urlencoded。
    // 进程重启 / 会话过期之后页面里那份 token 就作废，第一次提交会被拦成 403；
    // 这里换一份新的重试一次，用户不用刷新、也不用重写一遍。
    // 注意头是合并不是替换：调用方传 headers（比如 X-Requested-With）时，
    // 不能把 content-type 顶掉，否则 body 变成 text/plain，服务端读不到 _csrf，直接 403。
    const post = async (url, data, init) => {
        const send = (token) => {
            const extra = init || {};
            const base = {
                method: 'POST',
                credentials: 'same-origin',
                body: new URLSearchParams(Object.assign({ _csrf: token }, data || {})).toString(),
            };
            return fetch(url, Object.assign({}, base, extra, {
                headers: Object.assign(
                    { 'content-type': 'application/x-www-form-urlencoded' },
                    extra.headers || {},
                ),
            }));
        };

        let res = await send(csrf());
        if (res.status === 403) {
            const fresh = await refreshCsrf();
            if (fresh) res = await send(fresh);
        }
        return res;
    };

    const saveBody = async (url, body, previous = document.querySelector('#raw-body')?.content.textContent || '') => {
        const res = await post(url, { body }, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
        if (res.status !== 204) throw new Error('正文保存失败');
        let offset = 0;
        while (offset < body.length && body[offset] === previous[offset]) offset++;
        document.dispatchEvent(new CustomEvent('note-saved', {detail:{offset, previous, body}}));
    };

    const esc = (value) => String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    function waitProgress(initial, waitingText, began = Date.now()) {
        const element = document.createElement('div');
        element.className = 'wait-progress';
        const header = document.createElement('div');
        header.className = 'wait-progress-head';
        const stage = document.createElement('strong');
        stage.setAttribute('role', 'status');
        stage.textContent = initial;
        const elapsed = document.createElement('span');
        elapsed.setAttribute('role', 'timer');
        header.append(stage, elapsed);
        const bar = document.createElement('progress');
        bar.setAttribute('aria-label', '识别进行中');
        const hint = document.createElement('p');
        hint.className = 'wait-progress-hint';
        hint.hidden = true;
        hint.textContent = waitingText;
        element.append(header, bar, hint);
        const started = performance.now() - Math.max(0, Date.now() - began);
        const tick = () => {
            const seconds = Math.floor((performance.now() - started) / 1000);
            const minutes = Math.floor(seconds / 60);
            elapsed.textContent = '已用时 ' + (minutes ? minutes + ' 分 ' : '') + seconds % 60 + ' 秒';
            hint.hidden = seconds < 12;
        };
        tick();
        const timer = setInterval(tick, 1000);
        return {element, setStage: value => { stage.textContent = value; }, stop: () => clearInterval(timer)};
    }

    function photoRequestId() {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 15) | 64;
        bytes[8] = (bytes[8] & 63) | 128;
        const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
        return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
    }

    async function photoJob({url, headers, payload, task, signal, stage, partial, save}) {
        const pause = ms => new Promise((resolve, reject) => {
            signal.throwIfAborted();
            const abort = () => { clearTimeout(timer); reject(signal.reason); };
            const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
            signal.addEventListener('abort', abort, {once:true});
        });
        let failures = 0;
        async function read(path, options) {
            while (true) {
                try {
                    const response = await fetch(path, {...options, signal, cache:'no-store'});
                    if (response.redirected || [401, 403].includes(response.status)) {
                        throw Object.assign(new Error('登录状态已变化，请重新登录后继续识别。'), {paused:true, stopRetry:true});
                    }
                    if (!response.ok && response.status !== 429 && response.status < 500 && response.status !== 408) {
                        const error = await response.json().catch(() => ({}));
                        throw Object.assign(new Error(error.errorMessage || error.message || error.error || '图片任务已结束，可用原照片重试。'), {stopRetry:true});
                    }
                    if (!response.ok) throw new Error('连接暂不稳定');
                    const data = await response.json();
                    if (failures) stage('连接已恢复，正在读取识别结果…');
                    failures = 0;
                    return data;
                } catch (error) {
                    if (signal.aborted || error.stopRetry) throw error;
                    if (++failures > 4) throw Object.assign(new Error('暂时无法连接。恢复网络后可以继续识别。'), {paused:true});
                    stage('连接不稳定，正在自动重试…');
                    await pause(Math.min(4000, 500 * 2 ** failures));
                }
            }
        }
        if (!task.jobId) {
            const data = await read(url + '?progressive=true&requestId=' + encodeURIComponent(task.requestId), {
                method:'POST', credentials:'same-origin', headers, body:JSON.stringify(payload)
            });
            if (!data.jobId) return data;
            task.jobId = data.jobId;
            save();
        }
        stage('正在识别图片…');
        while (true) {
            await pause(1100);
            const data = await read(url + '/' + encodeURIComponent(task.jobId), {credentials:'same-origin'});
            if (!data.pending) return data;
            if (data.partial) partial(data.partial);
            else if (data.status) stage(data.status);
        }
    }

    return { root, csrf, post, saveBody, refreshCsrf, esc, waitProgress, photoJob, photoRequestId };
})();

// 仍由浏览器负责跳转、历史与打开新标签，只提示当前窗口已经收到点击。
(() => {
    let pending;
    let timer;
    const clear = () => {
        clearTimeout(timer);
        pending?.classList.remove('nav-pending');
        pending = null;
        document.documentElement.classList.remove('nav-opening');
    };
    window.addEventListener('click', e => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const link = e.target.closest?.('a[href]');
        if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
        if (link.origin !== location.origin || !/^https?:$/.test(link.protocol)) return;
        if (link.pathname === location.pathname && link.search === location.search && link.href.includes('#')) return;
        clear();
        pending = link;
        link.classList.add('nav-pending');
        document.documentElement.classList.add('nav-opening');
        timer = setTimeout(clear, 8000);
    });
    // 后退缓存、取消跳转、未保存编辑的离开确认框。
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', clear);
    window.addEventListener('focus', clear);
    window.addEventListener('keydown', e => { if (e.key === 'Escape') clear(); });
})();
