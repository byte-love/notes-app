(() => {
    const open = document.querySelector('[data-archives]'), dialog = document.querySelector('#note-archives');
    if (!open || !dialog) return;
    const find = selector => dialog.querySelector(selector);
    const form = find('form'), f = form.elements, status = find('[role=status]'), submit = find('[type=submit]');
    const close = find('[type=button]'), link = find('a'), progress = find('progress'), fields = find('fieldset');
    const url = dialog.dataset.url, list = find('#archive-list');
    let notes = [], visible = [], selected = new Set(), session, job, timer;

    async function request(path, init) {
        const response = await fetch(url + path, {cache:'no-store', ...init});
        const result = await response.json().catch(() => null);
        if (!response.ok || !result) throw new Error(result?.message || '请求已过期，请关闭后重新打开。');
        return result;
    }
    const discard = id => App.post(url+'/'+id+'/discard',{}, {keepalive:true}).catch(() => {});
    function clearPassword() { f.secret.value = f.repeatSecret.value = ''; }
    function fail(err) {
        fields.hidden = fields.disabled = progress.hidden = submit.disabled = false;
        status.classList.add('error');
        status.textContent = err instanceof TypeError ? '网络连接中断，请重试。' : err.message;
        close.textContent = '取消';
    }
    function drawList() {
        const keyword = f.keyword.value.trim().toLowerCase();
        visible = notes.filter(n => (n.title+' '+n.categoryName).toLowerCase().includes(keyword));
        const fragment = document.createDocumentFragment();
        for (const note of visible) {
            const label = document.createElement('label'), check = document.createElement('input');
            check.type = 'checkbox';
            check.value = note.id;
            check.checked = selected.has(note.id);
            const category = document.createElement('small');
            category.textContent = note.categoryName+(note.supplement ? ' · 补充' : '');
            label.append(check, document.createTextNode(note.title), category);
            fragment.append(label);
        }
        list.replaceChildren(fragment);
        if (!visible.length) list.textContent = '没有匹配的笔记';
    }
    function update() {
        const full = f.mode.value === 'backup', custom = f.scope.value === 'selected';
        const encrypt = full && f.encrypt.checked;
        find('#archive-batch').hidden = full;
        find('#archive-picker').hidden = !custom;
        find('#archive-backup').hidden = !full;
        find('#archive-password').hidden = !encrypt;
        f.secret.disabled = f.repeatSecret.disabled = !encrypt;
        f.secret.required = f.repeatSecret.required = encrypt;
        if (!encrypt) clearPassword();
        const hits = visible.filter(n => selected.has(n.id)).length;
        f.visible.checked = hits > 0 && hits === visible.length;
        f.visible.indeterminate = hits > 0 && hits < visible.length;
        f.visible.disabled = !visible.length;
        const count = full ? notes.length : custom ? selected.size :
            notes.filter(n => !n.supplement && (f.scope.value === 'all' || n.category === Number(f.scope.value))).length;
        submit.disabled = count === 0;
        status.classList.remove('error');
        status.textContent = full ? '共 '+count+' 篇 · '+(encrypt ? '加密备份' : '未加密，请妥善保管') :
            '已选 '+count+' 篇 · 每篇一个文件，按分类打包';
        find('#archive-hint').textContent = (f.annotations.checked || f.privateText.checked ? '包含私人内容，分享前请核对。' :
            '默认不带个人注解和隐藏文字。') + (custom ? '' : '补充卡片可在自选列表单独勾选。') +
            (f.format.value === 'pdf' ? 'PDF 逐篇排版，篇数多时请分批。' : '');
    }
    open.onclick = async () => {
        const current = session = {};
        form.reset();
        selected.clear();
        fields.hidden = progress.hidden = link.hidden = true;
        fields.disabled = submit.hidden = false;
        submit.disabled = true;
        link.removeAttribute('href');
        status.classList.remove('error');
        close.textContent = '取消';
        status.textContent = '正在读取笔记列表…';
        dialog.showModal();
        try {
            const data = await request('');
            if (current !== session) return;
            notes = data;
            const active = notes.find(n => n.id === Number(dialog.dataset.current));
            if (active) selected.add(active.id);
            f.scope.options.length = 2;
            const groups = new Map();
            for (const n of notes) if (!n.supplement) {
                if (!groups.has(n.category)) groups.set(n.category,{name:n.categoryName,count:0});
                groups.get(n.category).count++;
            }
            for (const [id, group] of groups) {
                const prefix = id === active?.category ? '当前分类 · ' : '';
                f.scope.add(new Option(prefix+group.name+'（'+group.count+'）',id));
            }
            if (active && !active.supplement) f.scope.value = String(active.category);
            fields.hidden = false;
            drawList();
            update();
        } catch (err) {
            if (current !== session) return;
            status.textContent = err.message;
            submit.hidden = true;
        }
    };
    f.keyword.oninput = () => { drawList(); update(); };
    form.onkeydown = e => { if (e.target === f.keyword && e.key === 'Enter') e.preventDefault(); };
    form.onchange = e => {
        const box = e.target;
        if (list.contains(box)) {
            if (box.checked) selected.add(Number(box.value));
            else selected.delete(Number(box.value));
        } else if (box === f.visible) {
            for (const n of visible) {
                if (box.checked) selected.add(n.id);
                else selected.delete(n.id);
            }
            drawList();
        }
        update();
    };
    close.onclick = () => dialog.close();
    dialog.onclose = () => {
        session = null;
        clearTimeout(timer);
        if (job) discard(job);
        job = null;
        clearPassword();
        notes = visible = [];
        list.replaceChildren();
    };
    form.onsubmit = async event => {
        event.preventDefault();
        if (submit.disabled || submit.hidden) return;
        const current = session;
        try {
            if (!document.dispatchEvent(new Event('before-note-export',{cancelable:true})) ||
                document.querySelector('#body-editor:not([hidden])')) throw new Error('请先确认正文已保存，再导出。');
            const full = f.mode.value === 'backup', scope = f.scope.value;
            const options = {
                scope:full ? 'backup' : ['selected','all'].includes(scope) ? scope : 'category',
                category:Number(scope) || 0, ids:scope === 'selected' && !full ? [...selected] : [],
                format:full ? 'md' : f.format.value, pictures:f.pictures.checked,
                annotations:f.annotations.checked, hidden:f.privateText.checked
            };
            if (full && f.encrypt.checked) {
                if (f.secret.value !== f.repeatSecret.value) throw new Error('两次输入的密码不一致。');
                options.encrypted = true;
                options.password = f.secret.value;
            }
            clearPassword();
            submit.disabled = fields.disabled = fields.hidden = true;
            status.classList.remove('error');
            status.textContent = '正在准备文件…';
            const pending = request('',{method:'POST',headers:{'Content-Type':'application/json',
                'X-CSRF-TOKEN':App.csrf()},body:JSON.stringify(options)});
            delete options.password;
            let data = await pending;
            if (current !== session) return discard(data.id);
            job = data.id;
            while (data.state === 'working') {
                progress.hidden = false;
                progress.max = data.total;
                progress.value = data.done;
                status.textContent = '正在打包 '+data.done+' / '+data.total+'，请保持此窗口打开。';
                await new Promise(resolve => setTimeout(resolve,1200));
                if (current !== session) return;
                data = await request('/'+job);
                if (current !== session) return;
            }
            if (data.state !== 'ready') throw new Error(data.message);
            progress.hidden = submit.hidden = true;
            const size = data.bytes < 1048576 ? Math.ceil(data.bytes/1024)+' KB' : (data.bytes/1048576).toFixed(1)+' MB';
            status.textContent = '已生成 '+size+'，请在 10 分钟内下载。关闭窗口会清理临时文件。'+
                (data.warnings ? '有 '+data.warnings+' 项未完整导出，请查看包内「缺失清单」。' : '');
            close.textContent = '关闭';
            link.href = url+'/'+job+'/download';
            link.hidden = false;
            link.focus();
            timer = setTimeout(() => {
                link.hidden = true;
                status.textContent = '下载已过期，请关闭后重新生成。';
            },600000);
        } catch (err) {
            if (current !== session) return;
            if (job) discard(job);
            job = null;
            fail(err);
        }
    };
})();
