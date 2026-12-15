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
    const measure = () => {
        const width = domains.clientWidth - domains.lastElementChild.offsetWidth - 12;
        domains.classList.toggle('use-menu', strip.scrollWidth > width);
    };
    new ResizeObserver(measure).observe(domains);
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
