(() => {
    const nav = document.querySelector('.lib-nav');
    if (!nav) return;
    const quick = nav.querySelector('.lib-quick');
    const tools = document.querySelector('.site-header .header-tools');
    const desktop = matchMedia('(min-width: 821px) and (min-height: 745px)');
    const place = () => {
        if (desktop.matches && tools) tools.before(quick);
        else nav.prepend(quick);
    };
    place();
    desktop.addEventListener('change', place);
    const strip = nav.querySelector('.lib-strip');
    const areas = nav.querySelector('#lib-areas .lib-grid');
    for (const link of strip.children) areas.append(link.cloneNode(true));
    // 一整行放不下就切换为完整菜单，不留下半截按钮。
    const domains = nav.querySelector('.lib-domains');
    const domainFold = domains.querySelector('.lib-fold');
    const measure = () => {
        if (domains.classList.contains('is-folded')) {
            domains.classList.remove('use-menu');
            return;
        }
        const gap = parseFloat(getComputedStyle(domains).columnGap);
        domains.classList.toggle('use-menu', strip.scrollWidth + domainFold.offsetWidth + gap > nav.clientWidth);
    };
    const userName = document.querySelector('meta[name="user-name"]')?.content;
    for (const button of nav.querySelectorAll('.lib-fold')) {
        const row = button.parentElement;
        const key = 'library-fold:' + userName + ':' + button.getAttribute('aria-controls');
        const apply = folded => {
            row.classList.toggle('is-folded', folded);
            button.setAttribute('aria-expanded', String(!folded));
            const action = (folded ? '展开' : '收起') + button.dataset.foldLabel;
            button.title = action;
            button.setAttribute('aria-label', action);
            button.querySelector('span').textContent = folded ? action : '收起';
        };
        try { apply(localStorage.getItem(key) === '1'); } catch {}
        button.addEventListener('click', () => {
            const folded = button.getAttribute('aria-expanded') === 'true';
            apply(folded);
            if (row === domains) measure();
            try {
                if (folded) localStorage.setItem(key, '1');
                else localStorage.removeItem(key);
            } catch {}
        });
    }
    new ResizeObserver(measure).observe(nav);
    measure();
    const edit = document.getElementById('lib-edit');
    const form = edit.querySelector('form');
    const alert = form.querySelector('[role=alert]');
    const domain = form.elements.domain;
    const why = form.querySelector('.domain-why');
    const ai = form.querySelector('.domain-ai');
    const review = form.querySelector('[data-review]');
    let checking = false;
    const refreshOptions = () => {
        if (domain) review.disabled = checking || !!domain.value;
    };
    domain?.addEventListener('change', refreshOptions);
    review?.addEventListener('click', async () => {
        if (checking || domain.value) return;
        const user = document.querySelector('meta[name="user-name"]').content;
        const key = localStorage.getItem('agent-key:' + user);
        if (!key) { alert.textContent = '请先在笔记助手的钥匙图标里设置 DeepSeek 密钥。'; return; }
        checking = true;
        refreshOptions();
        const id = form.dataset.id;
        alert.textContent = '正在核对主题…';
        try {
            const res = await fetch(App.root + '/api/agent/domain/' + id, {
                method:'POST', redirect:'error', headers:{'X-Agent-Key':key,'X-CSRF-TOKEN':App.csrf()}
            });
            const data = await res.json();
            if (id !== form.dataset.id) return;
            if (!res.ok || !data.topic) throw new Error(data.message || '核对失败，原分类保留。');
            why.textContent = 'DeepSeek 判断为「' + data.topic + '」。若不符合预期，可以手动指定。';
            alert.textContent = '';
            ai.hidden = true;
            edit.dataset.refresh = '1';
            if (!edit.open) location.reload();
        } catch (e) {
            if (id === form.dataset.id) alert.textContent = e.message || '核对失败，原分类保留。';
        } finally { checking = false; refreshOptions(); }
    });
    edit.addEventListener('close', () => { if (edit.dataset.refresh) location.reload(); });
    document.addEventListener('click', e => {
        const opener = e.target.closest('[data-open^="lib-"]');
        if (opener) {
            const modal = document.getElementById(opener.dataset.open);
            if (modal === edit) {
                form.dataset.id = opener.dataset.id;
                if (domain) {
                    domain.value = opener.dataset.domain || '';
                    why.textContent = opener.dataset.why || '正在分析这篇笔记。你也可以先指定领域。';
                    ai.hidden = opener.dataset.pending !== 'true';
                    refreshOptions();
                }
                form.elements.labels.value = opener.dataset.labels || '';
                form.querySelector('strong').textContent = opener.closest('li').querySelector('.item-title').textContent;
                alert.textContent = '';
            }
            modal.showModal();
            if (modal === edit) form.elements.labels.focus({preventScroll:true});
        }
        const close = e.target.closest('.lib-modal [data-dismiss]');
        if (close) close.closest('dialog').close();
        if (e.target.matches('dialog.lib-modal')) {
            const r = e.target.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
                e.target.close();
        }
    });
    const search = document.querySelector('#lib-tags input');
    search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        const cloud = document.querySelector('#lib-tags .lib-cloud');
        for (const a of cloud.querySelectorAll('[data-label]'))
            a.hidden = !a.dataset.label.toLowerCase().includes(q);
        cloud.nextElementSibling.hidden = !!cloud.querySelector('[data-label]:not([hidden])');
    });
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const button = form.querySelector('[type=submit]');
        if (button.disabled) return;
        button.disabled = true;
        try {
            const res = await App.post(App.root + '/library/labels/' + form.dataset.id, {
                labels: form.elements.labels.value, ...(domain ? {domain: domain.value} : {})
            });
            if (res.status === 204) location.reload();
            else alert.textContent = res.status === 400 ? '请检查标签长度和数量。' : '未保存，请检查登录状态后重试。';
        } catch { alert.textContent = '网络连接失败，请重试。'; }
        finally { button.disabled = false; }
    });
})();

