(() => {
    const panel = document.querySelector('#note-check'), open = document.querySelector('.check-open');
    if (!panel) return;
    const $ = query => panel.querySelector(query);
    const list = $('#nc-list'), form = $('#nc-search'), log = $('#nc-log'), focus = $('#nc-focus');
    const report = $('#nc-report'), status = $('[role=status]'), error = $('[role=alert]');
    const go = $('.nc-go'), back = $('.nc-back'), scroll = $('.nc-scroll');
    const account = document.querySelector('meta[name="user-name"]').content;
    const page = document.querySelector('[data-note-slug]')?.dataset;
    const storage = 'saved-check:' + account;
    let preview, busy = false, saved, active, timer, generation = 0;
    let card, panelRevision = 0;
    const endpoint = slug => App.root + '/api/agent/check/' + encodeURIComponent(slug);
    function el(tag, text, cls) {
        const node = document.createElement(tag);
        node.textContent = text;
        if (cls) node.className = cls;
        return node;
    }
    function sourceLink(s) {
        const a = el('a', '', 'nc-source');
        a.append(el('span',s.title));
        a.title = '打开原文 · ' + s.title;
        a.href = App.root + s.path;
        a.target = '_blank';
        a.rel = 'noopener';
        return a;
    }
    function detail(s, label) {
        const d = el('details','');
        d.append(el('summary',label),el('p',s.text,'nc-text'),sourceLink(s));
        return d;
    }
    const selected = () => Array.from(list.querySelectorAll('input:checked'), node => node.value);
    function update() {
        const count = selected().length;
        go.disabled = busy || !preview || !count || count > 4;
        if (busy || !report.hidden) return;
        if (preview && !preview.choices.length) { status.textContent = '未调用 AI'; return; }
        status.textContent = !preview ? '查找资料无需调用 AI' : count > 4 ? '最多选 4 份资料' :
            count ? '当前笔记摘录与所选 ' + count + ' 份摘录将交给 DeepSeek 核对，使用助手额度。' : '请选择 1 至 4 份对照资料。';
    }
    function invalidate() {
        preview = null;
        list.replaceChildren();
        error.hidden = true;
        update();
    }
    function choices(data) {
        preview = data;
        list.replaceChildren(detail(data.target, '查看本次检查的原文摘录'));
        if (!data.choices.length) {
            list.append(el('p','没有找到可对照的资料。换个关键词，或先补充相关笔记。','nc-empty'));
            return;
        }
        list.append(el('h3','选择对照资料'));
        const first = data.choices[0];
        for (const s of data.choices) {
            const row = el('div','','nc-choice'), label = el('label',''), box = document.createElement('input');
            box.type = 'checkbox';
            box.value = s.key;
            box.checked = !!active || s === first;
            const col = el('span','');
            col.append(el('small',(s.release ? '本站版本记录' : '我的笔记') + '  ·  ' + s.date),el('strong',s.title));
            label.append(box,col);
            row.append(label,detail(s,'摘录'));
            list.append(row);
        }
    }
    function quote(e, label, date) {
        const node = el('div','','nc-quote');
        const meta = el('div','','nc-row');
        meta.append(el('strong',label),el('small',date));
        node.append(meta,sourceLink(e),el('blockquote',e.quote));
        return node;
    }
    function show(data) {
        form.hidden = list.hidden = go.hidden = true;
        report.hidden = back.hidden = false;
        const statuses = {outdated:active ? '旧笔记可能过时' : '可能过时',conflict:'说法冲突',uncertain:'待核实'};
        const n = data.findings.length;
        report.replaceChildren(el('div','已对照 ' + data.compared + ' 份资料  ·  ' +
            (n ? n+' 处需要核对' : '未发现明确矛盾'),'nc-meta'));
        if (!n) report.append(el('p','本次仅检查了所选摘录。未发现差异不代表整篇笔记都符合现状。','nc-empty'));
        const groups = new Map();
        for (const f of data.findings) {
            const key = JSON.stringify([f.other.path, f.other.title, f.date]);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(f);
        }
        let index = 0;
        for (const items of groups.values()) {
            const group = el('section','','nc-group'), header = el('h3','');
            const first = items[0];
            header.append(el('span',first.release ? '版本记录' : '对照笔记','nc-kind'),
                el('span',first.other.title),el('small',items.length + ' 处'));
            group.append(header);
            for (const f of items) group.append(finding(f,++index,statuses[f.status]));
            report.append(group);
        }
        if (active && active === saved) {
            active.result = data;
            renderHint();
        }
        status.textContent = 'AI 判断仅供核对，原笔记未改动。';
        go.textContent = '保留原文';
        go.hidden = go.disabled = false;
        scroll.scrollTop = 0;
    }
    function finding(f,index,statusText) {
        const block = el('details','','nc-finding'), heading = el('summary','');
        block.open = index === 1;
        heading.append(el('span',String(index).padStart(2,'0'),'nc-index'),
            el('span',f.topic),el('span',statusText,'nc-tag '+f.status));
        const pair = el('div','','nc-pair');
        pair.append(quote(f.original,active ? '刚保存的笔记' : '当前笔记',preview.target.date),
            quote(f.other,f.release?'本站版本记录':active?'关联旧笔记':'对照笔记',f.date));
        block.append(heading,el('p',f.reason,'nc-reason'),pair);
        if (f.suggestion) {
            const suggestion = el('div','','nc-suggestion'), copy = el('button','复制建议');
            copy.type = 'button';
            copy.onclick = async () => {
                try { await navigator.clipboard.writeText(f.suggestion); copy.textContent = '已复制'; }
                catch { copy.textContent = '请选中文字复制'; }
            };
            const row = el('div','','nc-row');
            row.append(el('strong',active ? '旧笔记改写建议' : '当前笔记改写建议'),copy);
            suggestion.append(row,el('p',f.suggestion));
            block.append(suggestion);
        }
        return block;
    }
    async function request(check) {
        if (busy || (check && (!preview || (active && active !== saved)))) return;
        const revision = panelRevision;
        busy = true;
        error.hidden = true;
        form.querySelectorAll('button,input').forEach(n => n.disabled = true);
        list.inert = true;
        go.disabled = true;
        status.textContent = check ? 'DeepSeek 正在对照原文…' : '正在查找相关资料…';
        try {
            const headers = {'Content-Type':'application/json','X-CSRF-TOKEN':App.csrf()};
            const body = active ? {savedOffset:active.offset} : {focus:focus.value.trim(), releases:log.checked};
            if (check) {
                const key = localStorage.getItem('agent-key:' + account);
                if (!key) throw new Error('请先在右下角笔记助手的钥匙图标里设置 DeepSeek 密钥。');
                headers['X-Agent-Key'] = key;
                body.selected = selected();
                body.revision = preview.target.key;
            }
            const r = await fetch(endpoint(active?.slug || page.noteSlug),
                {method:'POST',headers,body:JSON.stringify(body),redirect:'error'});
            const data = await r.json().catch(() => null);
            if (revision !== panelRevision) return;
            if (active && active !== saved) throw new Error('内容已变化，请关闭后查看最新提醒。');
            if (!r.ok || !data) {
                if (r.status === 409 || r.status === 404) {
                    if (active && r.status === 409) {
                        schedule(active.slug,active.offset);
                        return;
                    }
                    if (active) {
                        card?.remove();
                        saved = null;
                        go.hidden = true;
                    }
                    invalidate();
                }
                throw new Error(data?.message || '检查失败，请重新登录或稍后重试。');
            }
            if (check) show(data); else choices(data);
        } catch (e) {
            if (revision !== panelRevision) return;
            error.textContent = e instanceof TypeError ? '连接失败，请检查网络或重新登录。' : e.message;
            error.hidden = false;
            error.scrollIntoView({block:'nearest'});
        } finally {
            busy = false;
            list.inert = false;
            form.querySelectorAll('button,input').forEach(n => n.disabled = false);
            if (report.hidden) update();
        }
    }
    function reset(item) {
        active = item;
        $('.nc-title').textContent = item ? item.data.target.title : page.noteTitle;
        focus.value = '';
        log.checked = !item && /byte-love/i.test(page?.noteTitle || '');
        form.hidden = !!item;
        list.hidden = go.hidden = false;
        report.hidden = back.hidden = true;
        report.replaceChildren();
        go.textContent = item ? '用 AI 核对' : '开始检查';
        invalidate();
        scroll.scrollTop = 0;
    }
    if (open) open.onclick = () => {
        panel.showModal();
        if (busy) return;
        if (active || !preview) { reset(null); request(false); }
    };
    $('.nc-close').onclick = () => panel.close();
    go.onclick = () => report.hidden ? request(true) : panel.close();
    back.onclick = () => {
        if (active) {
            if (active !== saved) { panel.close(); return; }
            reset(active);
            choices(active.data);
            update();
        } else { reset(null); request(false); }
    };
    focus.oninput = invalidate;
    log.onchange = () => { invalidate(); request(false); };
    form.onsubmit = event => { event.preventDefault(); invalidate(); request(false); };
    list.onchange = update;

    function action(text, onClick, style) {
        const button = el('button',text,style);
        button.type = 'button';
        button.onclick = onClick;
        return button;
    }
    function renderHint() {
        card?.remove();
        const item = saved;
        const {choices:refs, target} = item.data;
        if (!refs.length) return;
        card = el('aside','','nc-related');
        card.setAttribute('aria-label','保存后核对');
        const summary = el('div','','nc-summary');
        summary.setAttribute('role','status');
        const result = item.result;
        const headline = result ? result.findings.length ?
            result.findings.length + ' 处说法需要核对' : '本次未发现明确矛盾' :
            '已保存，找到 ' + refs.length + ' 篇相关笔记';
        summary.append(el('strong',headline));
        const sub = result ? result.findings[0]?.topic || '已对照 ' + result.compared + ' 篇笔记的摘录' :
            refs.map(s => '《' + s.title + '》').join('、');
        const here = item.slug === page?.noteSlug;
        summary.append(el('div',(here ? '' : target.title + ' · ') + sub,'nc-sub'));
        if (!result) summary.append(el('small','点击核对才会将摘录交给 DeepSeek，使用助手额度。'));
        const view = check => {
            if (busy || item !== saved) return;
            reset(item);
            choices(item.data);
            update();
            panel.showModal();
            if (result) show(result);
            else if (check) request(true);
        };
        const actions = el('div','','nc-actions');
        if (!result) actions.append(action('查看摘录',()=>view(false)));
        actions.append(action(result ? '查看结果' : '用 AI 核对',()=>view(true),'nc-primary'));
        const dismiss = action('×',()=>{ card.remove(); saved = null; },'nc-hide');
        dismiss.setAttribute('aria-label','忽略本次提醒');
        card.append(summary,actions,dismiss);
        const anchor = here && document.querySelector('.doc-head, article.project > h1, #study-content');
        if (anchor && anchor.getBoundingClientRect().bottom > 0 && anchor.id !== 'study-content') {
            anchor.after(card);
        } else {
            card.classList.add('nc-floating');
            document.body.append(card);
        }
    }

    // Only a saved slug and character offset survive a redirect/reload. No excerpts or API key.
    function remember(value) {
        try {
            if (value) sessionStorage.setItem(storage, JSON.stringify(value));
            else sessionStorage.removeItem(storage);
        } catch {}
    }
    // 只比较正文，忽略 Markdown 排版、链接地址和列表编号。原文仍由编辑器照常保存。
    const prose = text => text.replace(/^[ \t]*\d+[.)][ \t]+/gm, '')
        .replace(/\]\([^()\n]*\)/g, ']').replace(/[^\p{L}\p{N}]/gu, '');
    const minChanges = 20, idleMs = 60000;
    function substantial(a, b) {
        if (a === b) return false;
        if (Math.abs(a.length - b.length) >= minChanges) return true;
        let start = 0, endA = a.length, endB = b.length;
        while (start < endA && a[start] === b[start]) start++;
        while (endA > start && endB > start && a[endA-1] === b[endB-1]) { endA--; endB--; }
        const m = endA - start, n = endB - start;
        if (Math.max(m, n) < minChanges) return false;
        // 只算阈值以内的编辑距离，避免两处分散的错字被视为整段重写。
        const row = new Uint32Array(n + 1);
        for (let j = 0; j <= n; j++) row[j] = j;
        for (let i = 1; i <= m; i++) {
            const left = Math.max(1, i - minChanges + 1), right = Math.min(n, i + minChanges - 1);
            let diagonal = row[left - 1], best = minChanges;
            row[left - 1] = left === 1 ? i : minChanges;
            for (let j = left; j <= right; j++) {
                const above = row[j];
                row[j] = Math.min(above + 1, row[j-1] + 1, diagonal + (a[start+i-1] !== b[start+j-1]));
                diagonal = above;
                best = Math.min(best, row[j]);
            }
            if (best >= minChanges) return true;
        }
        return row[n] >= minChanges;
    }
    let editing;
    function schedule(slug, offset=0, delay=1600, edit) {
        if (!slug) return;
        const stamp = ++generation;
        clearTimeout(timer);
        card?.remove();
        saved = null;
        // A save may finish while the user is reading excerpts or waiting for a response.
        if (active || slug === page?.noteSlug) {
            panelRevision++;
            if (panel.open) {
                const query = focus.value, includeLog = log.checked;
                reset(active);
                focus.value = query;
                log.checked = includeLog;
                go.hidden = !!active;
                error.textContent = active ? '资料已变化，请关闭后查看最新提醒。' : '笔记已保存，请重新查找资料。';
                error.hidden = false;
            } else invalidate();
        }
        // 小改也使旧摘录失效。只在当前页面的内存中累计净变化，实际展示后才停止提醒。
        const bodySave = typeof edit?.body === 'string' && typeof edit.previous === 'string';
        if (bodySave) {
            const now = Date.now();
            if (!editing || editing.slug !== slug || now - editing.time >= idleMs) {
                editing = {slug, baseline:prose(edit.previous), shown:false};
            }
            editing.time = now;
            if (editing.shown || !substantial(editing.baseline, prose(edit.body))) {
                remember(null);
                return;
            }
        }
        offset = Math.min(200000,Math.max(0,Number(offset)||0));
        remember({slug,offset,time:Date.now()});
        timer = setTimeout(async () => {
            try {
                // Candidate retrieval is local to this site. Only request(true) may invoke the model.
                const response = await fetch(endpoint(slug),{
                    method:'POST',redirect:'error',body:JSON.stringify({savedOffset:offset}),
                    headers:{'Content-Type':'application/json','X-CSRF-TOKEN':App.csrf()}
                });
                if (stamp !== generation) return;
                if (!response.ok) throw new Error();
                const data = await response.json();
                if (stamp !== generation) return;
                remember(null);
                saved = {slug,offset,data};
                renderHint();
                if (bodySave && editing?.slug === slug) {
                    if (data.choices.length) editing.shown = true;
                    else editing = null;
                }
            } catch {
                if (stamp !== generation) return;
                remember(null);
                card = el('aside','','nc-related nc-floating');
                card.append(el('strong','笔记已保存，暂时无法查找相关笔记。'),
                    action('重试',()=>schedule(slug,offset,0)),
                    action('关闭',()=>card.remove()));
                document.body.append(card);
            }
        }, delay);
    }
    document.addEventListener('note-saved', event => {
        schedule(event.detail?.slug || page?.noteSlug,event.detail?.offset,1600,event.detail);
    });
    if (panel.dataset.saved) schedule(panel.dataset.saved,panel.dataset.offset,0);
    else {
        try {
            const pending = JSON.parse(sessionStorage.getItem(storage));
            if (pending && Date.now() - pending.time < 60000) schedule(pending.slug,pending.offset,200);
            else remember(null);
        } catch {}
    }
})();
