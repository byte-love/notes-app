(() => {
    const panel = document.querySelector('#note-check'), open = document.querySelector('.check-open');
    if (!panel || !open) return;
    const $ = query => panel.querySelector(query);
    const list = $('#nc-list'), form = $('#nc-search'), log = $('#nc-log'), focus = $('#nc-focus');
    const report = $('#nc-report'), status = $('[role=status]'), error = $('[role=alert]');
    const go = $('.nc-go'), back = $('.nc-back'), scroll = $('.nc-scroll');
    const account = document.querySelector('meta[name="user-name"]').content;
    log.checked = /byte-love/i.test($('.nc-title').textContent);
    let preview, busy = false;
    function el(tag, text, cls) {
        const node = document.createElement(tag);
        node.textContent = text;
        if (cls) node.className = cls;
        return node;
    }
    function sourceLink(s) {
        const a = el('a', s.title + ' ↗');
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
            box.checked = s === first;
            const col = el('span','');
            col.append(el('small',(s.release ? '本站版本记录' : '我的笔记') + '  ·  ' + s.date),el('strong',s.title));
            label.append(box,col);
            row.append(label,detail(s,'摘录'));
            list.append(row);
        }
    }
    function quote(e, label, date) {
        const node = el('div','','nc-quote');
        node.append(el('small',label + '  ·  ' + date),el('blockquote',e.quote),sourceLink(e));
        return node;
    }
    function show(data) {
        form.hidden = list.hidden = go.hidden = true;
        report.hidden = back.hidden = false;
        const statuses = {outdated:'可能过时',conflict:'说法冲突',uncertain:'待核实'};
        const n = data.findings.length;
        report.replaceChildren(el('div','已对照 ' + data.compared + ' 份资料  ·  ' +
            (n ? n+' 处需要核对' : '未发现明确矛盾'),'nc-meta'));
        if (!n) report.append(el('p','本次仅检查了所选摘录。未发现差异不代表整篇笔记都符合现状。','nc-empty'));
        for (const f of data.findings) {
            const block = el('section',''), heading = el('h3','');
            heading.append(el('span',statuses[f.status],'nc-tag '+f.status),el('span',f.topic));
            const pair = el('div','','nc-pair');
            pair.append(quote(f.original,'当前笔记',preview.target.date),
                quote(f.other,f.release?'本站版本记录':'对照笔记',f.date));
            block.append(heading,el('p',f.reason,'nc-reason'),pair);
            if (f.suggestion) {
                const suggestion = el('div','','nc-suggestion'), copy = el('button','复制建议');
                copy.type = 'button';
                copy.onclick = async () => {
                    try { await navigator.clipboard.writeText(f.suggestion); copy.textContent = '已复制'; }
                    catch { copy.textContent = '请选中文字复制'; }
                };
                const row = el('div','','nc-row');
                row.append(el('strong','建议改写'),copy);
                suggestion.append(row,el('p',f.suggestion));
                block.append(suggestion);
            }
            report.append(block);
        }
        status.textContent = 'AI 判断仅供核对，原笔记未改动。';
        go.textContent = '保留原文';
        go.hidden = go.disabled = false;
        scroll.scrollTop = 0;
    }
    async function request(check) {
        if (busy) return;
        busy = true;
        error.hidden = true;
        form.querySelectorAll('button,input').forEach(n => n.disabled = true);
        list.inert = true;
        go.disabled = true;
        status.textContent = check ? 'DeepSeek 正在对照原文…' : '正在查找相关资料…';
        try {
            const headers = {'Content-Type':'application/json','X-CSRF-TOKEN':App.csrf()};
            const body = {focus:focus.value.trim(), releases:log.checked};
            if (check) {
                const key = localStorage.getItem('agent-key:' + account);
                if (!key) throw new Error('请先在右下角笔记助手的钥匙图标里设置 DeepSeek 密钥。');
                headers['X-Agent-Key'] = key;
                body.selected = selected();
                body.revision = preview.target.key;
            }
            const r = await fetch(App.root + '/api/agent/check/' + encodeURIComponent(panel.dataset.slug),
                {method:'POST',headers,body:JSON.stringify(body),redirect:'error'});
            const data = await r.json().catch(() => null);
            if (!r.ok || !data) {
                if (r.status === 409 || r.status === 404) invalidate();
                throw new Error(data?.message || '检查失败，请重新登录或稍后重试。');
            }
            if (check) show(data); else choices(data);
        } catch (e) {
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
    open.onclick = () => {
        panel.showModal();
        if (!preview && !busy) request(false);
    };
    $('.nc-close').onclick = () => panel.close();
    go.onclick = () => report.hidden ? request(true) : panel.close();
    back.onclick = () => {
        form.hidden = list.hidden = false;
        report.hidden = back.hidden = true;
        go.textContent = '开始检查';
        scroll.scrollTop = 0;
        invalidate();
        request(false);
    };
    focus.oninput = invalidate;
    log.onchange = () => { invalidate(); request(false); };
    form.onsubmit = event => { event.preventDefault(); invalidate(); request(false); };
    list.onchange = update;
})();
