(() => {
    const form = document.getElementById('note-writer');
    const fields = form.elements;
    const draftKey = 'notes:pending-manual-draft';
    const draftFields = ['kind', 'title', 'body', 'supplementTitle', 'supplementBody'];
    const card = form.querySelector('.writer-card');
    const params = new URLSearchParams(location.search);
    if (params.get('resume') === 'true' && !form.querySelector('[data-auth]')) {
        try {
            const draft = JSON.parse(sessionStorage.getItem(draftKey));
            if (draft) {
                if (draft.kind && fields.kind.value !== draft.kind) {
                    params.set('kind', draft.kind);
                    location.replace(location.pathname + '?' + params);
                    return;
                }
                for (const name of draftFields) fields[name].value = draft[name] || '';
                if (draft.supplementBody || draft.supplementTitle) card.open = true;
                sessionStorage.removeItem(draftKey);
            }
        } catch { /* Tab storage is optional. */ }
    }

    let uploading = false;
    form.addEventListener('submit', event => {
        if (uploading) { event.preventDefault(); return; }
        const auth = event.submitter?.dataset.auth || form.querySelector('[data-auth]')?.dataset.auth;
        if (!auth) {
            if (fields.supplementTitle.value.trim() && !fields.supplementBody.value.trim()) {
                event.preventDefault();
                card.open = true;
                fields.supplementBody.setCustomValidity('请填写卡片内容。');
                fields.supplementBody.reportValidity();
                fields.supplementBody.setCustomValidity('');
            }
            return;
        }
        event.preventDefault();
        try {
            const draft = Object.fromEntries(draftFields.map(name => [name, fields[name].value]));
            sessionStorage.setItem(draftKey, JSON.stringify(draft));
            location.assign(auth);
        } catch {
            document.getElementById('draft-status').textContent = '浏览器无法暂存草稿，请复制内容后再登录。';
        }
    });
    form.querySelectorAll('[data-auth]').forEach(button => { button.disabled = false; });

    const button = document.getElementById('writer-image');
    if (!button) return;
    const picker = document.getElementById('writer-files');
    const body = fields.body;
    const status = document.getElementById('image-status');
    const gallery = document.getElementById('writer-images');
    function showImages() {
        const paths = [...body.value.matchAll(/!\[[^\]]*\]\(([^)\s]+\/media\/notes\/[\da-f]{32}\.(?:png|jpe?g|gif|webp))\)/gi)];
        gallery.replaceChildren();
        for (const match of paths) {
            const url = new URL(match[1], location.href);
            if (url.origin !== location.origin) continue;
            const image = document.createElement('img');
            image.alt = '正文配图';
            image.src = url.href;
            gallery.append(image);
        }
    }
    async function upload(files) {
        if (uploading || !files.length) return;
        uploading = true;
        button.disabled = body.readOnly = form.querySelector('.writer-save').disabled = true;
        let start = body.selectionStart;
        let end = body.selectionEnd;
        const errors = [];
        status.textContent = '正在上传图片…';
        try {
            for (const file of files) {
                try {
                    const ext = {'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'}[file.type];
                    if (!ext || file.size > 8 * 1024 * 1024) throw new Error('请选择 8 MB 以内的 PNG、JPEG、WebP 或 GIF 图片。');
                    const data = new FormData();
                    data.append('file', file, 'note.' + ext);
                    const res = await fetch(form.dataset.upload, {method:'POST', headers:{'X-CSRF-TOKEN':fields._csrf.value}, body:data});
                    if (!res.ok) throw new Error('图片上传失败，请重试。');
                    const {url} = await res.json();
                    if (!url) throw new Error('未收到图片地址，请重试。');
                    const mark = '\n![配图](' + url + ')\n';
                    body.setRangeText(mark, start, end, 'end');
                    start = end = body.selectionEnd;
                } catch (error) {
                    errors.push(error.message);
                }
            }
            showImages();
        } finally {
            button.disabled = body.readOnly = form.querySelector('.writer-save').disabled = uploading = false;
            picker.value = '';
            status.textContent = errors.length ? errors.join(' ') : '图片已插入正文。';
        }
    }
    button.addEventListener('click', () => picker.click());
    picker.addEventListener('change', () => upload([...picker.files]));
    body.addEventListener('paste', event => {
        const files = [...(event.clipboardData?.files || [])];
        if (files.length) { event.preventDefault(); upload(files); }
    });
    body.addEventListener('input', showImages);
    showImages();
})();
