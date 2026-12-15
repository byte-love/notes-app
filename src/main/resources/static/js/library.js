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
    document.addEventListener('click', e => {
        const opener = e.target.closest('[data-open^="lib-"]');
        if (opener) {
            const modal = document.getElementById(opener.dataset.open);
            if (modal === edit) {
                form.dataset.id = opener.dataset.id;
                form.elements.labels.value = opener.dataset.labels;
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
        const button = form.querySelector('button');
        if (button.disabled) return;
        button.disabled = true;
        try {
            const res = await App.post(App.root + '/library/labels/' + form.dataset.id, {labels: form.elements.labels.value});
            if (res.status === 204) location.reload();
            else alert.textContent = res.status === 400 ? '请检查标签长度和数量。' : '未保存，请检查登录状态后重试。';
        } catch { alert.textContent = '网络连接失败，请重试。'; }
        finally { button.disabled = false; }
    });
})();
