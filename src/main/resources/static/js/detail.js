// 手机目录仍使用原有树和锚点，关闭抽屉时不改变阅读位置。
(() => {
    const pane = document.querySelector('.reader-tools details > .tree-pane');
    if (!pane) return;
    const details = pane.parentElement;
    const phone = matchMedia('(max-width: 560px)');
    let watcher;
    const dismiss = () => { details.open = false; };
    function sync() {
        watcher?.destroy();
        watcher = null;
        if (!phone.matches || !details.open) return;
        pane.scrollTop = 0;
        if (window.CloseWatcher) {
            watcher = new CloseWatcher();
            watcher.addEventListener('close', dismiss);
        }
    }
    details.addEventListener('toggle', sync);
    phone.addEventListener('change', sync);
    details.addEventListener('click', e => {
        if (!phone.matches || !details.open) return;
        if (e.target === details || e.target.closest('a[href]')) dismiss();
    });
    document.addEventListener('keydown', e => {
        if (phone.matches && details.open && e.key === 'Escape' && !e.defaultPrevented) dismiss();
    });
    window.addEventListener('pagehide', () => { if (phone.matches) dismiss(); });
})();

// 详情页的交互脚本：本页目录高亮、树折叠、书签、三栏拖拽
// 从 detail.html 的内联脚本抽出来，好让浏览器缓存（内联的话每次翻页都要重传）
    (() => {
        const links = [...document.querySelectorAll('.desk-outline a[href^="#"]')];
        if (!links.length) return;
        const byId = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
        const targets = [...byId.keys()].map((id) => document.getElementById(id)).filter(Boolean);
        if (!targets.length) return;

        const OFFSET = 96;
        let active = null;

        const setActive = (a) => {
            if (!a || a === active) return;
            if (active) active.classList.remove('on');
            active = a;
            active.classList.add('on');
        };

        const update = () => {
            if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
                setActive(byId.get(targets[targets.length - 1].id));
                return;
            }
            let current = targets[0];
            for (const t of targets) {
                if (t.getBoundingClientRect().top <= OFFSET) current = t;
                else break;
            }
            setActive(byId.get(current.id));
        };

        let ticking = false;
        const onScroll = () => {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(() => {
                ticking = false;
                update();
            });
        };

        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        update();
    })();

    (() => {
        const marks = document.querySelectorAll('.markdown [data-tip]');
        if (!marks.length) return;

        const tip = document.createElement('div');
        tip.className = 'gl-tip';
        document.body.appendChild(tip);

        let current = null;

        const show = (el) => {
            current = el;
            tip.textContent = el.getAttribute('data-tip');
            tip.style.left = '0px';
            tip.style.top = '0px';
            tip.classList.add('on');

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

        const hide = () => {
            current = null;
            tip.classList.remove('on');
        };

        const pick = (target) => (target.closest ? target.closest('.markdown [data-tip]') : null);

        document.addEventListener('mouseover', (e) => {
            const el = pick(e.target);
            if (el) {
                if (el !== current) show(el);
            } else if (current) {
                hide();
            }
        });

        document.addEventListener('mouseout', (e) => {
            const el = pick(e.target);
            if (el && el === current && !el.contains(e.relatedTarget)) hide();
        });

        window.addEventListener('scroll', hide, { passive: true });
        window.addEventListener('resize', hide);

        // ---------- 管理员：点术语直接改（改解释 / 改语境关键词 / 删除 / 新增） ----------
        const endpoint = document.querySelector('meta[name="glossary-endpoint"]');
        if (!endpoint) {
            document.addEventListener('click', (e) => {
                const el = pick(e.target);
                if (el) show(el);
                else hide();
            });
            return;
        }
        document.documentElement.classList.add('gl-admin');

        const box = document.createElement('div');
        box.className = 'gl-edit';
        box.hidden = true;
        box.innerHTML = '<label>术语<input class="gl-term" maxlength="120"></label>'
            + '<label>语境关键词<input class="gl-sense" maxlength="200"></label>'
            + '<label>解释<textarea class="gl-text" rows="6" maxlength="2000"></textarea></label>'
            + '<div class="gl-ops">'
            + '<button type="button" class="gl-save">保存</button>'
            + '<button type="button" class="gl-del">删除</button>'
            + '<button type="button" class="gl-new">新增</button>'
            + '<button type="button" class="gl-cancel">取消</button>'
            + '</div>';
        document.body.appendChild(box);

        const termInput = box.querySelector('.gl-term');
        const senseInput = box.querySelector('.gl-sense');
        const textInput = box.querySelector('.gl-text');

        // 正在编辑的是哪一条；id 为空 = 新增
        let editing = null;

        const post = async (url, data) => {
            try {
                const res = await App.post(url, data);
                return res.ok ? await res.text() : '';
            } catch (e) {
                return '';
            }
        };

        const close = () => {
            box.hidden = true;
            editing = null;
        };

        const place = (el) => {
            box.hidden = false;
            const r = el.getBoundingClientRect();
            const b = box.getBoundingClientRect();
            let left = Math.min(Math.max(12, r.left), window.innerWidth - b.width - 12);
            let top = r.bottom + 8;
            if (top + b.height > window.innerHeight - 12) {
                top = Math.max(12, r.top - b.height - 8);
            }
            box.style.left = `${Math.round(left)}px`;
            box.style.top = `${Math.round(top)}px`;
        };

        const open = (el) => {
            hide();
            editing = { id: el.dataset.tid, el };
            termInput.value = el.dataset.term || '';
            senseInput.value = el.dataset.sense || '';
            textInput.value = el.dataset.tip || '';
            place(el);
            textInput.focus();
        };

        const openNew = () => {
            editing = null;
            termInput.value = '';
            senseInput.value = '';
            textInput.value = '';
            termInput.focus();
        };

        document.addEventListener('click', (e) => {
            if (box.contains(e.target)) return;
            const el = pick(e.target);
            if (el) open(el);
            else {
                close();
                hide();
            }
        });

        box.querySelector('.gl-save').addEventListener('click', async () => {
            const term = termInput.value.trim();
            const text = textInput.value.trim();
            if (!term || !text) return;
            const data = { term, tip: text, sense: senseInput.value.trim() };
            const url = editing && editing.id ? `${endpoint.content}/${editing.id}` : endpoint.content;
            const ok = await post(url, data);
            close();
            // 术语可能被改名、新增的词也要重新包标记，改完统一刷新一次
            if (ok) location.reload();
        });

        box.querySelector('.gl-del').addEventListener('click', async () => {
            if (!editing || !editing.id) return;
            const ok = await post(`${endpoint.content}/${editing.id}/delete`, {});
            close();
            if (ok) location.reload();
        });

        box.querySelector('.gl-new').addEventListener('click', openNew);
        box.querySelector('.gl-cancel').addEventListener('click', close);

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !box.hidden) close();
        });
    })();

    // 每个正文标题右边挂一个书签按钮，点一下把位置记下来；下次从「书签」页直接跳回来
    (() => {
        const box = document.querySelector('.markdown[data-slug]');
        if (!box) return;
        if (!App.csrf()) return;

        const slug = box.dataset.slug;
        const mine = new Set((box.dataset.anchors || '').split(',').filter(Boolean));
        const heads = [...box.querySelectorAll('h2[id], h3[id]')];
        if (!heads.length) return;

        heads.forEach((h) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'head-bookmark' + (mine.has(h.id) ? ' on' : '');
            btn.title = mine.has(h.id) ? '已在此加书签' : '在这一块加书签';
            btn.setAttribute('aria-label', btn.title);
            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                btn.disabled = true;
                try {
                    await fetch(`/app/bookmark/${encodeURIComponent(slug)}?anchor=${encodeURIComponent(h.id)}`, {
                        method: 'POST',
                        headers: { 'X-CSRF-TOKEN': App.csrf() },
                        credentials: 'same-origin',
                    });
                    btn.classList.toggle('on');
                    btn.title = btn.classList.contains('on') ? '已在此加书签' : '在这一块加书签';
                } catch (err) {
                    /* 失败就不改状态 */
                } finally {
                    btn.disabled = false;
                }
            });
            h.appendChild(btn);
        });
    })();

    // 三栏联动：左栏用像素，中间和右边按比例分剩余宽度。
    // 拖左栏 -> 左栏变宽，中间和右边一起变窄，两者比例不变；
    // 拖右栏 -> 只改中间和右边的比例。宽度都记在 localStorage。
    (() => {
        const wrap = document.querySelector('.with-tree.has-tree');
        if (!wrap) return;
        const tree = wrap.querySelector('.tree-pane');
        const docWrap = wrap.querySelector('.doc-wrap');
        const toc = docWrap ? docWrap.querySelector('.toc') : null;
        if (!tree || !docWrap || tree.closest('details')) return;

        const MIN_TREE = 140, MAX_TREE = 520;
        const MIN_TOC = 240, MAX_TOC = 460;

        const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
        const read = (k, dflt) => {
            try {
                const v = parseFloat(localStorage.getItem(k));
                return isNaN(v) ? dflt : v;
            } catch (e) { return dflt; }
        };
        const save = (k, v) => {
            try { localStorage.setItem(k, String(v)); } catch (e) {}
        };

        // 默认宽度按视口比例：树 19%、右栏 12%（按用户给的截图量的比例，
        // 换算成 1300px 窗口就是 约 247px / 156px）。窄屏/超宽屏用括号里上下限兜住。
        // key 跟着换，老用户存在 localStorage 里的旧宽度不再盖掉新默认值
        const byViewport = (ratio, lo, hi) =>
            Math.round(Math.min(hi, Math.max(lo, window.innerWidth * ratio)));
        let treeW = read('layout:tree4', byViewport(0.19, 160, 380));
        // 右栏固定像素：拖左栏时它只是被推着走，宽度不变。
        // 默认跟着正文走窄一点（约 280px，1700 窗口下 0.165），太宽会把正文挤窄
        let tocW = read('layout:toc6', byViewport(0.165, 260, 300));

        // <=820 是单列堆叠、<=1100 没有右侧目录，这两种宽度下列宽交给 CSS 媒体查询；
        // 内联样式一旦盖上去，手机上正文会被挤成 0 宽
        const mqStack = window.matchMedia('(max-width: 820px)');
        const mqNoToc = window.matchMedia('(max-width: 1100px)');
        const stacked = () => mqStack.matches;
        const tocHidden = () => stacked() || mqNoToc.matches;

        const applyTree = () => {
            const w = clamp(treeW, MIN_TREE, MAX_TREE);
            wrap.style.gridTemplateColumns = stacked() ? '' : w + 'px minmax(0, 1fr)';
        };
        const applyToc = () => {
            if (!toc) return;
            const w = clamp(tocW, MIN_TOC, MAX_TOC);
            // 右栏固定像素宽度，正文列吃剩下的
            docWrap.style.gridTemplateColumns = tocHidden() ? '' : 'minmax(0, 1fr) ' + w + 'px';
        };

        applyTree();
        applyToc();

        const makeSplitter = (host, onMove, onDone) => {
            const bar = document.createElement('div');
            bar.className = 'splitter';
            host.appendChild(bar);

            let lastX = 0;
            const down = (e) => {
                lastX = e.touches ? e.touches[0].clientX : e.clientX;
                bar.classList.add('dragging');
                const move = (ev) => {
                    const x = ev.touches ? ev.touches[0].clientX : ev.clientX;
                    onMove(x - lastX);
                    lastX = x;
                    if (ev.cancelable) ev.preventDefault();
                };
                const up = () => {
                    bar.classList.remove('dragging');
                    document.removeEventListener('mousemove', move);
                    document.removeEventListener('mouseup', up);
                    document.removeEventListener('touchmove', move);
                    document.removeEventListener('touchend', up);
                    onDone();
                };
                document.addEventListener('mousemove', move);
                document.addEventListener('mouseup', up);
                document.addEventListener('touchmove', move, { passive: false });
                document.addEventListener('touchend', up);
                e.preventDefault();
            };
            bar.addEventListener('mousedown', down);
            bar.addEventListener('touchstart', down, { passive: false });
            return bar;
        };

        // 左：树目录的右边缘
        const leftBar = makeSplitter(wrap, (dx) => {
            treeW = clamp(treeW + dx, MIN_TREE, MAX_TREE);
            applyTree();
        }, () => save('layout:tree4', Math.round(treeW)));

        // 右：本页目录的左边缘（只改右栏自己的宽度）
        let rightBar = null;
        if (toc) {
            rightBar = makeSplitter(docWrap, (dx) => {
                tocW = clamp(tocW - dx, MIN_TOC, MAX_TOC);
                applyToc();
            }, () => save('layout:toc6', Math.round(tocW)));
        }

        const layout = () => {
            const wr = wrap.getBoundingClientRect();
            const tr = tree.getBoundingClientRect();
            // 分隔条是 .with-tree（position: relative）的绝对定位子元素，
            // left 一律按 wrap 的坐标算；原先右栏用 docWrap 的坐标，整体偏了一个 padding
            leftBar.style.left = (tr.right - wr.left) + 'px';
            // 单列堆叠时段落中间没有可拖的分界，藏掉
            leftBar.style.display = stacked() ? 'none' : '';

            if (rightBar && toc) {
                const rr = toc.getBoundingClientRect();
                rightBar.style.left = (rr.left - wr.left) + 'px';
                rightBar.style.display = tocHidden() ? 'none' : '';
            }
        };

        // 跨过断点时才需要重算列宽，普通 resize 只挪分隔条
        const relayout = () => { applyTree(); applyToc(); layout(); };
        mqStack.addEventListener('change', relayout);
        mqNoToc.addEventListener('change', relayout);

        layout();
        window.addEventListener('resize', layout);
        // 拖动时也要让分隔条跟着走
        const tick = () => { layout(); requestAnimationFrame(tick); };
        wrap.addEventListener('mousemove', layout);
        wrap.addEventListener('touchmove', layout, { passive: true });
        document.addEventListener('mouseup', layout);
        document.addEventListener('touchend', layout);
    })();

