// 列表页：① 滚到底取下一批 ② 分类标题可收起/展开，状态记在 localStorage
// ③ 大分类里的二级分档是这组卡片的筛选标签：永远有一档被选中，所以点开任何一组看到的都是卡片
(() => {
    // ---------- 分类折叠 ----------
    const KEY = 'group-fold:';
    const SUB_KEY = 'sub-open:';

    const applyFold = (group) => {
        const key = group.dataset.key;
        if (!key) return;
        try {
            if (localStorage.getItem(KEY + key) === '1') group.classList.add('folded');
        } catch (e) {}
    };

    // 二级分档：切到某一档（不提供「全关」，否则又变成「点开是空的分类列表」）
    const openSub = (group, chipKey) => {
        const chips = [...group.querySelectorAll('.subgroup-chip')];
        if (!chips.length) return;
        const exists = chips.some((c) => c.dataset.chip === chipKey);
        const target = exists ? chipKey : chips[0].dataset.chip;
        chips.forEach((c) => c.classList.toggle('on', c.dataset.chip === target));
        group.querySelectorAll('.subgroup-panel').forEach((p) => {
            p.classList.toggle('on', p.dataset.panel === target);
        });
    };

    const applySubOpen = (group) => {
        const chips = [...group.querySelectorAll('.subgroup-chip')];
        if (!chips.length) return;
        const key = group.dataset.key;
        let saved = null;
        if (key) {
            try {
                saved = localStorage.getItem(SUB_KEY + key);
            } catch (e) {}
        }
        // 没记过、或记的那一档已经不存在（规则改了）→ 默认选第一档
        openSub(group, saved);
    };

    const applyFolds = (root) => {
        (root || document).querySelectorAll('.item-group[data-key]').forEach((g) => {
            applyFold(g);
            applySubOpen(g);
        });
    };

    document.addEventListener('click', (e) => {
        const chip = e.target.closest('.subgroup-chip');
        if (chip) {
            const group = chip.closest('.item-group');
            if (!group) return;
            const key = chip.dataset.chip;
            openSub(group, key);
            const gk = group.dataset.key;
            if (gk) {
                try {
                    localStorage.setItem(SUB_KEY + gk, key);
                } catch (err) {}
            }
            return;
        }
        const toggle = e.target.closest('.item-group-toggle');
        if (!toggle) return;
        const group = toggle.closest('.item-group');
        if (!group) return;
        group.classList.toggle('folded');
        const key = group.dataset.key;
        if (!key) return;
        try {
            localStorage.setItem(KEY + key, group.classList.contains('folded') ? '1' : '0');
        } catch (e) {}
    });

    // ---------- 分批加载 ----------
    const load = async (restoring = false) => {
        const more = document.getElementById('list-more');
        if (!more || more.dataset.busy === '1') return;
        const base = more.dataset.base;
        const from = more.dataset.from;
        if (!base || !from) return;
        more.dataset.busy = '1';
        try {
            // 星级 / 标签筛选得跟着翻页一起带过去，否则第二批又是全部
            const rate = more.dataset.rate;
            const tag = more.dataset.tag;
            const query = `from=${encodeURIComponent(from)}&fragment=true`
                + (more.dataset.unit === 'card' ? '&unit=card' : '')
                + (rate ? `&rate=${encodeURIComponent(rate)}` : '')
                + (tag ? `&tag=${encodeURIComponent(tag)}` : '');
            const res = await fetch(`${base}?${query}`, {
                credentials: 'same-origin',
                headers: { 'X-Requested-With': 'fetch' },
            });
            if (!res.ok || res.redirected) throw new Error();
            const tpl = document.createElement('template');
            tpl.innerHTML = await res.text();
            const lastGroup = more.previousElementSibling;
            const nextGroup = tpl.content.firstElementChild;
            const groupId = lastGroup?.dataset.projectGroup;
            if (groupId && groupId === nextGroup?.dataset.projectGroup) {
                lastGroup.querySelector('.item-list').append(...nextGroup.querySelector('.item-list').children);
                nextGroup.remove();
            }
            applyFolds(tpl.content);
            more.replaceWith(tpl.content);
            if (restoring !== true) watch();
            return true;
        } catch (e) {
            more.dataset.busy = '';
            manualLoad(more, '重新加载');
        }
    };

    const manualLoad = (more, label) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn-quiet';
        button.textContent = label;
        button.addEventListener('click', load);
        more.replaceChildren(button);
    };
    const watch = () => {
        const more = document.getElementById('list-more');
        if (!more) return;
        if (!('IntersectionObserver' in window)) {
            manualLoad(more, '加载更多');
            return;
        }
        // 离底 300px 开始取：顺手就绪，又不会一进页面就把下一批拉下来
        const io = new IntersectionObserver((entries) => {
            if (entries.some((e) => e.isIntersecting)) {
                io.disconnect();
                load();
            }
        }, { rootMargin: '300px 0px' });
        io.observe(more);
    };

    // 等布局稳定再挂观察器，否则首屏就可能被判定成「到底了」
    const start = () => {
        applyFolds();
        const change = history.state?.shelfChange;
        if (change) {
            const state = {...history.state};
            delete state.shelfChange;
            history.replaceState(state, '');
        }
        const resume = async () => {
            if (change && Date.now() - change.at < 60000) {
                // 恢复到先前读到的批次后再滚动，避免长列表删除后跳回第一页。
                while (document.getElementById('list-more') &&
                        document.querySelectorAll('[data-trash-id]').length <= change.index) {
                    if (!await load(true)) break;
                }
                window.scrollTo({top:change.y, behavior:'instant'});
            }
            watch();
        };
        if (document.readyState === 'complete') resume();
        else window.addEventListener('load', resume, { once: true });
    };
    start();
})();

