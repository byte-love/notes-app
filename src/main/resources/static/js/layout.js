// 自制下拉：原生 select 的弹层是系统画的，改不动样式，所以自己实现一个
(() => {
    const selects = [...document.querySelectorAll('.select')];
    if (!selects.length) return;

    const closeAll = () => {
        selects.forEach((s) => {
            s.classList.remove('open');
            s.querySelector('.select-panel').hidden = true;
        });
    };

    selects.forEach((sel) => {
        const btn = sel.querySelector('.select-btn');
        const panel = sel.querySelector('.select-panel');
        const text = sel.querySelector('.select-text');
        const input = sel.querySelector('input[type="hidden"]');
        const filter = sel.querySelector('.select-filter');
        const items = [...sel.querySelectorAll('.select-list li')];

        const mark = (value) => {
            items.forEach((li) => li.classList.toggle('on', li.dataset.value === value));
        };

        const apply = (value) => {
            const li = items.find((x) => x.dataset.value === value);
            if (!li) return;
            input.value = li.dataset.value;
            text.textContent = li.dataset.label || li.textContent.trim();
            mark(li.dataset.value);
        };

        apply(input.value);

        btn.addEventListener('click', () => {
            const wasOpen = sel.classList.contains('open');
            closeAll();
            if (wasOpen) return;
            sel.classList.add('open');
            panel.hidden = false;
            if (filter) {
                filter.value = '';
                items.forEach((li) => li.classList.remove('hide'));
                filter.focus();
            }
            const on = items.find((li) => li.classList.contains('on'));
            if (on) on.scrollIntoView({ block: 'nearest' });
        });

        items.forEach((li) => {
            li.addEventListener('click', () => {
                apply(li.dataset.value);
                closeAll();
            });
        });

        if (filter) {
            filter.addEventListener('input', () => {
                const q = filter.value.trim().toLowerCase();
                items.forEach((li) => {
                    const name = (li.dataset.label || li.textContent).toLowerCase();
                    li.classList.toggle('hide', q !== '' && !name.includes(q));
                });
            });
        }
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.select')) closeAll();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeAll();
    });
})();

// 表单里行末那个问号：点一下在旁边弹出说明
(() => {
    const triggers = document.querySelectorAll('.help[data-help]');
    if (!triggers.length) return;

    const tip = document.createElement('div');
    tip.className = 'gl-tip';
    document.body.appendChild(tip);

    let current = null;

    const hide = () => {
        current = null;
        tip.classList.remove('on');
    };

    // 位置单独算：带示例图时要等图加载完再算一次，否则高度还是 0
    const place = (el) => {
        const r = el.getBoundingClientRect();
        const tw = tip.offsetWidth;
        const th = tip.offsetHeight;
        let left = r.left + r.width / 2 - tw / 2;
        left = Math.max(12, Math.min(left, window.innerWidth - tw - 12));
        let top = r.bottom + 8;
        if (top + th > window.innerHeight - 12) top = r.top - th - 8;
        tip.style.left = Math.round(left) + 'px';
        tip.style.top = Math.round(Math.max(12, top)) + 'px';
    };

    const show = (el) => {
        current = el;
        tip.textContent = el.getAttribute('data-help');
        const imgUrl = el.getAttribute('data-help-img');
        tip.classList.toggle('has-img', !!imgUrl);
        let img = null;
        if (imgUrl) {
            img = document.createElement('img');
            img.alt = '';
            img.src = imgUrl;
            tip.appendChild(img);
        }
        tip.style.left = '0px';
        tip.style.top = '0px';
        tip.classList.add('on');
        place(el);
        // 缓存里的图可能在挂 load 之前就 complete 了，那样就白等一次，直接按已知尺寸再摆一遍
        if (img) {
            if (img.complete) place(el);
            else img.addEventListener('load', () => { if (current === el) place(el); });
        }
    };

    document.addEventListener('click', (e) => {
        const el = e.target.closest('.help[data-help]');
        if (el) {
            e.preventDefault();
            e.stopPropagation();
            if (current === el) hide();
            else show(el);
            return;
        }
        hide();
    });

    window.addEventListener('scroll', hide, { passive: true });
    window.addEventListener('resize', hide);
})();

