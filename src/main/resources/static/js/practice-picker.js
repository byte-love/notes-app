(() => {
    const picker = document.querySelector('.practice-picker');
    if (!picker) return;
    const trigger = picker.querySelector('#review-note');
    const dialog = picker.querySelector('#review-picker');
    const search = dialog.querySelector('input[type=search]');
    const list = dialog.querySelector('.picker-list');
    const trail = dialog.querySelector('.picker-trail');
    const whole = dialog.querySelector('.picker-whole');
    const info = dialog.querySelector('.picker-info');
    const empty = dialog.querySelector('.picker-empty');
    const root = {name:'全部分类', children:new Map(), notes:[], count:0};
    const groups = new Map();
    function element(tag, text, cls) {
        const node = document.createElement(tag);
        node.textContent = text;
        if (cls) node.className = cls;
        return node;
    }
    const notes = Array.from(list.querySelectorAll('.picker-option'), button => {
        let parent = root;
        const path = [];
        for (const part of button.querySelectorAll('.picker-path span')) {
            const key = part.dataset.key;
            if (!groups.has(key)) {
                const group = {key,name:part.textContent,parent,children:new Map(),notes:[],count:0};
                parent.children.set(key,group);
                groups.set(key,group);
            }
            parent = groups.get(key);
            parent.count++;
            path.push(parent.name);
        }
        const title = button.querySelector('.picker-title');
        const item = {button,parent,title:title.textContent.toLowerCase(),path:path.join(' / ')};
        const copy = element('span','','picker-copy');
        title.replaceWith(copy);
        copy.append(title,element('small',item.path));
        parent.notes.push(item);
        root.count++;
        return item;
    });
    let current = root, timer, pending;
    const isInside = (group, scope) => {
        for (let node=group; node; node=node.parent) if (node === scope) return true;
        return false;
    };

    function groupRow(group) {
        const row = element('button','','picker-group');
        row.type='button';
        const icon = element('i','','picker-folder');
        icon.setAttribute('aria-hidden','true');
        row.append(icon,element('span',group.name),element('small', group.count+' 篇'));
        row.onclick = () => openGroup(group, true);
        return row;
    }
    function showGroups(children) {
        const rows = Array.from(children,groupRow);
        list.querySelectorAll('.picker-group').forEach(row => row.remove());
        list.prepend(...rows);
    }
    function stopSearch() {
        clearTimeout(timer);
        pending?.abort();
        info.hidden = true;
    }
    function openGroup(group, focus) {
        stopSearch();
        current = group;
        search.value = '';
        search.placeholder = group === root ? '搜索分类、目录、标题或正文' : '在当前范围搜索标题或正文';
        list.classList.remove('is-searching');
        const crumbs = [];
        for (let node=group; node; node=node.parent) {
            const crumb = element('button',node.name);
            crumb.type = 'button';
            crumb.disabled = node === group;
            crumb.onclick = () => openGroup(node,true);
            crumbs.unshift(crumb);
        }
        trail.replaceChildren(...crumbs,element('small',group.count+' 篇'));
        if (whole) {
            whole.hidden = group === root;
            if (!whole.hidden) {
                const url = new URL(whole.href);
                url.searchParams.set('scope',group.key);
                whole.href = url.href;
                whole.textContent = '从整个' + (group.parent === root ? '分类' : '目录') + '出题';
                whole.append(element('small', group.count > 8 ? '抽取 8 篇' : '共 '+group.count+' 篇'));
            }
        }
        for (const note of notes) note.button.hidden = note.parent !== group;
        showGroups([...group.children.values()].sort((a,b) => b.count - a.count));
        list.scrollTop = 0;
        empty.hidden = true;
        if (focus) trail.querySelector('button:disabled')?.scrollIntoView({block:'nearest'});
        if (focus) (whole && !whole.hidden ? whole : list.querySelector('button:not([hidden])'))?.focus({preventScroll:true});
    }

    function filterNotes() {
        stopSearch();
        const term = search.value.trim().toLowerCase();
        if (!term) return openGroup(current,false);
        if (whole) whole.hidden = true;
        list.classList.add('is-searching');
        const matched = [...groups.values()].filter(g => g !== current && isInside(g,current) && g.name.toLowerCase().includes(term));
        showGroups(matched);
        function display(hits, done) {
            let count = matched.length;
            for (const note of notes) {
                const visible = isInside(note.parent,current) && (note.title.includes(term)
                    || note.path.toLowerCase().includes(term) || hits?.has(note.button.value));
                note.button.hidden = !visible;
                if (visible) count++;
            }
            empty.hidden = !done || count > 0;
        }
        display(null,false);
        list.scrollTop = 0;
        const request = new AbortController();
        pending = request;
        timer = setTimeout(async () => {
            try {
                const url = new URL(dialog.dataset.search,location.href);
                url.searchParams.set('q',term);
                const res = await fetch(url,{signal:request.signal,cache:'no-store',redirect:'error'});
                if (!res.ok) throw new Error();
                const hits = new Set(await res.json());
                if (!request.signal.aborted) display(hits,true);
            } catch {
                if (request.signal.aborted) return;
                info.textContent='正文搜索暂不可用，已按标题和目录筛选。';
                info.hidden=false;
            }
        },220);
    }
    trigger.addEventListener('click', () => {
        const selected = notes.find(n => n.button.value === trigger.value);
        openGroup(groups.get(dialog.dataset.scope) || selected?.parent || root,false);
        dialog.showModal();
        trigger.setAttribute('aria-expanded', 'true');
        selected?.button.scrollIntoView({block:'nearest'});
        search.focus();
    });
    picker.querySelector('.picker-close').addEventListener('click', () => dialog.close());
    search.addEventListener('input', filterNotes);
    dialog.addEventListener('click', event => {
        if (event.target === dialog) {
            const b = dialog.getBoundingClientRect();
            if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom) dialog.close();
            return;
        }
        const option = event.target.closest('.picker-option');
        if (!option) return;
        if (option.dataset.openUrl) window.location.assign(option.dataset.openUrl);
        else {
            trigger.dispatchEvent(new CustomEvent('practice-note-selected', {detail: option}));
            dialog.close();
        }
    });
    dialog.addEventListener('keydown', event => {
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        const visible = [...dialog.querySelectorAll('.picker-whole:not([hidden]),.picker-list button:not([hidden])')];
        if (!visible.length) return;
        const index = visible.indexOf(document.activeElement);
        const next = event.key === 'ArrowDown' ? Math.min(index + 1, visible.length - 1) : index - 1;
        event.preventDefault();
        (next < 0 ? search : visible[next]).focus();
    });
    dialog.addEventListener('close', () => {
        stopSearch();
        trigger.setAttribute('aria-expanded', 'false');
        trigger.focus();
    });
})();