// 左侧目录：把当前这条滚进可见区；挡住它的分组顺手展开（和点按钮一样记住状态）
(() => {
    const pane = document.querySelector('.tree-pane');
    if (!pane) return;
    const active = pane.querySelector('a.on');
    if (!active) return;

    for (let li = active.closest('li'); li; li = li.parentElement ? li.parentElement.closest('li') : null) {
        if (!li.classList.contains('folded')) continue;
        li.classList.remove('folded');
        const btn = li.querySelector(':scope > .tree-group');
        if (btn && btn.dataset.key) {
            try { localStorage.setItem('tree-fold:' + btn.dataset.key, '0'); } catch (e) {}
        }
    }

    // 展开之后布局要重算，等一帧再滚
    requestAnimationFrame(() => {
        const pr = pane.getBoundingClientRect();
        const ar = active.getBoundingClientRect();
        if (!ar.height) return;
        if (ar.top < pr.top || ar.bottom > pr.bottom) {
            pane.scrollTop += ar.top - pr.top - (pr.height - ar.height) / 2;
        }
    });
})();

// 阅读进度：离开页面时把「滚到全文的百分之几」记到服务端，
// 下次打开同一条就滚回去（短于一屏的文章比例恒为 0，滚不滚都一样）
(() => {
    const box = document.querySelector('.markdown[data-slug]');
    if (!box) return;
    const slug = box.dataset.slug;
    if (!slug || !App.csrf()) return;

    const scrollable = () => document.documentElement.scrollHeight - window.innerHeight;
    const ratio = () => {
        const max = scrollable();
        // 一屏能显示完就没有「进度」可言
        return max > 40 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    };

    // 带 #锚点 进来时听锚点的，别抢
    const saved = parseFloat(box.dataset.resume || '0');
    if (saved > 0.02 && !location.hash) {
        const back = () => window.scrollTo(0, Math.round(saved * scrollable()));
        requestAnimationFrame(back);
        // 图片/字体加载完高度会变，load 之后再校正一次
        window.addEventListener('load', back);
    }

    let last = saved;
    const save = () => {
        const now = ratio();
        if (Math.abs(now - last) < 0.01) return;
        last = now;
        const body = new URLSearchParams({ progress: now.toFixed(4), _csrf: App.csrf() });
        const url = `/app/position/${encodeURIComponent(slug)}`;
        if (navigator.sendBeacon) {
            navigator.sendBeacon(url, body);
        } else {
            fetch(url, { method: 'POST', body, keepalive: true, credentials: 'same-origin' });
        }
    };

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) save();
    });
    window.addEventListener('pagehide', save);
})();