// 按本分类完整标题索引查找，包含尚未滚动加载的笔记。
(() => {
    const input = document.getElementById('note-query');
    const panel = document.getElementById('note-results');
    if (!input || !panel) return;
    const matches = panel.querySelector('.note-matches') || panel.insertBefore(document.createElement('div'), panel.firstChild);
    const status = panel.querySelector('span');
    status.hidden = false;
    const index = anchors => Array.from(anchors, a => {
        const title = a.textContent.trim();
        return { title, id:a.dataset.noteId, lower: (title + ' ' + (a.dataset.tags || '')).toLocaleLowerCase(), href: a.getAttribute('href') };
    });
    let fullIndex;
    let pending;
    // Closing the popup to open chat must not discard the matches. Never export the search text.
    App.noteSearchIds = () => {
        const term = input.value.trim().toLocaleLowerCase();
        if (!term || !fullIndex) return null;
        return fullIndex.filter(item => item.id && item.lower.includes(term)).map(item => item.id);
    };
    function render(entries, message = '') {
        const term = input.value.trim().toLocaleLowerCase();
        const nodes = document.createDocumentFragment();
        for (const item of entries) {
            if (!item.lower.includes(term)) continue;
            const link = document.createElement('a');
            link.href = item.href;
            link.textContent = item.title;
            nodes.appendChild(link);
        }
        status.textContent = message || (nodes.childElementCount ? '' : '没有匹配的笔记');
        if (input.dataset.lookup && !message && !input.dataset.lookup.endsWith('/library/all')) {
            const more = document.createElement('a');
            more.href = App.root + '/library/all?q=' + encodeURIComponent(input.value.trim());
            more.textContent = '在全部笔记中搜索 ›';
            more.className = 'lib-lookup';
            nodes.append(more);
        }
        matches.replaceChildren(nodes);
    }
    async function loadRemaining() {
        const url = input.dataset.lookup ? new URL(input.dataset.lookup, location.origin) : new URL(location.href);
        url.searchParams.set('part', 'titles');
        const res = await fetch(url);
        if (!res.ok || res.redirected) throw new Error();
        const tpl = document.createElement('template');
        tpl.innerHTML = await res.text();
        fullIndex = index(tpl.content.querySelectorAll('a'));
        if (!panel.hidden && document.activeElement === input) render(fullIndex);
    }
    function update() {
        let entries = fullIndex;
        if (!entries) {
            entries = index(document.querySelectorAll('.group-grid a.item-title'));
            if (!input.dataset.lookup && entries.length === Number(panel.dataset.total)) fullIndex = entries;
        }
        panel.hidden = !input.value.trim();
        if (!panel.hidden) render(entries, fullIndex ? '' : '正在查找其余笔记…');
        if (!fullIndex && !pending) {
            pending = loadRemaining().catch(() => {
                if (!panel.hidden) status.textContent = '其余笔记暂未载入，重新输入可重试';
            }).finally(() => { pending = null; });
        }
    }
    if (input.dataset.lookup) {
        const all = input.dataset.lookup.endsWith('/library/all');
        input.placeholder = all ? '搜全部笔记或标签' : '搜标题或标签';
        input.setAttribute('aria-label', input.placeholder);
        const q = new URL(location.href).searchParams.get('q');
        if (all && q) { input.value = q; input.focus(); update(); }
    }
    input.addEventListener('input', update);
    input.addEventListener('focus', update);
    input.addEventListener('keydown', e => {
        if (e.key === 'Escape') panel.hidden = true;
        if (e.key === 'Enter' && !e.isComposing && !panel.hidden) matches.querySelector('a')?.click();
    });
    document.addEventListener('click', e => {
        if (!input.parentElement.contains(e.target)) panel.hidden = true;
    });
})();

const shelfFilterToggle = document.getElementById('shelf-filter-toggle');
if (shelfFilterToggle) {
    const panel = document.getElementById('shelf-filters');
    shelfFilterToggle.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        shelfFilterToggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
}

// 预览链接只影响这次打开的书架。只有点击应用后才记住主题。
(() => {
    const bar = document.querySelector('.palette-preview');
    if (!bar) return;
    const url = new URL(location.href);
    const choices = Array.from(bar.querySelectorAll('[data-palette]'));
    const initial = choices.find(button => button.dataset.palette === url.searchParams.get('previewTheme'));
    if (!initial) return;
    const root = document.documentElement;
    const preview = button => {
        root.dataset.theme = button.dataset.palette;
        for (const option of choices) option.setAttribute('aria-pressed', String(option === button));
        url.searchParams.set('previewTheme', button.dataset.palette);
        history.replaceState(history.state, '', url);
    };
    const finish = () => {
        bar.hidden = true;
        url.searchParams.delete('previewTheme');
        history.replaceState(history.state, '', url);
    };
    for (const button of choices) button.addEventListener('click', () => preview(button));
    bar.querySelector('.palette-apply').addEventListener('click', () => {
        try { localStorage.setItem('theme', root.dataset.theme); }
        catch { bar.querySelector('[role="status"]').textContent = '浏览器无法保存设置，当前页仍可预览。'; return; }
        finish();
    });
    document.querySelector('.theme-toggle')?.addEventListener('click', finish, {once:true});
    preview(initial);
    bar.hidden = false;
})();
