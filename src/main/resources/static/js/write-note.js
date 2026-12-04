(() => {
    const form = document.getElementById('note-writer');
    const fields = form.elements;
    const key = 'notes:pending-manual-draft';
    if (new URLSearchParams(location.search).get('resume') === 'true' && !form.querySelector('[data-auth]')) {
        try {
            const draft = JSON.parse(sessionStorage.getItem(key));
            if (draft) {
                for (const name of ['kind', 'title', 'body']) fields.namedItem(name).value = draft[name];
                sessionStorage.removeItem(key);
            }
        } catch { /* The editor is still usable when tab storage is unavailable. */ }
    }
    form.addEventListener('submit', event => {
        const auth = event.submitter?.dataset.auth || form.querySelector('[data-auth]')?.dataset.auth;
        if (!auth) return;
        event.preventDefault();
        try {
            sessionStorage.setItem(key, JSON.stringify({kind: fields.kind.value, title: fields.title.value, body: fields.body.value}));
            location.assign(auth);
        } catch {
            document.getElementById('draft-status').textContent = '浏览器无法暂存草稿，请复制正文后再登录。';
        }
    });
    form.querySelectorAll('[data-auth]').forEach(button => { button.disabled = false; });
})();
