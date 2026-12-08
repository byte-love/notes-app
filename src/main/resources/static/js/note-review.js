(() => {
    const root = document.getElementById('note-review');
    const start = document.getElementById('review-start');
    if (!root || !start) return;
    const select = root.querySelector('#review-note');
    const dialog = root.querySelector('#review-picker');
    const search = dialog.querySelector('input[type=search]');
    const options = Array.from(dialog.querySelectorAll('.picker-option'));
    function filterNotes() {
        const term=search.value.trim().toLocaleLowerCase();
        let matches=0;
        for (const option of options) {
            option.hidden=!option.textContent.toLocaleLowerCase().includes(term);
            if (!option.hidden) matches++;
        }
        dialog.querySelector('.picker-empty').hidden=matches>0;
    }
    select.addEventListener('click',()=>{
        search.value=''; filterNotes(); dialog.showModal();
        const selected=options.find(o=>o.value===select.value);
        selected?.focus({preventScroll:true});
        selected?.scrollIntoView({block:'nearest'});
    });
    dialog.querySelector('.picker-close').onclick=()=>dialog.close();
    search.addEventListener('input',filterNotes);
    dialog.addEventListener('click',event=>{
        if (event.target===dialog) {
            const r=dialog.getBoundingClientRect();
            if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) dialog.close();
            return;
        }
        const option=event.target.closest('.picker-option');
        if(!option) return;
        selectNote(option);
        dialog.close();
    });
    dialog.addEventListener('keydown',event=>{
        if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
        const visible=options.filter(o=>!o.hidden);
        if (!visible.length) return;
        const index=visible.indexOf(document.activeElement);
        const next=event.key==='ArrowDown'? Math.min(index+1,visible.length-1):Math.max(0,index-1);
        event.preventDefault();visible[next].focus();
    });
    dialog.addEventListener('close',()=>select.focus());
    const selfTab = document.getElementById('self-practice-tab');
    const paper = root.querySelector('#review-paper');
    const status = root.querySelector('#review-status');
    const account = document.querySelector('meta[name="user-name"]').content;
    const practiceKey = 'note-review-progress:' + account;
    const selectionKey = practiceKey + ':selected';
    const practices = new Map();
    const getDraft = key => {
        try { return sessionStorage.getItem(key); } catch { return null; }
    };
    const saveDraft = (key, value) => {
        try {
            if (value === null) sessionStorage.removeItem(key);
            else sessionStorage.setItem(key, value);
        } catch { /* 校对仍可在当前页面进行。 */ }
    };
    const stateKey = slug => practiceKey + ':note:' + slug;
    function readDraft(key) {
        try { return JSON.parse(getDraft(key)); } catch { return null; }
    }

    function practiceFor(slug) {
        if (!practices.has(slug)) {
            const pane = element('div');
            pane.hidden = true;
            paper.append(pane);
            practices.set(slug, {slug, pane, busy: false, message: '', opened: false});
        }
        return practices.get(slug);
    }

    function syncUi(state) {
        if (select.value !== state.slug) return;
        status.textContent = state.message;
        start.disabled = state.busy;
        root.classList.toggle('review-section-active', state.pane.childElementCount > 0);
    }

    function selectNote(option) {
        for (const state of practices.values()) state.pane.hidden = state.slug !== option.value;
        select.value = option.value;
        const selfUrl = new URL(selfTab.href);
        selfUrl.searchParams.set('note', option.value);
        selfTab.href = selfUrl.href;
        root.querySelector('#picker-current').textContent = option.querySelector('.picker-title').textContent;
        for (const row of options) row.setAttribute('aria-pressed', String(row === option));
        saveDraft(selectionKey, option.value);
        const state = practiceFor(option.value);
        state.pane.hidden = false;
        syncUi(state);
        if (!state.opened) resumePractice(state);
    }

    function element(tag, value, cls) {
        const el = document.createElement(tag);
        if (value) el.textContent = value;
        if (cls) el.className = cls;
        return el;
    }
    async function request(path, body, needsKey = false) {
        const headers = {'Content-Type': 'application/json', 'X-CSRF-TOKEN': App.csrf()};
        let key;
        try { key = localStorage.getItem('agent-key:' + account); } catch (e) {}
        if (!key && needsKey) throw new Error('请先在笔记助手中保存 DeepSeek API Key。');
        if (key) headers['X-Agent-Key'] = key;
        const response = await fetch(root.dataset.base + path, {method: 'POST', headers, body: JSON.stringify(body)});
        const result = await response.json().catch(() => ({}));
        if (!response.ok || response.redirected) throw new Error(result.errorMessage || result.message || result.error || '请求未成功，请重试。');
        return result;
    }

    const types = {choice: '选择题', blank: '填空题', short: '解答题'};
    const outcomes = {correct: '回答正确', partial: '部分正确', retry: '再试一次',
        unclear: '待核对', reference: '参考解法'};
    const detailLabels = {strength: '做对的步骤', issue: '需要核对的地方', hint: '下一步怎么改', reference: '参考答案'};
    const outcomeMarks = {correct: '✓', partial: '◐', retry: '↻', unclear: '?', reference: '✓', pending: '…'};
    const typeset = el => window.QuestionFields?.typesetPreview(el);

    function button(label, cls, action) {
        const el = element('button', label, cls);
        el.type = 'button';
        el.addEventListener('click', action);
        return el;
    }

    function disclosure(content, label, initiallyCollapsed = false, onToggle) {
        const text = element('span');
        const chevron = element('span', '', 'review-disclosure-chevron');
        chevron.setAttribute('aria-hidden', 'true');
        const toggle = button('', 'review-text-action review-disclosure', () => {
            setCollapsed(!content.hidden);
            onToggle?.(content.hidden);
        });
        toggle.setAttribute('aria-controls', content.id);
        toggle.append(text, chevron);
        function setCollapsed(collapsed) {
            content.hidden = collapsed;
            toggle.setAttribute('aria-expanded', String(!collapsed));
            text.textContent = (collapsed ? '展开' : '收起') + label;
        }
        setCollapsed(initiallyCollapsed);
        return toggle;
    }

    function showFeedback(feedback, status, detail, heading = outcomes[status]) {
        feedback.dataset.outcome = status;
        const banner = element('div', '', 'review-result-banner');
        const mark = element('span', outcomeMarks[status], 'review-result-mark');
        mark.setAttribute('aria-hidden', 'true');
        banner.append(mark, element('strong', heading));
        const details = element('div', '', 'review-feedback-details');
        details.id = feedback.id + '-details';
        feedback.replaceChildren(banner);
        for (const [key, label] of Object.entries(detailLabels)) {
            if (!detail[key]) continue;
            const block = element('section', '', 'review-detail review-detail-' + key);
            block.append(element('h4', label), element('p', detail[key], 'exam-text'));
            details.append(block);
        }
        if (detail.transcript) {
            const transcript = element('details', '', 'review-transcript');
            transcript.append(element('summary', '查看识别出的作答'), element('p', detail.transcript, 'exam-text'));
            details.append(transcript);
        }
        if (details.childElementCount) {
            banner.append(disclosure(details, '讲解'));
            feedback.append(details);
        }
    }

    async function encodePhoto(file) {
        const img = new Image();
        const url = URL.createObjectURL(file);
        try {
            img.src = url;
            await img.decode();
            const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL('image/jpeg', 0.86);
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    function photoPicker(changed) {
        const region = element('div', '', 'review-photo');
        const controls = element('div', '', 'review-photo-controls');
        const preview = element('img', '', 'review-answer-photo');
        preview.alt = '待提交的作答照片';
        preview.hidden = true;
        const message = element('p', '', 'review-photo-message');
        const attachment = element('div', '', 'review-photo-attachment');
        attachment.hidden = true;
        const attachmentText = element('div', '', 'review-photo-copy');
        const photoLabel = element('strong', '作答照片');
        const previewToggle = button('', 'review-photo-toggle', () => {
            if (!photo) return;
            const expanded = attachment.classList.toggle('review-photo-expanded');
            previewToggle.setAttribute('aria-expanded', String(expanded));
            previewToggle.setAttribute('aria-label', expanded ? '收起作答照片' : '放大作答照片');
        });
        previewToggle.setAttribute('aria-label', '放大作答照片');
        previewToggle.setAttribute('aria-expanded', 'false');
        previewToggle.append(preview);
        message.setAttribute('role', 'status');
        let photo = '';
        let original = null;
        let loading = false;
        const remove = button('移除照片', 'review-text-action', () => {
            photo = '';
            original = null;
            attachment.hidden = true;
            attachment.classList.remove('review-photo-expanded');
            previewToggle.setAttribute('aria-expanded', 'false');
            previewToggle.setAttribute('aria-label', '放大作答照片');
            preview.removeAttribute('src');
            message.textContent = '';
            changed();
        });
        const ua = navigator.userAgent;
        const mobile = navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(ua)
            || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
        const pickers = mobile ? [['拍照作答', true], ['从相册选择', false]] : [['上传作答照片', false]];
        for (const [label, capture] of pickers) {
            const input = element('input');
            input.type = 'file';
            input.accept = 'image/*';
            input.hidden = true;
            if (capture) input.setAttribute('capture', 'environment');
            const pick = button(label, 'review-analyze', () => input.click());
            input.addEventListener('change', async () => {
                const file = input.files[0];
                input.value = '';
                if (!file || loading) return;
                loading = true;
                message.textContent = '正在读取照片…';
                try {
                    const encoded = await encodePhoto(file);
                    if (encoded.length > 2500000) throw new Error('image too large');
                    photo = encoded;
                    original = file;
                    preview.src = photo;
                    preview.hidden = attachment.hidden = false;
                    message.textContent = '';
                    changed();
                } catch (e) {
                    message.textContent = '无法读取照片，请重拍或选择 JPG、PNG 图片。';
                } finally {
                    loading = false;
                }
            });
            controls.append(pick, input);
        }
        attachmentText.append(photoLabel, element('span', '点击缩略图可检查字迹'), remove);
        attachment.append(previewToggle, attachmentText);
        region.append(controls, attachment, message);
        function restore(data) {
            if (!data) return;
            photo = data;
            preview.src = photo;
            preview.hidden = attachment.hidden = false;
            return fetch(data).then(response => response.blob()).then(blob => { if (photo === data) original = blob; });
        }
        return {region, restore, get photo() { return photo; }, get original() { return original; }, get loading() { return loading; }};
    }

    const pendingInk = /(?:\[|［|【)\s*(?:看不清|疑点[0-9]{1,2})\s*(?:\]|］|】)/;

    function inkTool(label, icon, action) {
        const control = button(label, 'review-ink-tool', action);
        control.dataset.icon = icon;
        return control;
    }

    function reviewLine(line) {
        if (line.includes('$') || /\\[[(]/.test(line)) return line;
        if (!/\\[A-Za-z]+|[\w})][_^](?:\w|\{)/.test(line)) return line;
        const prefix = line.match(/^[\p{Script=Han}\s：:]+/u)?.[0] || '';
        return prefix + '$' + line.slice(prefix.length).trimStart() + '$';
    }

    function handwritingEditor(transcript) {
        const section = element('div', '', 'review-ink-editor');
        const header = element('div', '', 'review-ink-editor-head');
        const content = element('div', '', 'review-ink-result');
        const edit = inkTool('编辑', 'edit', () => editing ? show() : start());
        edit.setAttribute('aria-label', '编辑识别结果');
        header.append(element('h5', '识别结果'), edit);
        section.append(header, content);
        let editing = false;
        let lines = [];
        let editors = [];

        function setAnswer(value) {
            transcript.value = value;
            transcript.dispatchEvent(new Event('input'));
        }

        function show() {
            editing = false;
            edit.textContent = '编辑';
            edit.setAttribute('aria-label', '编辑识别结果');
            content.replaceChildren();
            if (!transcript.value.trim()) {
                content.append(element('p', '暂无识别结果。可以手动补写。'));
                return;
            }
            const list = element('ol', '', 'review-ink-lines');
            const formulas = [];
            for (const [index, raw] of transcript.value.split('\n').entries()) {
                if (!raw.trim() || /^(?:\$\$|\\\[|\\\])$/.test(raw.trim())) continue;
                const line = reviewLine(raw);
                const row = element('li', '', 'review-ink-line');
                const output = element('div', line, 'exam-text');
                if (FormulaFields.parts(line).length) {
                    output.hidden = true;
                    output.dataset.formulaFallback = '这段公式无法排版，请对照原图。';
                    formulas.push(output);
                }
                row.append(element('span', String(index + 1), 'review-ink-line-no'), output);
                list.append(row);
            }
            content.append(list);
            if (formulas.length) window.QuestionFields.typesetPreview(content).then(ok => {
                for (const output of formulas) {
                    if (!ok) output.textContent = output.dataset.formulaFallback;
                    output.hidden = false;
                }
            });
        }

        function start() {
            if (editing) return;
            editing = true;
            edit.textContent = '完成编辑';
            edit.setAttribute('aria-label', '完成编辑');
            lines = transcript.value.split('\n');
            editors = [];
            content.replaceChildren();
            if (!lines.some(line => FormulaFields.parts(reviewLine(line)).length)) {
                const field = element('textarea');
                field.setAttribute('aria-label', '修改识别文字');
                field.value = transcript.value;
                field.maxLength = 6000;
                field.addEventListener('input', () => setAnswer(field.value));
                content.append(field);
                field.focus();
                return;
            }
            const list = element('ol', '', 'review-ink-lines review-ink-edit-lines');
            content.append(list);
            const updateLine = (index, value) => {
                lines[index] = value;
                setAnswer(lines.join('\n'));
            };

            function addLine(raw, index) {
                const row = element('li', '', 'review-ink-line');
                const label = '第 ' + (index + 1) + ' 行';
                const area = element('div', '', 'review-ink-edit');
                const line = reviewLine(raw);
                const field = element('input');
                field.type = 'text';
                field.setAttribute('aria-label', label);
                field.value = line;
                field.maxLength = 6000;
                row.append(element('span', String(index + 1), 'review-ink-line-no'), area);
                list.append(row);
                area.append(field);
                if (!FormulaFields.parts(line).length) {
                    editors[index] = Promise.resolve(field);
                    field.addEventListener('input', () => updateLine(index, field.value));
                    return;
                }
                const status = element('p', '正在打开公式编辑器…');
                field.hidden = true;
                area.prepend(status);
                editors[index] = FormulaFields.enhance(field, label).then(group => {
                    if (!group) {
                        status.textContent = '公式编辑器暂不可用，请重试。';
                        return null;
                    }
                    status.remove();
                    group.addEventListener('input', () => {
                        const value = FormulaFields.read(group).replace(/\r?\n/g, ' ');
                        updateLine(index, value === line ? raw : value);
                    });
                    return group;
                });
            }
            lines.forEach(addLine);
            content.append(inkTool('添加一行', 'add', () => {
                const index = lines.push('') - 1;
                addLine('', index);
                editors[index].then(field => field?.focus());
            }));
        }

        async function focus(row) {
            start();
            const field = content.querySelector('textarea');
            if (field) {
                const lines = field.value.split('\n');
                const line = lines[row.line - 1] || '';
                const before = lines.slice(0, row.line - 1).join('\n');
                const start = before.length + (row.line > 1 ? 1 : 0);
                const offset = row.quote ? line.indexOf(row.quote) : -1;
                field.focus();
                field.setSelectionRange(offset < 0 ? start : start + offset,
                    offset < 0 ? start + line.length : start + offset + row.quote.length);
                return;
            }
            const editor = await editors[row.line - 1];
            if (!editor?.isConnected || !editing) return;
            const fields = Array.from(editor.querySelectorAll('input, math-field, [contenteditable]'));
            const match = row.quote && fields.find(input => (input.value || input.textContent).includes(row.quote));
            (match || fields.find(input => input.matches('math-field, input')) || editor).focus();
            editor.closest('.review-ink-line')?.scrollIntoView({block: 'nearest'});
        }

        return {section, show, focus};
    }

    function handwritingChecks(transcript, getPhoto, locate, changed) {
        const section = element('div', '', 'review-ink-checks');
        const overview = element('div', '', 'review-ink-overview');
        const progress = element('strong', '', 'review-ink-progress');
        progress.setAttribute('role', 'status');
        const meter = element('progress', '', 'review-ink-meter');
        meter.setAttribute('aria-label', '疑点核对进度');
        meter.max = 1;
        meter.value = 0;
        overview.append(element('h5', '字迹核对'), progress, meter);
        const list = element('ol', '', 'review-ink-list');
        const dialog = element('dialog', '', 'review-ink-dialog');
        dialog.setAttribute('aria-label', '对照手写原图');
        const caption = element('p');
        const canvas = element('canvas');
        canvas.setAttribute('role', 'img');
        const controls = element('div', '', 'review-ink-controls');
        const close = inkTool('关闭', 'close', () => dialog.close());
        const toggle = button('查看整张', 'review-analyze', () => {
            full = !full;
            drawPhoto();
        });
        controls.append(toggle, close);
        dialog.append(element('h4', '对照手写原图'), caption, canvas, controls);
        section.append(overview, list, dialog);
        let rows = [];
        let image;
        let imageRequest;
        let active;
        let full;

        async function loadOriginal(file) {
            const source = new Image();
            const url = URL.createObjectURL(file);
            try {
                source.src = url;
                await source.decode();
                return source;
            } finally {
                URL.revokeObjectURL(url);
            }
        }

        function original() {
            const file = getPhoto();
            if (!file) return Promise.reject(new Error('照片未上传'));
            if (imageRequest?.file !== file) imageRequest = {file, result: loadOriginal(file)};
            return imageRequest.result;
        }

        function paint(target, image, box, limit) {
            const width = image.naturalWidth;
            const height = image.naturalHeight;
            const [left, top, right, bottom] = box.length === 4 ? box : [0, 0, 1000, 1000];
            const x = Math.max(0, width * (left - 95) / 1000);
            const y = Math.max(0, height * (top - 55) / 1000);
            const w = Math.min(width, width * (right + 95) / 1000) - x;
            const h = Math.min(height, height * (bottom + 55) / 1000) - y;
            const scale = Math.min(1, limit / Math.max(w, h));
            target.width = Math.ceil(w * scale);
            target.height = Math.ceil(h * scale);
            target.getContext('2d').drawImage(image, x, y, w, h, 0, 0, target.width, target.height);
        }

        function drawPhoto() {
            paint(canvas, image, full ? [] : active.box, 1800);
            canvas.hidden = false;
            canvas.setAttribute('aria-label', full ? '手写作答整张照片' : '字迹疑点附近的原图');
            caption.textContent = full ? active.detail : '这是疑点附近的估计位置。' + active.detail;
            toggle.textContent = full ? '放大疑点附近' : '查看整张';
        }

        async function showPhoto(row) {
            active = row;
            full = row.box.length !== 4;
            toggle.hidden = true;
            canvas.hidden = true;
            caption.textContent = '正在打开作答照片…';
            dialog.showModal();
            try {
                const source = await original();
                if (active === row && dialog.open) {
                    image = source;
                    toggle.hidden = full;
                    drawPhoto();
                }
            } catch (error) {
                if (active === row && dialog.open) caption.textContent = '无法打开照片，请重新选择作答照片。';
            }
        }

        function lineOf(row) {
            return transcript.value.split('\n')[row.line - 1] || '';
        }

        function update() {
            let count = 0;
            for (const item of rows) {
                if (item.checked !== null && item.checked !== currentText(item.row)) item.checked = null;
                const checked = item.checked !== null;
                if (checked) count++;
                item.toggle.dataset.checked = String(checked);
                item.toggle.setAttribute('aria-label', item.title + (checked ? '，已核对' : '，需要核对'));
                item.control.textContent = checked ? '重新核对' : needsEdit(item.row) ? '修改这处' : '核对完成';
            }
            progress.textContent = '已核对 ' + count + ' / ' + rows.length;
            meter.max = Math.max(1, rows.length);
            meter.value = count;
            return count === rows.length;
        }

        function currentText(row) {
            return row.line ? lineOf(row) : transcript.value;
        }

        function needsEdit(row) {
            return row.line && pendingInk.test(row.quote) && lineOf(row).includes(row.quote);
        }

        function openCheck(selected) {
            for (const item of rows) {
                const open = item === selected;
                item.panel.hidden = !open;
                item.toggle.setAttribute('aria-expanded', String(open));
            }
            if (selected && selected.thumbnail.hidden) {
                original().then(source => {
                    if (selected.panel.hidden || !selected.thumbnail.isConnected) return;
                    paint(selected.thumbnail, source, selected.row.box, 320);
                    selected.thumbnail.hidden = false;
                }).catch(() => {});
            }
        }

        function show(checks, checked = []) {
            if (dialog.open) dialog.close();
            image = null;
            imageRequest = null;
            canvas.width = canvas.height = 0;
            list.replaceChildren();
            rows = checks.map((row, index) => {
                const card = element('li', '', 'review-ink-card');
                const title = row.line ? '第 ' + row.line + ' 行' : '核对原图';
                const heading = element('span', '', 'review-ink-label');
                heading.append(element('strong', title));
                if (row.critical) heading.append(element('span', '关键符号', 'review-ink-critical'));
                const disclosure = element('span', '', 'review-ink-chevron');
                disclosure.setAttribute('aria-hidden', 'true');
                const toggleCheck = button('', 'review-ink-toggle', () => openCheck(panel.hidden ? item : null));
                toggleCheck.append(heading, disclosure);
                const panel = element('div', '', 'review-ink-panel');
                const actions = element('div', '', 'review-ink-controls');
                const photo = button('', 'review-ink-photo-chip', () => showPhoto(row));
                const thumbnail = element('canvas');
                thumbnail.hidden = true;
                thumbnail.setAttribute('aria-hidden', 'true');
                photo.append(thumbnail, element('span', '放大原图'));
                const item = {row, title, toggle: toggleCheck, thumbnail, panel, checked: checked[index] ?? null, control: button('', 'review-ink-confirm', () => {
                    if (needsEdit(row)) {
                        locate(row);
                        return;
                    }
                    if (item.checked !== null) {
                        item.checked = null;
                        update();
                        changed();
                        return;
                    }
                    item.checked = currentText(row);
                    update();
                    changed();
                    const next = rows.find(check => check.checked === null);
                    openCheck(next);
                    (next || item).toggle.focus({preventScroll:true});
                })};
                actions.append(photo, item.control);
                const summary = element('p', row.detail, 'review-ink-detail');
                if (pendingInk.test(row.quote)) summary.prepend(element('span', row.quote, 'review-ink-reference'));
                panel.append(summary, actions);
                card.append(toggleCheck, panel);
                list.append(card);
                return item;
            });
            section.hidden = !rows.length;
            update();
            openCheck(rows.find(item => item.checked === null));
        }

        transcript.addEventListener('input', update);
        show([]);
        return {section, show, complete: update, snapshot: () => rows.map(item => ({row:item.row, checked:item.checked})), focusPending() {
            const item = rows.find(check => check.checked === null);
            if (!item) return;
            openCheck(item);
            item.toggle.focus();
        }};
    }

    function render(state, deck, progress = {active:0, drafts:{}, responses:{}}) {
        progress.id = deck.id;
        progress.original = deck.original;
        progress.responses ??= {};
        progress.drafts ??= {};
        state.progress = progress;
        const persist = () => {
            if (state.progress === progress) saveDraft(stateKey(state.slug), JSON.stringify(progress));
        };
        const run = element('section', '', 'review-run');
        const heading = element('div', '', 'review-run-head');
        const title = element('div');
        title.append(element('span', deck.original ? '原题批改' : 'AI 练习', 'review-mode-tag'), element('h2', deck.title));
        const progressLabel = element('span', '', 'review-run-progress');
        progressLabel.setAttribute('aria-live', 'polite');
        const runBody = element('div', '', 'review-run-body');
        runBody.id = 'review-run-body-' + deck.id;
        const runTools = element('div', '', 'review-run-tools');
        const fold = disclosure(runBody, '练习', progress.collapsed === true, collapsed => {
            progress.collapsed = collapsed;
            persist();
        });
        runTools.append(progressLabel, fold);
        heading.append(title, runTools);
        const navigation = element('nav', '', 'review-number-nav');
        navigation.setAttribute('aria-label', '练习题号');
        const workspace = element('div', '', 'review-workspace');
        const fields = [];
        const numbers = [];
        const answered = new Set();
        let current = 0;

        function show(index, focus = false) {
            current = index;
            progress.active = index;
            persist();
            fields.forEach((field, i) => { field.hidden = i !== current; });
            numbers.forEach((number, i) => {
                number.setAttribute('aria-current', i === current ? 'step' : 'false');
                number.classList.toggle('review-done', answered.has(i));
            });
            progressLabel.textContent = '已练 ' + answered.size + ' / ' + deck.questions.length + ' 题';
            if (focus) fields[current].querySelector('h3').focus();
        }

        if (deck.passage) workspace.append(element('div', deck.passage, 'review-passage exam-text'));
        for (const [i, q] of deck.questions.entries()) {
            const number = q.number || String(i + 1);
            numbers.push(button(number, 'review-number', () => show(i, true)));
            const field = element('form', '', 'review-question');
            const questionLabel = /^\d+$/.test(number) ? '第 ' + number + ' 题' : number;
            const questionHeader = element('div', '', 'review-question-meta');
            questionHeader.append(element('span', questionLabel), element('strong', types[q.type]));
            field.append(questionHeader);
            const stem = element('h3', q.stem, 'exam-text');
            stem.tabIndex = -1;
            field.append(stem);
            if (q.figure) {
                const figure = element('img', '', 'review-question-figure');
                figure.src = App.root + q.figure;
                figure.alt = '原题配图';
                figure.loading = 'lazy';
                field.append(figure);
            }
            if (q.options.length) {
                const choices = element('ul', '', 'self-options');
                for (const option of q.options) choices.append(element('li', option, 'exam-text'));
                field.append(choices);
            }
            const answerInput = element('textarea');
            answerInput.placeholder = '输入答案或解题过程';
            answerInput.maxLength = 6000;
            answerInput.setAttribute('aria-label', '你的作答');
            const picker = photoPicker(resetHandwriting);
            const answerArea = element('div', '', 'review-response');
            answerArea.append(element('p', '你的作答', 'review-response-title'), answerInput, picker.region);
            field.append(answerArea);
            const actions = element('div', '', 'review-answer-actions');
            const submit = element('button', '提交给 AI 批改', 'review-action');
            submit.type = 'submit';
            const reveal = button('查看参考答案', 'review-text-action', () => grade(true));
            reveal.hidden = true;
            actions.append(submit, reveal);
            if (i + 1 < deck.questions.length) actions.append(button('下一题', 'review-analyze review-next', () => show(i + 1, true)));
            const feedback = element('div', '', 'review-feedback');
            feedback.id = 'review-feedback-' + deck.id + '-' + i;
            feedback.setAttribute('aria-live', 'polite');
            feedback.hidden = true;
            const reference = element('div', '', 'review-feedback');
            reference.id = feedback.id + '-reference';
            reference.setAttribute('aria-live', 'polite');
            reference.hidden = true;
            field.append(actions, feedback, reference);
            let confirmedAnswer = null;
            let photoVersion = 0;
            let ready = false;
            let failed = '';
            const photoKey = stateKey(state.slug) + ':photo:' + deck.id + ':' + i;
            const handwriting = element('section', '', 'review-handwriting');
            handwriting.hidden = true;
            const reading = element('p', '', 'review-handwriting-status');
            reading.setAttribute('role', 'status');
            const wait = element('div', '', 'review-ink-wait');
            wait.hidden = true;
            const transcript = element('textarea');
            const editor = handwritingEditor(transcript);
            const checks = handwritingChecks(transcript, () => picker.original, editor.focus, saveProgress);
            const inkWorkspace = element('div', '', 'review-ink-workspace');
            const footer = element('div', '', 'review-handwriting-footer');
            const confirm = button('确认并批改', 'review-action', () => {
                const value = transcript.value.trim();
                if (!value || pendingInk.test(value)) {
                    reading.textContent = '请补齐或修正看不清的字，再提交批改。';
                    const index = value.split('\n').findIndex(line => pendingInk.test(line));
                    editor.focus({line: Math.max(index + 1, 1)});
                    return;
                }
                if (!checks.complete()) {
                    reading.textContent = '请逐项核对标出的字迹，再提交批改。';
                    checks.focusPending();
                    return;
                }
                confirmedAnswer = value;
                handwriting.hidden = true;
                submit.textContent = '提交给 AI 批改';
                saveProgress();
                grade();
            });
            const previous = progress.responses[i];
            const saved = previous?.stem === q.stem ? previous : null;
            if (saved) {
                answerInput.value = saved.answer || '';
                if (saved.feedback && !saved.reference) showGrade(saved.feedback);
                if (saved.referenceData || saved.reference && saved.feedback) {
                    showReferenceAnswer(saved.referenceData || saved.feedback);
                    answered.add(i);
                }
            }
            function saveAnswer() {
                const row = progress.responses[i]?.stem === q.stem ? progress.responses[i] : {stem:q.stem};
                row.answer = answerInput.value;
                progress.responses[i] = row;
                persist();
                return row;
            }
            answerInput.addEventListener('input', saveAnswer);
            const header = element('div', '', 'review-handwriting-header');
            header.append(element('h4', '核对手写作答'), reading);
            inkWorkspace.append(checks.section, editor.section);
            footer.append(confirm);
            handwriting.append(header, wait, inkWorkspace, footer);
            actions.before(handwriting);
            transcript.addEventListener('input', saveProgress);
            const draft = progress.drafts[i];
            if (draft && draft.stem === q.stem) {
                ready = true;
                failed = draft.failed || '';
                transcript.value = draft.text;
                confirmedAnswer = draft.confirmed;
                const restore = picker.restore(getDraft(draft.photoKey || photoKey));
                const showDraft = () => {
                    if (!ready) return;
                    editor.show();
                    checks.show(draft.checks.map(item => item.row), draft.checks.map(item => item.checked));
                    if (saved?.feedback && !saved.reference && confirmedAnswer !== null) {
                        showGrade(saved.feedback);
                    } else if (failed && confirmedAnswer !== null) {
                        showFailure(failed);
                    } else {
                        showReview('已恢复这次手写校对。');
                    }
                };
                if (restore) restore.then(showDraft, showDraft);
                else showDraft();
            }

            function saveProgress() {
                if (!ready) return;
                progress.drafts[i] = {stem:q.stem, text:transcript.value, confirmed:confirmedAnswer,
                    checks:checks.snapshot(), failed, photoKey:progress.drafts[i]?.photoKey || photoKey};
                persist();
            }

            function showReview(message) {
                confirmedAnswer = null;
                failed = '';
                reading.textContent = message;
                handwriting.hidden = inkWorkspace.hidden = footer.hidden = false;
                feedback.hidden = true;
                submit.hidden = true;
                saveProgress();
            }

            function feedbackActions(retry) {
                const tools = element('div', '', 'review-answer-actions');
                if (retry) tools.append(button('重试批改', 'review-action', () => grade()));
                tools.append(button('返回校对', 'review-analyze', () => {
                    showReview('可以继续核对或修改作答。');
                    handwriting.scrollIntoView({block:'nearest'});
                }));
                feedback.append(tools);
            }

            function showGrade(row) {
                feedback.hidden = false;
                showFeedback(feedback, row.status, row);
                if (ready) {
                    handwriting.hidden = true;
                    submit.hidden = true;
                    feedbackActions(false);
                }
                reveal.hidden = Boolean(row.reference || row.referencePending);
                answered.add(i);
                if (field.isConnected) typeset(feedback);
            }

            function showReferenceAnswer(row) {
                reference.hidden = false;
                reveal.hidden = true;
                const detail = {...row};
                if (detail.hint) {
                    detail.reference = [detail.reference, detail.hint].filter(Boolean).join('\n\n');
                    delete detail.hint;
                }
                showFeedback(reference, 'reference', detail, '参考答案和解析');
                if (reference.isConnected) typeset(reference);
            }

            function showFailure(message) {
                feedback.hidden = false;
                handwriting.hidden = true;
                submit.hidden = true;
                showFeedback(feedback, 'unclear', {issue:message}, '这次批改未完成');
                feedbackActions(true);
            }

            function resetHandwriting() {
                photoVersion++;
                confirmedAnswer = null;
                ready = false;
                failed = '';
                saveDraft(progress.drafts[i]?.photoKey || photoKey, null);
                delete progress.drafts[i];
                const response = progress.responses[i];
                if (response) {
                    delete response.feedback;
                    delete response.referenceData;
                    delete response.reference;
                }
                answered.delete(i);
                show(current);
                checks.show([]);
                wait.hidden = true;
                handwriting.hidden = true;
                feedback.hidden = reference.hidden = reveal.hidden = true;
                submit.hidden = false;
                submit.textContent = picker.photo ? '识别手写答案' : '提交给 AI 批改';
            }

            async function transcribe() {
                const photo = picker.photo;
                const version = photoVersion;
                submit.disabled = true;
                handwriting.hidden = false;
                inkWorkspace.hidden = footer.hidden = true;
                reading.textContent = '';
                const progress = App.waitProgress('正在读取手写作答…', '笔迹较多或有涂改时，识别通常会等久一点。');
                wait.replaceChildren(progress.element);
                wait.hidden = false;
                checks.show([]);
                try {
                    const row = await request('/' + deck.id + '/transcribe/' + i, {photo, ai: true}, true);
                if (version !== photoVersion || !field.isConnected) return;
                    ready = true;
                    transcript.value = row.transcript;
                    inkWorkspace.hidden = footer.hidden = false;
                    editor.show();
                    checks.show(row.checks || []);
                    saveDraft(photoKey, photo);
                    saveProgress();
                    const messages = {
                        unreadable: '没有辨认出手写作答。可以重新拍摄，也可以在下面手动输入。',
                        unclear: '对照原图核对标出的字迹。核对完再批改。',
                        readable: '请对照照片检查文字和算式。你可以直接修改，再确认批改。'
                    };
                    reading.textContent = messages[row.status];
                    if (!state.pane.hidden && !runBody.hidden && current === i) handwriting.scrollIntoView({block: 'nearest'});
                } catch (error) {
                    if (version === photoVersion) reading.textContent = error.message;
                } finally {
                    progress.stop();
                    wait.hidden = true;
                    submit.disabled = false;
                }
            }

            async function grade(showReference = false) {
                if (submit.disabled) return;
                if (!showReference && !picker.loading && picker.photo && confirmedAnswer === null) {
                    if (!handwriting.hidden && !inkWorkspace.hidden) {
                        confirm.focus();
                        return;
                    }
                    await transcribe();
                    return;
                }
                const answer = confirmedAnswer ?? answerInput.value.trim();
                const payload = showReference ? {reveal: true} : {answer, ai: true};
                if (!showReference && (picker.loading || !answer)) {
                    state.message = picker.loading ? '照片还在读取，请稍等。' : '请先选择、填写答案或上传作答照片。';
                    syncUi(state);
                    return;
                }
                submit.disabled = reveal.disabled = true;
                const version = photoVersion;
                state.message = '';
                syncUi(state);
                const resultPanel = showReference ? reference : feedback;
                resultPanel.hidden = false;
                showFeedback(resultPanel, 'pending', {}, showReference ? '正在读取参考答案…' : 'AI 正在核对你的作答…');
                try {
                    const row = await request('/' + deck.id + '/grade/' + i, payload);
                    if (version !== photoVersion || !field.isConnected) return;
                    failed = '';
                    const response = saveAnswer();
                    if (showReference) {
                        response.referenceData = row;
                        showReferenceAnswer(row);
                    } else {
                        response.feedback = row;
                        response.reference = false;
                        showGrade(row);
                    }
                    saveProgress();
                    show(current);
                    if (!state.pane.hidden && !runBody.hidden && current === i && matchMedia('(max-width: 600px)').matches) {
                        resultPanel.scrollIntoView({block: 'start'});
                    }
                } catch (e) {
                    if (version !== photoVersion || !field.isConnected) return;
                    if (!showReference && ready && confirmedAnswer !== null) {
                        failed = e.message;
                        showFailure(failed);
                        saveProgress();
                    } else showFeedback(resultPanel, 'unclear', {issue: e.message}, showReference ? '参考答案暂不可用' : '这次批改未完成');
                } finally {
                    submit.disabled = reveal.disabled = false;
                }
            }
            field.addEventListener('submit', event => { event.preventDefault(); grade(); });
            fields.push(field);
            workspace.append(field);
        }

        navigation.append(...numbers);
        runBody.append(navigation, workspace);
        run.append(heading, runBody);
        state.pane.replaceChildren(run);
        show(progress.active < deck.questions.length ? progress.active : 0);
        typeset(run);
    }

    async function startPractice() {
        const state = practiceFor(select.value);
        if (state.busy) return;
        if (state.pane.firstElementChild) {
            paper.scrollIntoView({block: 'start'});
            return;
        }
        state.busy = true;
        state.message = '正在读取原题…';
        syncUi(state);
        try {
            const deck = await request('/start/' + encodeURIComponent(state.slug), {originalOnly: true});
            render(state, deck);
            state.message = '';
            if (!state.pane.hidden) paper.scrollIntoView({block: 'start'});
        } catch (e) {
            state.message = e.message;
        } finally {
            state.busy = false;
            syncUi(state);
        }
    }
    start.onclick = startPractice;

    async function resumePractice(state) {
        state.opened = true;
        const progress = readDraft(stateKey(state.slug));
        if (!progress?.id) return;
        state.busy = true;
        state.message = '正在恢复这篇笔记的作答…';
        syncUi(state);
        try {
            const response = await fetch(root.dataset.base + '/' + encodeURIComponent(progress.id) + '/resume');
            let deck;
            if (response.status === 404 && progress.original) {
                deck = await request('/start/' + encodeURIComponent(state.slug), {originalOnly: true});
            } else if (response.status === 404) {
                state.message = '这次练习已结束，请重新打开原题。';
                return;
            } else {
                if (!response.ok || response.redirected) throw new Error();
                deck = await response.json();
            }
            render(state, deck, progress);
            state.message = '';
        } catch {
            state.opened = false;
            state.message = '暂时无法恢复作答。请连接网络后重试。';
        } finally {
            state.busy = false;
            syncUi(state);
        }
    }

    const legacy = readDraft(practiceKey);
    if (legacy?.id && options.some(option => option.value === legacy.slug) && !getDraft(stateKey(legacy.slug))) {
        saveDraft(stateKey(legacy.slug), JSON.stringify(legacy));
    }
    const selected = root.dataset.selectedNote || getDraft(selectionKey) || legacy?.slug;
    selectNote(options.find(option => option.value === selected) || options[0]);
})();
