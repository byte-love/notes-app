// 访客、练习页和登录后的助手共用同一套图片降级逻辑。
(() => {
    const requested = new WeakMap();
    const tabIcon = App.root + '/img/assistant-looks/whale-tab.png?v=2';
    // 图片目录整体不可用时，入口仍可见、可点击。
    const whale = 'data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
        '<path fill="#367bd8" d="M5 36a20 20 0 0 1 39-6q5 0 6-5-8-2-8-12 9 0 12 7 3-6 10-6 0 10-9 12Q52 55 26 55 5 55 5 36Z"/>' +
        '<circle cx="17" cy="33" r="3" fill="white"/><path d="M8 43q9 5 17-1" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round"/></svg>'
    );
    function setAssistantImage(img, src) {
        if (!src) {
            requested.delete(img);
            img.onerror = null;
            img.removeAttribute('src');
            return;
        }
        // 展开面板、切换网络等会重复渲染，不要把已成功的备用图换回坏地址。
        if (requested.get(img) === src) return;
        requested.set(img, src);
        const fallback = [tabIcon, whale];
        if (/-idle\.webp(?:\?|$)/.test(src)) fallback.unshift(src.replace('-idle.webp', '-still.webp'));
        img.onerror = () => {
            const next = fallback.shift();
            if (!fallback.length) img.onerror = null;
            img.src = next;
        };
        if (img.getAttribute('src') !== src) img.src = src;
        // 模板图片可能在 defer 脚本执行前就已报错。
        else if (img.complete && !img.naturalWidth) img.onerror();
    }
    window.setAssistantImage = setAssistantImage;
    document.querySelectorAll('img[data-assistant-image]').forEach(img => setAssistantImage(img, img.getAttribute('src')));
})();

// 访客名字只暂存在当前标签页，登录后从账号读取。
(() => {
    const user = document.querySelector('meta[name="user-name"]')?.content;
    const guestKey = 'notes.assistant.guest-name';
    const legacyKey = 'notes.assistant.name.' + user;
    const pendingKey = 'notes.assistant.pending-name.' + user;
    let name = '';
    let candidate = '';
    try {
        const guest = sessionStorage.getItem(guestKey) || '';
        if (user) {
            if (guest) {
                sessionStorage.setItem(pendingKey, guest);
                sessionStorage.removeItem(guestKey);
            }
            candidate = localStorage.getItem(legacyKey) || sessionStorage.getItem(pendingKey) || '';
        } else {
            name = guest;
        }
    } catch { /* 禁用浏览器存储也能使用账号昵称。 */ }

    const endpoint = App.root + '/api/agent/name';
    async function readProfile(response) {
        if (!response.ok) throw new Error('请求失败');
        const profile = await response.json();
        if (profile.account !== user) throw new Error('登录账号已变更');
        return profile.name || '';
    }
    async function save(value, onlyIfMissing) {
        if (!user) {
            try { sessionStorage.setItem(guestKey, value); } catch { /* 本页仍可使用。 */ }
            return value;
        }
        return readProfile(await App.post(endpoint, {account:user, name:value, onlyIfMissing}));
    }

    let syncing;
    function sync() {
        if (!user) return Promise.resolve(name);
        if (!syncing) syncing = (async () => {
            if (candidate) {
                // 多台旧设备同时迁移时，保留账号中最先保存的名字。
                name = await save(candidate, true);
                candidate = '';
                try {
                    sessionStorage.removeItem(pendingKey);
                    localStorage.removeItem(legacyKey);
                } catch { /* 服务端已经保存。 */ }
            } else {
                name = await readProfile(await fetch(endpoint, {cache:'no-store'}));
            }
            return name;
        })().finally(() => { syncing = null; });
        return syncing;
    }
    if (candidate) sync().catch(() => {}); // 首次打开助手时会重试。

    let pending;
    function ask() {
        if (pending) return pending;
        const dialog = document.querySelector('#assistant-name-template').content.firstElementChild.cloneNode(true);
        document.body.append(dialog);
        const input = dialog.querySelector('input');
        const error = dialog.querySelector('[data-name-error]');
        if (name) dialog.querySelector('h2').textContent = '修改助手名字';
        input.value = name;
        let choice = '';
        let saving = false;
        async function confirm(value) {
            if (saving) return;
            saving = true;
            for (const el of dialog.querySelector('form').elements) el.disabled = true;
            try {
                choice = await save(value, !name);
                name = choice;
                dialog.close();
            } catch {
                error.textContent = '名字未保存。请检查网络和登录状态，再试一次。';
                error.hidden = false;
                for (const el of dialog.querySelector('form').elements) el.disabled = false;
                input.focus();
            } finally {
                saving = false;
            }
        }
        dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
        dialog.querySelector('form').addEventListener('submit', event => {
            event.preventDefault();
            const value = input.value.trim();
            if (!value) {
                input.setCustomValidity('请输入名字，或选用「笔记助手」。');
                input.reportValidity();
                return;
            }
            confirm(value);
        });
        input.addEventListener('input', () => input.setCustomValidity(''));
        dialog.querySelector('[data-default]').onclick = () => confirm('笔记助手');
        dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
        pending = new Promise(resolve => dialog.addEventListener('close', () => {
            dialog.remove();
            pending = null;
            resolve(choice);
        }, {once:true}));
        dialog.showModal();
        input.select();
        return pending;
    }

    async function open() {
        try {
            return await sync() || await ask();
        } catch {
            window.alert('暂时无法读取账号中的助手名字。请检查网络和登录状态，再打开助手。');
            return '';
        }
    }
    window.AssistantName = {get: () => name, sync, open, ask};

    const guest = document.querySelector('.guest-assistant');
    if (!guest) return;
    const fab = guest.querySelector('.ai-fab');
    const login = guest.querySelector('#guest-assistant-login');
    function render() {
        if (name) fab.setAttribute('aria-label', '和' + name + '聊聊');
        login.querySelector('h2').textContent = '和' + name + '聊聊';
    }
    window.Float.attach(fab, 'guest-assistant');
    if (name) render();
    fab.onclick = async () => {
        if (!name && !await ask()) return;
        render();
        login.showModal();
    };
    login.querySelector('[data-rename]').onclick = async () => {
        login.close();
        await ask();
        render();
        login.showModal();
    };
})();
