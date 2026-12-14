(() => {
    const dialog = document.querySelector('#drill');
    const opener = document.querySelector('.drill-open');
    if (!dialog) return;
    const inline = dialog.classList.contains('drill-inline');
    if (!inline && !opener) return;
    const get = id => dialog.querySelector('#drill-' + id);
    const content = get('content'), form = get('controls'), answer = get('answer'), focus = get('focus');
    const submit = get('submit'), finish = get('finish'), reset = get('reset'), error = get('error');
    const labels = {correct:'讲清楚了', partial:'还可补充', mistake:'认知误区', unknown:'待核实'};
    const account = document.querySelector('meta[name="user-name"]').content;
    let view = null, recap = false, busy = false, expired = false;
    function node(tag, text, cls) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        el.textContent = text;
        return el;
    }
    function turnCard(turn, i) {
        const card = node('section', '', 'drill-card ' + turn.status);
        const head = node('div', '第 ' + (i + 1) + ' 轮', 'drill-label');
        head.append(node('span', labels[turn.status]));
        card.append(head, node('h4', turn.question), node('p', '我的回答　' + turn.answer, 'drill-mine'),
            node('p', turn.feedback));
        if (turn.evidence) {
            const evidence = node('details', '');
            const link = node('a', turn.evidence.title);
            link.href = App.root + turn.evidence.path;
            link.target = '_blank';
            link.rel = 'noopener';
            evidence.append(node('summary', '笔记依据'), node('blockquote', turn.evidence.quote), link);
            evidence.open = recap && turn.status === 'mistake';
            card.append(evidence);
        }
        return card;
    }
    function controls() {
        const starting = !view;
        focus.hidden = focus.labels[0].hidden = !starting;
        answer.hidden = starting || recap;
        answer.disabled = answer.hidden || busy || expired;
        focus.disabled = !starting || busy;
        submit.hidden = recap || expired;
        submit.textContent = busy ? '请稍候…' : starting ? '开始出题' :
            view.turns.length + 1 === view.limit ? '提交并复盘' : '提交回答';
        submit.disabled = finish.disabled = busy;
        finish.hidden = !view?.turns.length || recap;
        reset.hidden = !recap && !expired;
        get('status').textContent = busy ? (starting ? '正在阅读笔记…' : '正在核对回答…') :
            recap ? '复盘仅保留在当前页面' : '';
    }
    function render() {
        error.hidden = true;
        content.replaceChildren();
        if (!view) {
            if (!inline) content.append(node('h3', '合上笔记，试试能讲清多少。'),
                node('p', '一共 3 轮。我会根据你的回答继续追问，最后对照笔记，帮你分清哪里没讲全、哪里理解错了。'));
            content.append(node('p', '开始后，笔记及关联说明的摘录和回答将交给 DeepSeek 处理，使用你的助手额度。', 'drill-muted'));
        } else if (recap) {
            const count = key => view.turns.filter(t => t.status === key).length;
            content.append(node('h3', '本次复盘'), node('p', '已答 ' + view.turns.length + ' 轮 · ' +
                Object.keys(labels).filter(k => count(k)).map(k => labels[k] + ' ' + count(k)).join(' · '), 'drill-muted'));
            view.turns.forEach((t, i) => content.append(turnCard(t, i)));
        } else {
            const n = view.turns.length;
            const progress = node('div', '', 'drill-progress');
            for (let i = 0; i < view.limit; i++) progress.append(node('i', '', i <= n ? 'active' : ''));
            content.append(progress, node('div', (n ? '追问' : '第一个问题') + '　' + (n + 1) + ' / ' + view.limit, 'drill-label'),
                node('h3', view.question));
            if (n) content.append(turnCard(view.turns[n - 1], n - 1));
        }
        if (view && dialog.dataset.scope && view.materials?.length) {
            const materials = node('details','', 'drill-materials');
            materials.append(node('summary', '本次选取的笔记 · ' + view.materials.length + ' 篇'));
            const list = node('ol', '');
            for (const title of view.materials) list.append(node('li', title));
            materials.append(list);
            content.append(materials);
        }
        controls();
        content.parentElement.scrollTop = 0;
        if ((inline || dialog.open) && view && !recap) answer.focus({preventScroll:true});
        if (inline && view) content.scrollIntoView({block:'start'});
    }
    if (inline) {
        // 点击已选页签只回到练习，避免重载导致本轮回答和复盘丢失。
        document.getElementById('drill-tab').addEventListener('click', e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            dialog.scrollIntoView({block:'nearest'});
        });
    } else {
        opener.onclick = () => {
            get('heading').textContent = (window.AssistantName?.get() || '笔记助手') + ' · 考考我';
            dialog.showModal();
            window.AssistantName?.sync().then(name => {
                if (name) get('heading').textContent = name + ' · 考考我';
            }).catch(() => {});
        };
        dialog.querySelector('.drill-close').onclick = () => dialog.close();
    }
    finish.onclick = () => { recap = true; render(); };
    reset.onclick = () => {
        view = null;
        recap = expired = false;
        answer.value = '';
        render();
        focus.focus();
    };
    form.onsubmit = async e => {
        e.preventDefault();
        if (busy || recap || expired) return;
        if (view && !answer.value.trim()) return answer.focus();
        busy = true;
        controls();
        error.hidden = true;
        try {
            const key = localStorage.getItem('agent-key:' + account);
            if (!key) throw new Error('请先在右下角笔记助手的钥匙图标里设置 DeepSeek 密钥，再回来出题。');
            const body = view ? {id:view.id, round:view.turns.length + 1, answer:answer.value.trim()} : {focus:focus.value.trim()};
            const endpoint = dialog.dataset.scope ? 'drill-scope/' : 'drill/';
            const res = await fetch(App.root + '/api/agent/' + endpoint + encodeURIComponent(dialog.dataset.scope || dialog.dataset.slug), {
                method:'POST', headers:{'Content-Type':'application/json', 'X-CSRF-TOKEN':App.csrf(), 'X-Agent-Key':key},
                body:JSON.stringify(body), redirect:'error'
            });
            const data = await res.json().catch(() => null);
            expired = res.status === 410 || res.status === 409;
            if (!res.ok || !data?.id) throw new Error(data?.message || '请求失败，请检查登录状态后重试。');
            view = data;
            recap = !view.question;
            answer.value = '';
            busy = false;
            render();
        } catch (e) {
            error.hidden = false;
            error.textContent = e instanceof TypeError ? '连接中断，回答已保留，请重试。' : e.message;
            error.scrollIntoView({block:'nearest'});
        } finally {
            busy = false;
            controls();
        }
    };
    render();
})();