// 让服务器重算筛选、篇数、继续阅读和分页。只在当前历史条目中短暂保存滚动位置和撤销凭据。
(() => {
    const toast = document.querySelector('.lib-feedback');
    if (!toast) return;
    const confirm = document.getElementById('lib-confirm');
    const undo = toast.querySelector('[data-undo]');
    let busy = false, timer, last;
    function notify(message, entry) {
        clearTimeout(timer);
        last = entry;
        toast.querySelector('span').textContent = message;
        undo.hidden = !entry;
        toast.hidden = false;
        timer = setTimeout(() => {
            if (!toast.matches(':focus-within,:hover')) toast.hidden = true;
        }, entry ? 12000 : 6000);
    }
    toast.querySelector('[data-dismiss]').onclick = () => { toast.hidden = true; };
    function refresh(action) {
        history.replaceState({...history.state, shelfChange: {...action, y: scrollY, at: Date.now()}}, '');
        location.reload();
    }
    async function move(button) {
        if (busy || confirm.open) return;
        const card = button.closest('li');
        const title = card.querySelector('.item-title').textContent.trim();
        const extras = Array.from(card.querySelectorAll('[data-extra-id]'), a => a.dataset.extraId);
        if (extras.length) {
            confirm.querySelector('p').textContent = '《' + title + '》和 ' + extras.length + ' 篇补充笔记将一起移入回收站，30 天内可一起恢复。';
            confirm.returnValue = '';
            const choice = new Promise(resolve => confirm.addEventListener('close', () => resolve(confirm.returnValue), {once:true}));
            confirm.showModal();
            if (await choice !== 'delete' || busy) return;
        }
        busy = true;
        button.disabled = true;
        const id = button.dataset.trashId;
        try {
            const res = await App.post(App.root + '/library/trash/' + id,
                {revision:button.dataset.revision, supplements:extras.join(',')}, {redirect:'error'});
            if (res.status === 409) {
                notify('笔记已变化，请刷新后重试。');
            } else {
                if (!res.ok) throw new Error();
                const {deletedAt} = await res.json();
                if (!deletedAt) throw new Error();
                const index = Array.from(document.querySelectorAll('[data-trash-id]')).indexOf(button);
                refresh({id, deletedAt, index, extras:extras.length});
                return;
            }
        } catch { notify('未能确认删除结果，请刷新列表或查看回收站。'); }
        busy = false;
        button.disabled = false;
    }
    document.addEventListener('click', e => {
        const button = e.target.closest('[data-trash-id]');
        if (button && e.detail < 2) move(button);
    });
    undo.onclick = async () => {
        if (busy || !last) return;
        busy = true;
        undo.disabled = true;
        try {
            const res = await App.post(App.root + '/library/trash/' + last.id + '/undo',
                    {deletedAt:last.deletedAt}, {redirect:'error'});
            if (res.status !== 204) throw new Error();
            refresh({index:last.index, restored:true});
        } catch {
            notify('未能确认恢复结果，请查看回收站。');
            busy = false;
            undo.disabled = false;
        }
    };
    const change = history.state?.shelfChange;
    if (change && Date.now() - change.at < 60000) {
        if (change.restored) notify('已恢复笔记');
        else notify(change.extras ? '正文和 ' + change.extras + ' 篇补充笔记已移入回收站' : '已移入回收站', change);
    }
})();
