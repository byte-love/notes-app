// 评论：选中文字 -> 浮出工具条 -> 点「评论」-> 右栏才展开输入框
// 定位参考 Hypothesis 的 TextQuoteSelector（原文 + 前后文）与 PositionSelector（块序号）
(() => {
    const pane = document.getElementById('comments');
    const article = document.querySelector('.markdown');
    const form = pane && pane.querySelector('.cmt-form');
    if (!pane || !article) return;

    const textarea = form && form.querySelector('textarea[name="body"]');
    const field = (name) => (form ? form.querySelector(`[name="${name}"]`) : null);
    const chip = form && form.querySelector('.cmt-anchor-chip');
    const chipText = chip && chip.querySelector('.cmt-anchor-text');
    const blocks = [...article.children];
    const canComment = !!form;

    // 输入框里正对着的那段引文：选中的原文要高亮留着，用户才知道自己在评论哪一段，
    // 所以不能用「清掉选区」来收起工具条，改成记住这段引文、对同一段不再弹工具条
    let openWith = '';

    const isNarrow = () => window.matchMedia('(max-width: 820px)').matches;

    // 正在评论的那段原文要高亮着。原生选区一旦把光标点进输入框就没了，
    // 所以再用 CSS Custom Highlight 画一层底（Edge/Chrome 105+、Safari 17+），不支持就算了
    const paintAnchor = (range) => {
        if (!range || !window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
        try {
            CSS.highlights.set('cmt-anchor', new Highlight(range));
        } catch (e) {
            // 老浏览器：只剩原生选区那一层高亮
        }
    };
    const unpaintAnchor = () => {
        if (window.CSS && CSS.highlights) {
            try {
                CSS.highlights.delete('cmt-anchor');
            } catch (e) {}
        }
    };

    // ---------- 注释：正文短虚下划线 + 弹窗（和右栏评论并行的另一条线）----------
    const annData = document.getElementById('annotations');
    const annForm = annData && annData.querySelector('.ann-form');
    const annTextarea = annForm && annForm.querySelector('textarea[name="body"]');
    const annList = document.createElement('div');
    annList.className = 'ann-pop-list';

    const pop = document.createElement('div');
    pop.className = 'ann-pop';
    pop.hidden = true;
    // 浮窗的标题条：左边「注释」，中间是被注释的那句话，右边关闭
    const popHead = document.createElement('div');
    popHead.className = 'ann-pop-head';
    const popTitle = document.createElement('span');
    popTitle.className = 'ann-pop-title';
    popTitle.textContent = '注释';
    const popQuote = document.createElement('p');
    popQuote.className = 'ann-pop-quote';
    popHead.appendChild(popTitle);
    popHead.appendChild(popQuote);
    pop.appendChild(popHead);
    let annEdit = null;
    let annSubmit = null;
    let annOps = null;
    let annDelete = null;
    if (annData) {
        pop.appendChild(annList);
        if (annForm) {
            annForm.hidden = false;
            pop.appendChild(annForm);
            // 已有注释时不再给「发表」，改成「保存修改」：一段文字只留一条注释
            annSubmit = annForm.querySelector('.cmt-submit');
            annOps = annForm.querySelector('.cmt-form-ops') || annForm;
            annEdit = document.createElement('button');
            annEdit.type = 'button';
            annEdit.className = 'cmt-submit';
            annEdit.textContent = '保存修改';
            annEdit.hidden = true;
            annDelete = document.createElement('span');
            annDelete.className = 'ann-del-slot';
            annOps.insertBefore(annDelete, annOps.firstChild);
            annOps.insertBefore(annEdit, annSubmit);
            annEdit.addEventListener('click', async () => {
                const id = annEdit.dataset.id;
                const text = (annTextarea.value || '').trim();
                if (!id || !text) return;
                const csrf = (document.querySelector('meta[name="_csrf"]') || {}).content || '';
                const data = new URLSearchParams({ body: text, _csrf: csrf });
                annEdit.disabled = true;
                try {
                    await fetch(annForm.action + '/' + id + '/edit', {
                        method: 'POST', body: data, credentials: 'same-origin',
                    });
                    location.reload();
                } finally {
                    annEdit.disabled = false;
                }
            });
        }
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'ann-pop-close';
        closeBtn.setAttribute('aria-label', '关闭');
        closeBtn.textContent = '×';
        closeBtn.addEventListener('click', () => closePop());
        popHead.appendChild(closeBtn);
        document.body.appendChild(pop);
    }

    // 弹窗正对着哪段引文：这一段不再弹工具条，选区留着当高亮
    let popOpenWith = '';

    const placePop = (rect) => {
        const r = rect || { left: 40, top: 120, width: 0, bottom: 140 };
        pop.hidden = false;
        const p = pop.getBoundingClientRect();
        let l = r.left + r.width / 2 - p.width / 2;
        l = Math.max(10, Math.min(l, window.innerWidth - p.width - 10));
        let t = (r.bottom || 0) + 8;
        if (t + p.height > window.innerHeight - 10) {
            t = Math.max(10, (r.top || 0) - p.height - 8);
        }
        pop.style.left = `${Math.round(l)}px`;
        pop.style.top = `${Math.round(t)}px`;
    };

    const setAnn = (name, value) => {
        if (!annForm) return;
        const el = annForm.querySelector(`[name="${name}"]`);
        if (el) el.value = value == null ? '' : String(value);
    };

    const closePop = () => {
        if (!pop) return;
        pop.hidden = true;
        popOpenWith = '';
        popQuote.textContent = '';
        popQuote.hidden = true;
        ['quote', 'anchorKind', 'blockIndex', 'prefix', 'suffix'].forEach((n) => setAnn(n, ''));
        if (annTextarea) annTextarea.value = '';
        unpaintAnchor();
    };

    /** 打开注释弹窗：列这一处已有的注释，并给出写新注释的输入框 */
    const openPop = (anchor, rect, thread) => {
        if (!pop) return;
        annList.textContent = '';
        if (thread) {
            thread.querySelectorAll('.cmt-card').forEach((card) => {
                annList.appendChild(card.cloneNode(true));
            });
        }
        setAnn('quote', anchor.quote);
        setAnn('anchorKind', anchor.kind);
        setAnn('blockIndex', anchor.block);
        setAnn('prefix', anchor.prefix);
        setAnn('suffix', anchor.suffix);
        // 浮窗标题条上带出被注释的那句话，省得用户忘了自己选的是哪段
        popQuote.textContent = anchor.quote ? '“' + anchor.quote + '”' : '';
        popQuote.hidden = !anchor.quote;
        if (annTextarea) annTextarea.value = '';
        // 这一处已经有注释了：输入框里放它原来的内容，按钮换成「保存修改」；没有才是新建
        const first = thread ? thread.querySelector('.cmt-card') : null;
        if (annEdit && annSubmit) {
            if (annDelete) annDelete.textContent = '';
            if (first && /^a\d+$/.test(first.id)) {
                const textEl = first.querySelector('.cmt-text');
                if (annTextarea) annTextarea.value = textEl ? textEl.textContent : '';
                annEdit.dataset.id = first.id.slice(1);
                annEdit.hidden = false;
                annSubmit.hidden = true;
                // 已经有了：正文只留输入框（内容已经填进去），删除按钮挪到操作行
                annList.hidden = true;
                const delForm = annList.querySelector('.cmt-ops form');
                if (delForm && annDelete) annDelete.appendChild(delForm.cloneNode(true));
            } else {
                annEdit.dataset.id = '';
                annEdit.hidden = true;
                annSubmit.hidden = false;
                annList.hidden = false;
            }
        }
        popOpenWith = anchor.quote || '';
        placePop(rect);
        if (anchor.range) {
            paintAnchor(anchor.range);
        } else {
            unpaintAnchor();
        }
        if (annTextarea) setTimeout(() => annTextarea.focus(), 0);
    };

    if (annForm) {
        const cancel = annForm.querySelector('.ann-cancel');
        cancel && cancel.addEventListener('click', () => closePop());
    }
    document.addEventListener('mousedown', (e) => {
        if (!pop || pop.hidden || pop.contains(e.target)) return;
        if (e.target.closest && e.target.closest('.ann-mark, .cmt-mark')) return;
        closePop();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closePop();
    });
    window.addEventListener('scroll', () => closePop(), { passive: true });

    // ---------- 打开 / 关闭输入框 ----------
    const openForm = (anchor) => {
        if (!form) return;
        const set = (name, value) => {
            const el = field(name);
            if (el) el.value = value == null ? '' : String(value);
        };
        set('quote', anchor.quote);
        set('anchorKind', anchor.kind);
        set('blockIndex', anchor.block);
        set('prefix', anchor.prefix);
        set('suffix', anchor.suffix);
        if (chip && chipText) {
            chipText.textContent = anchor.quote ? anchor.quote.slice(0, 80) : '';
            chip.hidden = !anchor.quote;
        }
        pane.dispatchEvent(new Event('show-comments'));
        form.hidden = false;
        if (anchor.range) {
            paintAnchor(anchor.range);
        } else {
            unpaintAnchor();
        }
        if (isNarrow() || document.body.classList.contains('note-reader')) {
            // 窄屏右栏在正文下方，直接滚过去
            pane.scrollIntoView({ block: 'start', behavior: 'smooth' });
            setTimeout(() => textarea && textarea.focus(), 260);
        } else {
            pane.scrollTo({ top: 0, behavior: 'smooth' });
            textarea && textarea.focus();
        }
    };

    const closeForm = () => {
        if (!form) return;
        form.hidden = true;
        ['quote', 'anchorKind', 'blockIndex', 'prefix', 'suffix'].forEach((n) => {
            const el = field(n);
            if (el) el.value = '';
        });
        if (chip) chip.hidden = true;
        if (textarea) textarea.value = '';
        // 取消就把选中高亮也一起收掉
        openWith = '';
        unpaintAnchor();
        const sel = window.getSelection();
        sel && sel.removeAllRanges();
    };

    if (form) {
        const cancel = form.querySelector('.cmt-cancel');
        cancel && cancel.addEventListener('click', closeForm);
        // 引文框右上角的 × 等于取消：连输入框一起收起来，不只是把引文清掉
        const clearBtn = form.querySelector('.cmt-anchor-clear');
        clearBtn && clearBtn.addEventListener('click', closeForm);
        form.addEventListener('submit', () => {
            if (!field('anchorKind').value) field('anchorKind').value = 'text';
        });
        // 右栏头部的 ＋：评论整篇
        const newBtn = pane.querySelector('.cmt-new');
        newBtn && newBtn.addEventListener('click', () => openForm({ kind: 'text', quote: '' }));
    }

    // ---------- 发完一条后 10 秒内不让再发 ----------
    // 服务端同样按 10 秒拦一次；这里只是别让人把字打完再被丢掉
    const COOLDOWN = 10000;
    const LAST_KEY = 'cmt:last';
    const submitButtons = [...document.querySelectorAll('.cmt-submit')];
    const lastPost = () => {
        try {
            return Number(window.localStorage.getItem(LAST_KEY) || 0);
        } catch (e) {
            return 0;
        }
    };
    const lockSubmit = (ms) => {
        submitButtons.forEach((b) => {
            b.disabled = true;
        });
        setTimeout(() => submitButtons.forEach((b) => {
            b.disabled = false;
        }), ms);
    };
    const left = COOLDOWN - (Date.now() - lastPost());
    if (left > 0) lockSubmit(left);
    document.addEventListener('submit', () => {
        try {
            window.localStorage.setItem(LAST_KEY, String(Date.now()));
        } catch (e) {
            // 隐私模式下写不进去就算了，服务端还拦着一道
        }
    });

    // ---------- 选中文字后的浮动工具条 ----------
    let lastRange = null;
    let lastQuote = '';

    const tool = document.createElement('div');
    tool.className = 'cmt-tool';
    tool.hidden = true;
    const toolBtn = document.createElement('button');
    toolBtn.type = 'button';
    toolBtn.textContent = '评论';
    tool.appendChild(toolBtn);
    // 第二个选项：注释（正文里短虚下划线那种，走弹窗，不进右栏）
    const annBtn = document.createElement('button');
    annBtn.type = 'button';
    annBtn.textContent = '注释';
    if (annData) tool.appendChild(annBtn);

    // 第三个选项：重点高亮。点一下先展开颜色，挑一个颜色就给这段文字铺底纹。
    // 底纹用 CSS Custom Highlight API 画（不往正文里塞 span），老浏览器不支持就别显示这个按钮
    const hlData = document.getElementById('highlights');
    const HL_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'];
    const HL_LABELS = { yellow: '黄色', green: '绿色', blue: '蓝色', pink: '粉色', purple: '紫色' };
    const HL_ON = !!(hlData && window.CSS && CSS.highlights && typeof Highlight !== 'undefined');

    const hlBtn = document.createElement('button');
    hlBtn.type = 'button';
    hlBtn.textContent = '高亮';
    const hlRow = document.createElement('div');
    hlRow.className = 'hl-row';
    hlRow.hidden = true;
    const swatch = (color) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'hl-dot';
        dot.dataset.color = color;
        dot.setAttribute('aria-label', HL_LABELS[color] || color);
        return dot;
    };
    HL_COLORS.forEach((c) => hlRow.appendChild(swatch(c)));
    if (HL_ON) {
        tool.appendChild(hlBtn);
        tool.appendChild(hlRow);
    }

    // 第四个选项：把选中的这段藏起来，只给自己看（正文里存成 %%...%%）。
    // 别人打开这篇时那段原文根本不会出现在 HTML 里，不是用样式遮出来的。
    // 选中的字本来就在隐藏区里时，这个按钮变成「展示」，点一下还原成普通正文。
    const hidBtn = document.createElement('button');
    hidBtn.type = 'button';
    hidBtn.textContent = '隐藏';
    hidBtn.dataset.mode = 'hide';
    const canHide = !!(article && article.dataset && article.dataset.save);
    if (canHide) tool.appendChild(hidBtn);

    const hidAt = (range) => {
        if (!range) return null;
        const node = range.startContainer;
        const el = node && (node.nodeType === 1 ? node : node.parentElement);
        return el ? el.closest('.hid') : null;
    };

    // 第五个选项：把这一行变成列表项（已经是列表项就是取消）。
    // 直接改页面结构，点完当场就有点，不用保存之后刷新才看得到
    const listBtn = document.createElement('button');
    listBtn.type = 'button';
    listBtn.textContent = '列表';
    if (canHide) tool.appendChild(listBtn);

    const blockForList = (node) => {
        let el = node && (node.nodeType === 1 ? node : node.parentElement);
        while (el && el !== article) {
            const tag = el.tagName;
            if (tag === 'LI' || tag === 'P' || tag === 'DIV') return el;
            el = el.parentElement;
        }
        return null;
    };
    document.body.appendChild(tool);

    // ::highlight() 伪元素不认 var()：自定义属性不会带进高亮伪元素，写 var(--hl-yellow) 会解析成空、
    // 页面上一点底纹都没有。所以颜色统一从 :root 读出来，写成实体值的一条 <style>，切主题时重写。
    // 「正在评论的那段原文」用的 cmt-anchor 也是同一套机制，一起在这里上色。
    if (window.CSS && CSS.highlights) {
        const paintStyle = document.createElement('style');
        document.head.appendChild(paintStyle);
        const paintColors = () => {
            const cs = getComputedStyle(document.documentElement);
            const read = (name, fallback) => (cs.getPropertyValue(name).trim() || fallback);
            const rules = HL_COLORS.map((c) => `::highlight(hl-${c}){background-color:${read(`--hl-${c}`, 'rgba(250, 205, 60, 0.45)')}}`).join('');
            paintStyle.textContent = rules
                + '::highlight(cmt-anchor){color:inherit;background-color:' + read('--accent-soft', 'transparent')
                + ';text-decoration:underline;text-decoration-color:' + read('--accent', 'currentColor')
                + ';text-decoration-thickness:2px}';
        };
        paintColors();
        new MutationObserver(paintColors).observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-theme'],
        });
        const dark = window.matchMedia('(prefers-color-scheme: dark)');
        if (dark.addEventListener) dark.addEventListener('change', paintColors);
    }

    const hideTool = () => {
        tool.hidden = true;
    };

    // 点工具条不能把选区弄没
    tool.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
    });
    tool.addEventListener('touchstart', (e) => {
        e.stopPropagation();
    }, { passive: true });

    const blockOf = (node) => {
        for (let el = node.nodeType === 1 ? node : node.parentElement; el; el = el.parentElement) {
            if (el.parentElement === article) return blocks.indexOf(el);
        }
        return -1;
    };

    // 段落正文：要先把自己插进去的那些 ＋ 按钮摘掉，不然引文里会带一个「＋」
    const textOf = (block) => {
        if (!block) return '';
        const clone = block.cloneNode(true);
        clone.querySelectorAll('.cmt-block-btn').forEach((b) => b.remove());
        return clone.textContent || '';
    };

    const showTool = () => {
        if (!canComment) return;
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) {
            hideTool();
            return;
        }
        const text = sel.toString().trim();
        if (!text || !article.contains(sel.anchorNode)) {
            hideTool();
            return;
        }
        // 输入框 / 注释弹窗已经对着这一段了，就别再弹工具条（选区要留着当高亮）
        if (openWith && form && !form.hidden && text === openWith) {
            hideTool();
            return;
        }
        if (popOpenWith && pop && !pop.hidden && text === popOpenWith) {
            hideTool();
            return;
        }
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (!rect || (!rect.width && !rect.height)) {
            hideTool();
            return;
        }
        lastRange = range.cloneRange();
        lastQuote = text;
        if (canHide) {
            const inHid = hidAt(range);
            hidBtn.textContent = inHid ? '展示' : '隐藏';
            hidBtn.dataset.mode = inHid ? 'show' : 'hide';
        }
        tool.hidden = false;
        const top = rect.top + window.scrollY - tool.offsetHeight - 8;
        tool.style.top = `${Math.max(8, top)}px`;
        tool.style.left = `${Math.max(10, rect.left + window.scrollX + rect.width / 2 - tool.offsetWidth / 2)}px`;
    };

    // 桌面：selectionchange + mouseup；手机：长按选中后 touchend 再兜一次
    document.addEventListener('selectionchange', showTool);
    article.addEventListener('mouseup', () => setTimeout(showTool, 0));
    article.addEventListener('touchend', () => setTimeout(showTool, 260));
    article.addEventListener('keyup', showTool);

    // 同一个选区，两个去处：评论进右栏、注释进弹窗。先把选区和引文算好再分叉
    const currentAnchor = () => {
        const quote = lastQuote || (window.getSelection() ? window.getSelection().toString().trim() : '');
        const index = lastRange ? blockOf(lastRange.startContainer) : -1;
        const block = index >= 0 ? blocks[index] : null;
        const blockText = textOf(block);
        const at = blockText.indexOf(quote);
        return {
            kind: 'text',
            quote,
            prefix: at > 0 ? blockText.slice(Math.max(0, at - 20), at) : '',
            suffix: at >= 0 ? blockText.slice(at + quote.length, at + quote.length + 20) : '',
            block: index,
            range: lastRange ? lastRange.cloneRange() : null,
        };
    };

    // 隐藏：把选中的字包进一个 hid span，序列化时变成 %%...%%，保存后对人就是模糊或不存在。
    // 反过来（选中的字已经在隐藏区里）就是把这几段 hid 拆掉、还原成普通正文。
    hidBtn.addEventListener('click', () => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return;
        const range = sel.getRangeAt(0);

        if (hidBtn.dataset.mode === 'show') {
            const targets = [...article.querySelectorAll('.hid')].filter((h) => range.intersectsNode(h));
            for (const h of targets) {
                const parent = h.parentNode;
                if (!parent) continue;
                while (h.firstChild) parent.insertBefore(h.firstChild, h);
                parent.removeChild(h);
            }
            hideTool();
            sel.removeAllRanges();
            lastQuote = '';
            lastRange = null;
            if (article && article.dataset) {
                article.dispatchEvent(new Event('input', { bubbles: true }));
            }
            return;
        }

        // 只支持同一段里面选，跨段的选区包一个 span 会把段落结构弄乱
        if (blockOf(range.startContainer) !== blockOf(range.endContainer)) {
            hideTool();
            return;
        }
        const span = document.createElement('span');
        span.className = 'hid';
        span.appendChild(range.extractContents());
        range.insertNode(span);
        hideTool();
        sel.removeAllRanges();
        lastQuote = '';
        lastRange = null;
        // 走正文编辑那套自动保存
        if (article && article.dataset) {
            article.dispatchEvent(new Event('input', { bubbles: true }));
        }
    });

    // 列表：选中的这一行变成列表项；本来就是列表项的，点一下变回普通段落
    listBtn.addEventListener('click', () => {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        const block = blockForList(sel.getRangeAt(0).startContainer);
        if (!block) return;
        const parent = block.parentElement;
        if (block.tagName === 'LI') {
            const p = document.createElement('p');
            if (parent && parent.classList && parent.classList.contains('cmt-block-host')) {
                p.classList.add('cmt-block-host');
            }
            while (block.firstChild) p.appendChild(block.firstChild);
            // 段落必须落在列表外面：先塞进 ul 再删空 ul，会把刚搬过去的正文一起删掉
            if (parent && (parent.tagName === 'UL' || parent.tagName === 'OL')) {
                parent.before(p);
                block.remove();
                if (!parent.querySelector('li')) {
                    parent.remove();
                }
            } else {
                block.replaceWith(p);
            }
        } else {
            const ul = document.createElement('ul');
            const li = document.createElement('li');
            if (block.className) ul.className = block.className;
            while (block.firstChild) li.appendChild(block.firstChild);
            ul.appendChild(li);
            block.replaceWith(ul);
        }
        hideTool();
        sel.removeAllRanges();
        if (article && article.dataset) {
            article.dispatchEvent(new Event('input', { bubbles: true }));
        }
    });

    toolBtn.addEventListener('click', () => {
        const anchor = currentAnchor();
        const { quote } = anchor;
        // 只收工具条，不动选区：那段字要一直高亮着，用户才知道自己在评论哪一段。
        // 工具条不会因为 focus 挪进 textarea 再弹出来——showTool 里认 openWith 这一段
        hideTool();
        lastQuote = '';
        lastRange = null;
        if (!quote) {
            openWith = '';
            unpaintAnchor();
            return;
        }
        openWith = quote;
        openForm(anchor);
    });

    annBtn.addEventListener('click', () => {
        if (!pop) return;
        const anchor = currentAnchor();
        const { quote } = anchor;
        hideTool();
        lastQuote = '';
        lastRange = null;
        if (!quote) {
            unpaintAnchor();
            return;
        }
        const rect = anchor.range ? anchor.range.getBoundingClientRect() : null;
        // 右栏的评论框开着就先收起来，别两个输入框同时开着
        if (form && !form.hidden) closeForm();
        closePop();
        openPop(anchor, rect);
    });

    // 点空白处要把工具条和选区一起收掉。
    // 有些位置（按钮、块间距、容器边缘）浏览器不会自己清掉旧选区，mouseup 之后 showTool
    // 看到选区还在，又把工具条画回来——所以要自己判断「按下到松开之间有没有产生新选区」。
    let down = null;
    const selected = () => (window.getSelection() ? window.getSelection().toString() : '');

    const onDown = (e) => {
        if (tool.contains(e.target)) return;
        down = { x: e.clientX || 0, y: e.clientY || 0, text: selected() };
        hideTool();
    };

    const onUp = (e) => {
        if (!down) return;
        const moved = Math.abs((e.clientX || 0) - down.x) + Math.abs((e.clientY || 0) - down.y) > 4;
        const same = selected() === down.text;
        down = null;
        if (moved) return; // 拖选，交给 showTool
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
            hideTool();
            return;
        }
        if (same) {
            // 只是点了一下空白，旧选区还原样挂着：手动清掉
            sel.removeAllRanges();
            hideTool();
        }
    };

    document.addEventListener('mousedown', onDown);
    document.addEventListener('mouseup', onUp);
    document.addEventListener('touchstart', onDown, { passive: true });
    document.addEventListener('touchend', onUp, { passive: true });
    // 滚动时工具条别跟着飘
    window.addEventListener('scroll', hideTool, { passive: true });


    // ---------- 已有评论标回正文 ----------
    const threads = [...pane.querySelectorAll('.cmt-thread')];

    const focusThread = (thread) => {
        if (!thread) return;
        pane.dispatchEvent(new Event('show-comments'));
        pane.querySelectorAll('.cmt-thread.on').forEach((el) => el.classList.remove('on'));
        thread.classList.add('on');
        thread.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        thread.animate?.([{ background: 'var(--accent-soft)' }, { background: 'transparent' }], 900);
    };

    const markText = (thread, cls, tip, onHit, loose) => {
        const quote = thread.dataset.quote || '';
        if (!quote) return true;
        const prefix = loose ? '' : (thread.dataset.prefix || '');
        const suffix = loose ? '' : (thread.dataset.suffix || '');

        const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
                for (let el = node.parentElement; el && el !== article; el = el.parentElement) {
                    if (['PRE', 'CODE', 'SCRIPT', 'STYLE'].includes(el.tagName)) return NodeFilter.FILTER_REJECT;
                    // 已经标过（评论 / 注释）的就不再套一层
                    if (el.classList.contains('cmt-mark') || el.classList.contains('ann-mark')) {
                        return NodeFilter.FILTER_REJECT;
                    }
                }
                return NodeFilter.FILTER_ACCEPT;
            },
        });

        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);

        for (const node of nodes) {
            const value = node.nodeValue;
            let from = 0;
            while (from <= value.length) {
                const at = value.indexOf(quote, from);
                if (at < 0) break;
                if (prefix && value.slice(Math.max(0, at - prefix.length), at) !== prefix) {
                    from = at + 1;
                    continue;
                }
                if (suffix && value.slice(at + quote.length, at + quote.length + suffix.length) !== suffix) {
                    from = at + 1;
                    continue;
                }
                const range = document.createRange();
                range.setStart(node, at);
                range.setEnd(node, at + quote.length);
                const span = document.createElement('span');
                span.className = cls;
                span.title = tip;
                try {
                    range.surroundContents(span);
                } catch (e) {
                    return true;
                }
                span.addEventListener('click', onHit);
                return true;
            }
        }
        return false;
    };

    threads.forEach((thread) => {
        const kind = thread.dataset.kind || 'text';
        const index = thread.dataset.block;
        if (kind === 'block' && index !== '' && blocks[Number(index)]) {
            const block = blocks[Number(index)];
            block.classList.add('cmt-block-mark');
            block.addEventListener('click', (e) => {
                if (e.target.closest('.cmt-block-btn')) return;
                focusThread(thread);
            });
        } else {
            const hit = () => focusThread(thread);
            if (!markText(thread, 'cmt-mark', '有评论', hit, false)) {
                markText(thread, 'cmt-mark', '有评论', hit, true);
            }
        }
    });

    // ---------- 已有注释标回正文（短虚下划线，点开弹窗）----------
    const annThreads = annData ? [...annData.querySelectorAll('.ann-thread')] : [];
    annThreads.forEach((thread) => {
        const anchor = {
            kind: thread.dataset.kind || 'text',
            quote: thread.dataset.quote || '',
            block: thread.dataset.block || '',
            prefix: thread.dataset.prefix || '',
            suffix: thread.dataset.suffix || '',
            range: null,
        };
        const hit = (e) => {
            e.stopPropagation();
            hideAnnTip();
            // 同一处再点：打开浮窗改这一条注释（一段文字只留一条）
            const rect = e.currentTarget.getBoundingClientRect();
            if (form && !form.hidden) closeForm();
            openPop(anchor, rect, thread);
        };
        const blockIndex = anchor.block === '' ? -1 : Number(anchor.block);
        if (anchor.kind === 'block' && blockIndex >= 0 && blocks[blockIndex]) {
            // 整段 / 代码块上的注释：左边一条点线
            const block = blocks[blockIndex];
            block.classList.add('ann-block-mark');
            block.addEventListener('click', (e) => {
                if (e.target.closest('.cmt-block-btn') || e.target.closest('.ann-pop')) return;
                const sel = window.getSelection();
                if (sel && !sel.isCollapsed) return; // 正在选字，别弹窗打断
                hit(e);
            });
            return;
        }
        if (!markText(thread, 'ann-mark', '有注释', hit, false)) {
            markText(thread, 'ann-mark', '有注释', hit, true);
        }
    });

    // ---------- 注释的浮窗 ----------
    // 鼠标停在带注释的字上，先像术语解释那样浮出内容；点一下才进编辑面板。
    // 手机上没有悬停，照旧点一下开面板。
    const annTip = document.createElement('div');
    annTip.className = 'gl-tip ann-tip';
    document.body.appendChild(annTip);

    const normText = (s) => String(s || '').replace(/\s+/g, '');
    const threadByQuote = (q) => {
        const key = normText(q);
        if (!key) return null;
        return annThreads.find((t) => normText(t.dataset.quote) === key) || null;
    };

    const placeAnnTip = (el) => {
        const r = el.getBoundingClientRect();
        const w = annTip.offsetWidth;
        const h = annTip.offsetHeight;
        let left = r.left + r.width / 2 - w / 2;
        left = Math.max(12, Math.min(left, window.innerWidth - w - 12));
        let top = r.bottom + 8;
        if (top + h > window.innerHeight - 12) top = Math.max(12, r.top - h - 8);
        annTip.style.left = Math.round(left) + 'px';
        annTip.style.top = Math.round(top) + 'px';
    };

    const showAnnTip = (mark) => {
        const thread = threadByQuote(mark.textContent);
        if (!thread) return;
        const cards = [...thread.querySelectorAll('.cmt-card')];
        if (!cards.length) return;
        annTip.textContent = '';
        cards.slice(0, 3).forEach((card) => {
            const item = document.createElement('div');
            item.className = 'ann-tip-item';
            const text = card.querySelector('.cmt-text');
            const body = document.createElement('p');
            body.className = 'ann-tip-text';
            body.textContent = text ? text.textContent : '';
            item.appendChild(body);
            annTip.appendChild(item);
        });
        annTip.classList.add('on');
        placeAnnTip(mark);
    };

    const hideAnnTip = () => annTip.classList.remove('on');

    article.addEventListener('mouseover', (e) => {
        const mark = e.target.closest && e.target.closest('.ann-mark');
        if (mark) showAnnTip(mark);
        else if (e.target.closest && !e.target.closest('.ann-tip')) hideAnnTip();
    });

    article.addEventListener('mouseout', (e) => {
        const mark = e.target.closest && e.target.closest('.ann-mark');
        if (!mark) return;
        if (e.relatedTarget && mark.contains(e.relatedTarget)) return;
        hideAnnTip();
    });
    window.addEventListener('scroll', hideAnnTip, { passive: true });
    // ---------- 重点高亮：选中文字 → 挑颜色 → 正文里留一层底纹 ----------
    // 只给自己看（服务端按 user_id 过滤）。底纹用 Custom Highlight API 画，正文 DOM 不动，
    // 所以不会和评论 / 注释那些 span 打架；点已标过的文字时浮出换色 / 删除的小面板。
    if (HL_ON) {
        const addUrl = hlData.dataset.add || '';

        // 已经画上的：{id, color, range, anchor}
        const painted = [];

        const repaint = () => {
            HL_COLORS.forEach((c) => {
                try {
                    CSS.highlights.delete(`hl-${c}`);
                } catch (e) {}
            });
            HL_COLORS.forEach((c) => {
                const ranges = painted.filter((h) => h.color === c && h.range).map((h) => h.range);
                if (!ranges.length) return;
                try {
                    CSS.highlights.set(`hl-${c}`, new Highlight(...ranges));
                } catch (e) {}
            });
        };

        // 正文里找引文：先带前后文精确匹配，找不到再只按原文找（和评论那套一致）
        const findRange = (anchor) => {
            const quote = anchor.quote || '';
            if (!quote) return null;
            const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT, {
                acceptNode(node) {
                    if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
                    for (let el = node.parentElement; el && el !== article; el = el.parentElement) {
                        if (['PRE', 'CODE', 'SCRIPT', 'STYLE'].indexOf(el.tagName) >= 0) {
                            return NodeFilter.FILTER_REJECT;
                        }
                    }
                    return NodeFilter.FILTER_ACCEPT;
                },
            });
            const nodes = [];
            while (walker.nextNode()) nodes.push(walker.currentNode);
            const attempt = (prefix, suffix) => {
                for (const node of nodes) {
                    const value = node.nodeValue;
                    let from = 0;
                    while (from <= value.length) {
                        const at = value.indexOf(quote, from);
                        if (at < 0) break;
                        if (prefix && value.slice(Math.max(0, at - prefix.length), at) !== prefix) {
                            from = at + 1;
                            continue;
                        }
                        if (suffix && value.slice(at + quote.length, at + quote.length + suffix.length) !== suffix) {
                            from = at + 1;
                            continue;
                        }
                        const range = document.createRange();
                        range.setStart(node, at);
                        range.setEnd(node, at + quote.length);
                        return range;
                    }
                }
                return null;
            };
            return attempt(anchor.prefix || '', anchor.suffix || '') || attempt('', '');
        };

        const post = async (url, data) => {
            try {
                const res = await App.post(url, data);
                if (!res.ok) return '';
                return (await res.text()).trim();
            } catch (e) {
                return '';
            }
        };

        const clearSelection = () => {
            const sel = window.getSelection();
            if (sel) sel.removeAllRanges();
        };

        // 标一处：当前选区立刻画上，同时把锚点存到服务端
        const mark = async (color) => {
            if (!addUrl) return;
            const anchor = currentAnchor();
            const quote = anchor.quote;
            if (!quote) return;
            const fields = {
                quote,
                anchorKind: anchor.kind,
                blockIndex: anchor.block,
                prefix: anchor.prefix,
                suffix: anchor.suffix,
            };
            hideTool();
            hlRow.hidden = true;
            clearSelection();
            const id = await post(addUrl, { ...fields, color });
            if (!id || id === '0') return;
            const range = anchor.range || findRange(anchor);
            // 同一段再标一次是同一条记录（服务端按锚点去重），别再叠一层
            const same = painted.find((rec) => String(rec.id) === String(id));
            if (same) {
                same.color = color;
                same.range = range || same.range;
            } else {
                painted.push({ id, color, range, anchor: fields });
            }
            repaint();
        };

        hlBtn.addEventListener('click', () => {
            hlRow.hidden = !hlRow.hidden;
        });
        hlRow.addEventListener('click', (e) => {
            const dot = e.target.closest('.hl-dot');
            if (dot) mark(dot.dataset.color);
        });

        // 点已有高亮：浮出换色 / 删除的小面板
        const caretAt = (x, y) => {
            if (document.caretRangeFromPoint) {
                const r = document.caretRangeFromPoint(x, y);
                return r ? { node: r.startContainer, offset: r.startOffset } : null;
            }
            if (document.caretPositionFromPoint) {
                const p = document.caretPositionFromPoint(x, y);
                return p ? { node: p.offsetNode, offset: p.offset } : null;
            }
            return null;
        };

        const inside = (range, pos) => {
            try {
                const probe = document.createRange();
                probe.setStart(pos.node, pos.offset);
                probe.collapse(true);
                return range.compareBoundaryPoints(Range.START_TO_START, probe) <= 0
                    && range.compareBoundaryPoints(Range.END_TO_END, probe) >= 0;
            } catch (e) {
                return false;
            }
        };

        const pop = document.createElement('div');
        pop.className = 'hl-pop';
        pop.hidden = true;
        const popRow = document.createElement('div');
        popRow.className = 'hl-row';
        HL_COLORS.forEach((c) => popRow.appendChild(swatch(c)));
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'hl-del';
        delBtn.textContent = '删除';
        pop.appendChild(popRow);
        pop.appendChild(delBtn);
        document.body.appendChild(pop);

        let target = null;

        const closePop = () => {
            pop.hidden = true;
            target = null;
        };

        const openPop = (rec, x, y) => {
            target = rec;
            pop.hidden = false;
            popRow.querySelectorAll('.hl-dot').forEach((d) => {
                d.classList.toggle('on', d.dataset.color === rec.color);
            });
            const box = pop.getBoundingClientRect();
            const left = Math.min(Math.max(10, x - box.width / 2), window.innerWidth - box.width - 10);
            let top = y + 12;
            if (top + box.height > window.innerHeight - 10) {
                top = y - box.height - 12;
            }
            pop.style.left = `${Math.round(left)}px`;
            pop.style.top = `${Math.round(Math.max(10, top))}px`;
        };

        pop.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
        });

        popRow.addEventListener('click', async (e) => {
            const dot = e.target.closest('.hl-dot');
            if (!dot || !target || dot.dataset.color === target.color) return;
            const color = dot.dataset.color;
            const rec = target;
            closePop();
            // 同一段文字再标一次就是换色（服务端按锚点去重，返回的还是原来那条）
            await post(addUrl, { ...rec.anchor, color });
            rec.color = color;
            repaint();
        });

        delBtn.addEventListener('click', async () => {
            if (!target) return;
            const rec = target;
            const url = `${addUrl.replace(/\/$/, '')}/${rec.id}/delete`;
            closePop();
            const index = painted.indexOf(rec);
            if (index >= 0) painted.splice(index, 1);
            repaint();
            await post(url, {});
        });

        article.addEventListener('click', (e) => {
            if (!painted.length) {
                closePop();
                return;
            }
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed) return; // 正在选字，别弹面板
            const pos = caretAt(e.clientX, e.clientY);
            if (!pos) {
                closePop();
                return;
            }
            const hits = painted.filter((rec) => rec.range && inside(rec.range, pos));
            if (!hits.length) {
                closePop();
                return;
            }
            openPop(hits[hits.length - 1], e.clientX, e.clientY);
        });

        document.addEventListener('mousedown', (e) => {
            if (!pop.hidden && !pop.contains(e.target)) closePop();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closePop();
        });
        window.addEventListener('scroll', closePop, { passive: true });

        // 进来先把已有高亮画上
        [...hlData.querySelectorAll('.hl-item')].forEach((el) => {
            const anchor = {
                quote: el.dataset.quote || '',
                prefix: el.dataset.prefix || '',
                suffix: el.dataset.suffix || '',
            };
            const range = findRange(anchor);
            if (!range) return;
            painted.push({
                id: el.dataset.id,
                color: el.dataset.color || 'yellow',
                range,
                anchor: {
                    quote: anchor.quote,
                    anchorKind: el.dataset.kind || 'text',
                    blockIndex: el.dataset.block || '',
                    prefix: anchor.prefix,
                    suffix: anchor.suffix,
                },
            });
        });
        repaint();
    }
})();