(() => {
    const btn = document.querySelector('.theme-toggle');
    if (!btn) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const current = () => document.documentElement.dataset.theme || (mq.matches ? 'dark' : 'blue');
    const sync = () => { btn.textContent = current() === 'dark' ? '☀' : '☾'; };
    sync();
    new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    mq.addEventListener('change', sync);
    btn.addEventListener('click', () => {
        let next = current() === 'dark' ? 'blue' : 'dark';
        try {
            const saved = localStorage.getItem('theme');
            const lightThemes = ['light', 'ink', 'apricot', 'iris', 'sepia', 'blue', 'dusk'];
            if (next === 'dark') localStorage.setItem('last-light-theme', lightThemes.includes(saved) ? saved : 'blue');
            if (next === 'blue') {
                const last = localStorage.getItem('last-light-theme');
                if (lightThemes.includes(last)) next = last;
            }
        } catch {}

        document.documentElement.dataset.theme = next;
        try { localStorage.setItem('theme', next); } catch (e) {}
    });
})();

// 树的分组折叠状态记在 localStorage，下次进来自动恢复
(() => {
    const buttons = document.querySelectorAll('.tree-group[data-key]');
    const fetchTree = async url => {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (!res.ok || res.redirected) throw new Error();
        const tpl = document.createElement('template');
        tpl.innerHTML = await res.text();
        const tree = tpl.content.querySelector('ul.tree');
        if (!tree) throw new Error();
        return tree;
    };

    // 折叠状态记在 localStorage；data-lazy 的节点子列表还没渲染，第一次展开时去取
    const bind = (btn) => {
        const li = btn.closest('li');
        if (!li || btn.dataset.bound === '1') return;
        btn.dataset.bound = '1';
        const key = 'tree-fold:' + btn.dataset.key;
        // 当前这条所在的分组不折叠：否则一进页面，目录里根本看不到自己在哪
        const holdsActive = !!li.querySelector('a.on');
        try {
            if (!holdsActive && localStorage.getItem(key) === '1') li.classList.add('folded');
        } catch (e) {}
        btn.addEventListener('click', async () => {
            const lazy = btn.dataset.lazy;
            if (lazy && !li.querySelector(':scope > ul')) {
                if (btn.getAttribute('aria-busy') === 'true') return;
                btn.setAttribute('aria-busy', 'true');
                try {
                    const tree = await fetchTree(lazy);
                    li.appendChild(tree);
                    tree.querySelectorAll('.tree-group[data-key]').forEach(bind);
                    tree.dispatchEvent(new Event('tree-loaded', { bubbles: true }));
                    delete btn.dataset.lazy;
                    btn.removeAttribute('title');
                    li.classList.remove('folded');
                    try { localStorage.setItem(key, '0'); } catch (e) {}
                } catch {
                    btn.title = '加载失败，点击重试';
                } finally {
                    btn.removeAttribute('aria-busy');
                }
                return;
            }
            li.classList.toggle('folded');
            try {
                localStorage.setItem(key, li.classList.contains('folded') ? '1' : '0');
            } catch (e) {}
        });
    };

    buttons.forEach(bind);
    const placeholder = document.querySelector('[data-load-directory]');
    const dropdown = placeholder?.closest('details');
    if (!dropdown) return;
    const summary = dropdown.querySelector('summary');
    let loading = false;
    let activeLink;
    function revealActive() {
        if (dropdown.open && activeLink) {
            // 手机阅读先展示本篇章节，异步加载的整站目录不要抢走滚动位置。
            if (!matchMedia('(max-width: 560px)').matches || !dropdown.querySelector('.desk-outline')) {
                activeLink.scrollIntoView({ block: 'nearest' });
            }
            activeLink = null;
        }
    }
    async function load() {
        if (loading || !placeholder.isConnected) return;
        loading = true;
        placeholder.replaceChildren();
        placeholder.setAttribute('aria-busy', 'true');
        try {
            const url = new URL(location.href);
            url.searchParams.set('part', 'directory');
            const tree = await fetchTree(url);
            placeholder.replaceWith(tree);
            tree.querySelectorAll('.tree-group[data-key]').forEach(bind);
            tree.dispatchEvent(new Event('tree-loaded', { bubbles: true }));
            activeLink = tree.querySelector('a.on');
            revealActive();
        } catch {
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.textContent = '重新加载目录';
            retry.addEventListener('click', load);
            const row = document.createElement('li');
            row.appendChild(retry);
            placeholder.appendChild(row);
        } finally {
            loading = false;
            placeholder.removeAttribute('aria-busy');
        }
    }
    // 仅预取当前页面的只读目录，避开随手划过的指针；触屏无需等待悬停。
    if (!navigator.connection?.saveData) {
        let hoverTimer;
        summary.addEventListener('pointerenter', e => {
            if (e.pointerType === 'mouse') hoverTimer = setTimeout(load, 90);
        });
        summary.addEventListener('pointerleave', () => clearTimeout(hoverTimer));
        summary.addEventListener('focus', load);
    }
    dropdown.addEventListener('toggle', () => {
        if (dropdown.open) {
            revealActive();
            load();
        }
    });
    if (dropdown.open) load();
})();

