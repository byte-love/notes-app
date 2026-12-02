// 星级：点第 n 颗设成 n 星，再点当前那一颗清回 0 星
// 列表页还可以用键盘刷：鼠标停在哪张卡上，按 1 / 2 / 3 打星，按 0 清空
// 星级与收藏先显示本次选择，同一条上的连续操作按顺序提交，失败回到上次确认的值。
(() => {
    // 鼠标现在停在哪张卡片上（键盘刷星用），移开卡片就清掉
    let current = null;
    document.addEventListener('mouseover', (e) => {
        const li = e.target.closest('.item-list li');
        current = li ? li.querySelector('.rate:not(.readonly)') : null;
    }, { passive: true });

    // 左侧目录里同一篇的那几颗星跟着改，不用等刷新
    const changedRatings = new Map();
    const treeSlot = slug => document.querySelector('.tree .tree-rate[data-slug="' + CSS.escape(slug) + '"]');
    const syncTree = (slug, value) => {
        const node = treeSlot(slug);
        if (!node) return;
        node.dataset.v = String(value);
        node.textContent = '★'.repeat(value);
    };

    const writes = new Map();
    const guardQueued = e => {
        if (Array.from(writes.values()).some(job => job.sending !== job.next)) {
            e.preventDefault();
            e.returnValue = '';
        }
    };
    async function write(url, field, previous, next, render, host) {
        host.querySelector('.action-error')?.remove();
        render(next, true);
        const running = writes.get(url);
        if (running) {
            running.next = next;
            // 已交给浏览器的 keepalive 请求可继续；只有尚未发出的后一次选择需要保护。
            window.addEventListener('beforeunload', guardQueued);
            return;
        }
        const job = { next, sending: next };
        writes.set(url, job);
        let confirmed = previous;
        try {
            while (true) {
                const value = job.next;
                job.sending = value;
                try {
                    const res = await App.post(url, { [field]: String(value) }, {
                        headers: { 'X-Requested-With': 'fetch' }, keepalive: true,
                    });
                    if (res.status !== 204) throw new Error();
                    confirmed = value;
                } catch {
                    if (job.next === value) {
                        const error = document.createElement('small');
                        error.className = 'action-error';
                        error.setAttribute('role', 'status');
                        error.textContent = '未确认保存，请重试';
                        host.appendChild(error);
                    }
                }
                if (job.next === value) break;
            }
        } finally {
            writes.delete(url);
            if (!writes.size) window.removeEventListener('beforeunload', guardQueued);
            render(confirmed, false);
        }
    }

    const apply = (box, next) => {
        const url = box.dataset.url;
        write(url, 'rating', Number(box.dataset.v), next, (value, busy) => {
            box.dataset.v = String(value);
            box.setAttribute('aria-busy', String(busy));
            const slug = url.split('/').pop();
            changedRatings.set(slug, value);
            syncTree(slug, value);
        }, box);
    };

    const favorites = Array.from(document.querySelectorAll('form[data-favorite]'));
    const syncFavorite = (form, value) => {
        const slot = treeSlot(form.action.split('/').pop());
        if (!slot) return;
        const mark = slot.parentElement.querySelector('.tree-star');
        if (!value) mark?.remove();
        else if (!mark) {
            const star = document.createElement('span');
            star.className = 'tree-star';
            star.textContent = '★';
            slot.before(star);
        }
    };
    document.addEventListener('tree-loaded', () => {
        changedRatings.forEach((value, slug) => syncTree(slug, value));
        const form = favorites[0];
        if (form) syncFavorite(form, form.querySelector('button').getAttribute('aria-pressed') === 'true');
    });
    for (const form of favorites) {
        form.addEventListener('submit', e => {
            e.preventDefault();
            const selected = form.querySelector('button').getAttribute('aria-pressed') === 'true';
            write(form.action, 'starred', selected, !selected, (value, busy) => {
                for (const peer of favorites) {
                    if (peer.action !== form.action) continue;
                    if (busy) peer.querySelector('.action-error')?.remove();
                    const btn = peer.querySelector('button');
                    btn.setAttribute('aria-pressed', String(value));
                    btn.setAttribute('aria-busy', String(busy));
                    btn.classList.toggle('on', value);
                    btn.textContent = value ? peer.dataset.favorite : '☆ 收藏';
                }
                syncFavorite(form, value);
            }, form);
        });
        form.dataset.favoriteReady = 'true';
    }

    const valueOf = (box) => Number(box.dataset.v || 0);

    document.addEventListener('click', (e) => {
        const star = e.target.closest('.rate-star');
        if (!star) return;
        const box = star.closest('.rate');
        if (!box || box.classList.contains('readonly') || !box.dataset.url) return;
        const value = Number(star.dataset.v);
        apply(box, valueOf(box) === value ? 0 : value);
    });

    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (!['0', '1', '2', '3'].includes(e.key)) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName || ''))) return;
        // 详情页只有一颗星控件，不在卡片上时也认它
        const box = current || document.querySelector('.doc-meta .rate:not(.readonly)');
        if (!box || !box.dataset.url) return;
        e.preventDefault();
        apply(box, Number(e.key));
    });
})();