// 评论区的展开 / 收起：状态记在 localStorage，收起后页面上只剩右上角那个图标
(() => {
    const btn = document.getElementById('cmt-toggle');
    const pane = document.getElementById('comments');
    if (!btn || !pane) return;

    const KEY = 'desk:comments-folded';
    const apply = (off) => {
        document.body.classList.toggle('cmt-off', off);
        btn.setAttribute('aria-expanded', off ? 'false' : 'true');
        btn.setAttribute('aria-label', off ? '展开评论' : '收起评论');
        try { localStorage.setItem(KEY, off ? '1' : '0'); } catch (e) {}
    };

    let folded = false;
    try { folded = localStorage.getItem(KEY) === '1'; } catch (e) {}
    if (location.hash && pane.contains(document.getElementById(location.hash.slice(1)))) folded = false;
    pane.addEventListener('show-comments', () => apply(false));
    apply(folded);
    btn.addEventListener('click', () => apply(!document.body.classList.contains('cmt-off')));
})();

// 键盘：上下翻正文，左右跳到同分类里的上一篇 / 下一篇。
// 焦点在输入框或正文编辑区里时不拦（那是在移动光标），有选中的文字也不拦。
(() => {
    const doc = document.querySelector('.doc[data-prev], .doc[data-next]');
    if (!doc) return;

    const prev = doc.dataset.prev || '';
    const next = doc.dataset.next || '';
    const step = () => Math.round(window.innerHeight * 0.85);

    const editable = (el) => {
        if (!el || el.nodeType !== 1) return false;
        const tag = el.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
        return el.isContentEditable;
    };

    const overlayOpen = () =>
        !!document.querySelector('.ann-pop:not([hidden]), .gl-edit:not([hidden]), dialog[open]');

    document.addEventListener('keydown', (e) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (overlayOpen()) return;
        if (editable(e.target) || editable(document.activeElement)) return;
        const sel = window.getSelection();
        if (sel && String(sel).length) return;

        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            window.scrollBy({ top: e.key === 'ArrowDown' ? step() : -step(), behavior: 'smooth' });
        } else if (e.key === 'ArrowRight' && next) {
            e.preventDefault();
            location.href = next;
        } else if (e.key === 'ArrowLeft' && prev) {
            e.preventDefault();
            location.href = prev;
        }
    });
})();