// 滚动条：滚动时是实色，停手 3 秒后慢慢淡到只剩一圈轮廓。
// scrollbar-color 不能用 CSS 过渡，所以这里自己插值写 --sb-thumb。
// 颜色只在启动时读一次（滚动里反复 getComputedStyle 会强制重算样式，滑起来发涩），
// 切主题时再重读。
(() => {
    const root = document.documentElement;

    const parse = (value) => {
        const rgb = (value || '').match(/rgba?\(([^)]+)\)/);
        if (rgb) {
            const p = rgb[1].split(',').map((x) => parseFloat(x));
            return [p[0] || 0, p[1] || 0, p[2] || 0, p.length > 3 ? p[3] : 1];
        }
        let hex = (value || '').replace('#', '').trim();
        if (hex.length === 3) hex = hex.split('').map((x) => x + x).join('');
        return [
            parseInt(hex.slice(0, 2), 16) || 0,
            parseInt(hex.slice(2, 4), 16) || 0,
            parseInt(hex.slice(4, 6), 16) || 0,
            1,
        ];
    };

    const read = (name, fallback) => parse((getComputedStyle(root).getPropertyValue(name) || '').trim() || fallback);

    let active;
    let idle;

    const apply = (c) => root.style.setProperty('--sb-thumb', `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${c[3].toFixed(3)})`);
    const load = () => {
        active = read('--sb-active', 'rgba(120,120,120,0.9)');
        idle = read('--sb-idle', 'rgba(120,120,120,0.12)');
    };

    let frame = 0;
    let idleTimer = 0;

    const fadeTo = (target, ms) => {
        cancelAnimationFrame(frame);
        const from = idle.slice();
        const start = performance.now();
        const step = (now) => {
            const t = Math.min(1, (now - start) / ms);
            const k = 1 - Math.pow(1 - t, 3); // 先快后慢
            apply([
                from[0] + (target[0] - from[0]) * k,
                from[1] + (target[1] - from[1]) * k,
                from[2] + (target[2] - from[2]) * k,
                from[3] + (target[3] - from[3]) * k,
            ]);
            if (t < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
    };

    let shown = null;
    const onScroll = () => {
        if (shown !== 'active') {
            cancelAnimationFrame(frame);
            apply(active);
            shown = 'active';
        }
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
            shown = 'idle';
            fadeTo(idle, 700);
        }, 3000);
    };

    load();
    apply(idle);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', onScroll, { passive: true });
    window.addEventListener('touchmove', onScroll, { passive: true });

    // 切主题后重新读一遍颜色
    new MutationObserver(() => {
        load();
        apply(shown === 'active' ? active : idle);
    }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
})();