// 正文里藏起来的字（%%...%%）：作者自己那边只是淡淡一层模糊当标记，正常能读；
// 别人那份 HTML 里根本没有这段，所以这里不需要做任何展示逻辑。

// 每个大标题前面挂一个折叠按钮（飞书那种）：点一下把这一节收起来，只留标题。
// 折叠状态按笔记存在 localStorage，刷新、下次翻回来都还在。
// ⚠ 按钮必须用 <button>：doc-edit.js 把正文折回 Markdown 时会跳过 button（它是界面，不是正文），
//   换成 span / 伪元素以外的东西就会被写进正文源码。
(() => {
    const box = document.querySelector('.markdown[data-slug]');
    if (!box) return;

    const heads = [...box.querySelectorAll('h2[id]')];
    if (heads.length < 2) return;   // 只有一节没什么可折的

    const key = 'fold:' + box.dataset.slug;
    const read = () => {
        try {
            const v = JSON.parse(localStorage.getItem(key) || '[]');
            return new Set(Array.isArray(v) ? v : []);
        } catch (e) { return new Set(); }
    };
    const state = read();
    const save = () => {
        try { localStorage.setItem(key, JSON.stringify([...state])); } catch (e) {}
    };

    // id -> { head, body: [] }，body 是这个标题到下一个 h1/h2 之间的兄弟节点
    const secs = new Map();

    heads.forEach((h) => {
        const body = [];
        let n = h.nextElementSibling;
        while (n && !/^H[12]$/.test(n.tagName)) {
            body.push(n);
            n = n.nextElementSibling;
        }
        if (!body.length) return;   // 空标题不给按钮

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'head-fold';
        btn.setAttribute('aria-label', '折叠这一段');
        btn.title = '折叠这一段';

        h.prepend(btn);
        h.classList.add('has-fold');
        secs.set(h.id, { head: h, body, btn });

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            setCollapsed(h.id, !h.classList.contains('is-collapsed'));
        });
    });

    if (!secs.size) return;

    function setCollapsed(id, collapsed) {
        const sec = secs.get(id);
        if (!sec) return;
        sec.head.classList.toggle('is-collapsed', collapsed);
        sec.body.forEach((n) => n.classList.toggle('sec-hidden', collapsed));
        sec.btn.classList.toggle('collapsed', collapsed);
        sec.btn.setAttribute('aria-expanded', String(!collapsed));
        sec.btn.title = collapsed ? '展开这一段' : '折叠这一段';
        sec.btn.setAttribute('aria-label', sec.btn.title);
        if (collapsed) state.add(id); else state.delete(id);
        save();
    }

    // 恢复上次的折叠状态
    state.forEach((id) => { if (secs.has(id)) setCollapsed(id, true); });

    // 从目录、或者带 #锚点 进来时，目标那节如果是收着的，先展开再跳
    const reveal = (id) => { if (secs.has(id) && secs.get(id).head.classList.contains('is-collapsed')) setCollapsed(id, false); };
    document.querySelectorAll('.desk-outline a[href^="#"]').forEach((a) => {
        a.addEventListener('click', () => reveal(decodeURIComponent(a.getAttribute('href').slice(1))));
    });
    if (location.hash) reveal(decodeURIComponent(location.hash.slice(1)));
    window.addEventListener('hashchange', () => reveal(decodeURIComponent(location.hash.slice(1))));
})();
