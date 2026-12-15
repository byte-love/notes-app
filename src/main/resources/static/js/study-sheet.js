// 阅读稿是笔记所有者的结构化数据；普通正文仍走原来的 Markdown 编辑器。
(() => {
    const root = document.getElementById('study-content');
    const sourceLink = document.getElementById('original-note');
    const data = document.getElementById('study-data');
    const assets = document.currentScript.dataset;
    const svg = 'http://www.w3.org/2000/svg';
    const math = 'http://www.w3.org/1998/Math/MathML';
    const words = value => new Set(value.split(' '));
    const htmlTags = words('a article aside b caption details div em figcaption figure footer h1 h2 h3 h4 i input label li nav ol p section small span strong summary table tbody td th thead tr ul');
    const svgTags = words('a circle defs g marker path rect svg symbol text use');
    const mathTags = words('annotation math mfrac mi mn mo mover mphantom mrow mspace msqrt mstyle msub msup mtext semantics');
    const attributes = words('aria-current aria-hidden aria-label aria-labelledby class data-method hidden role scope title');
    const svgAttributes = words('cx cy d fill-opacity font-family font-size font-style height markerHeight markerUnits markerWidth orient r refX refY rx stroke-dasharray stroke-linecap stroke-linejoin stroke-width text-anchor viewBox width x y');
    const mathAttributes = words('accent display displaystyle encoding form height linethickness mathvariant stretchy width');
    const fragmentLink = /^#[A-Za-z][\w-]*$/;

    function makeNode(spec, namespace = null) {
        if (typeof spec === 'string') return document.createTextNode(spec);
        const [tag, props, ...children] = spec;
        if (tag === 'svg') namespace = svg;
        if (tag === 'math') namespace = math;
        const allowed = namespace === svg ? svgTags : namespace === math ? mathTags : htmlTags;
        if (!allowed.has(tag)) throw new Error('Unsupported study element');
        const element = namespace ? document.createElementNS(namespace, tag) : document.createElement(tag);
        if (tag === 'input') element.type = 'checkbox';
        for (const [name, value] of Object.entries(props)) {
            if (typeof value !== 'string') continue;
            const localLink = name === 'href' && (tag === 'a' || tag === 'use') && fragmentLink.test(value);
            const localId = name === 'id' && /^[a-z][\w-]*$/i.test(value)
                && !['study-data', 'study-content', 'original-note'].includes(value);
            const paint = namespace === svg && (name === 'fill' || name === 'stroke')
                && /^(?:#[0-9a-f]{3,8}|none|currentColor)$/i.test(value);
            const marker = namespace === svg && name === 'marker-end' && /^url\(#[\w-]+\)$/.test(value);
            if (attributes.has(name) || localLink || localId || paint || marker
                || (name === 'tabindex' && ['0', '-1'].includes(value))
                || (namespace === svg && svgAttributes.has(name))
                || (namespace === math && mathAttributes.has(name))) {
                element.setAttribute(name, value);
            }
        }
        for (const child of children) element.append(makeNode(child, namespace));
        return element;
    }

    function openOriginal() {
        const url = new URL(sourceLink.href);
        url.hash = location.hash;
        location.replace(url.href);
    }

    function start(sheet, exam, questionsData, sourceNavigation) {
        if (sheet.version !== 1 || !sheet.nodes.length) throw new Error('Unknown study sheet');
        root.replaceChildren(...sheet.nodes.map(node => makeNode(node)));
        // 两种阅读稿共享导航。桌面保留原题名，窄屏只展示原卷题号。
        for (const link of root.querySelectorAll('.q-list a')) {
            const number = link.querySelector('.q-no')?.textContent.trim();
            if (!number) continue;
            const full = document.createElement('span');
            full.className = 'question-nav-full';
            full.append(...link.childNodes);
            const compact = document.createElement('span');
            compact.className = 'question-nav-compact';
            compact.textContent = /^\d+$/.test(number) ? '第' + number + '题' : number;
            link.append(full, compact);
        }
        const questions = [...root.querySelectorAll('.question')];
        const methods = new Map(sheet.methods.map(method => [method.id, method]));
        const byId = id => document.getElementById(id);
        const stars = root.querySelector('.star-chart');
        if (stars && exam) exam.mountStars(stars, questionsData, sheet.methods);
        let question = questions[0].id;
        let method = sheet.methods[0]?.id;
        function current(element, active, value = 'page') {
            if (active) element.setAttribute('aria-current', value);
            else element.removeAttribute('aria-current');
        }
        function showMap(id) {
            method = id;
            const selected = methods.get(id);
            if (stars && exam) exam.selectStars(stars, selected);
            const targets = new Set(selected.links.map(link => link.target));
            for (const edge of root.querySelectorAll('#network .edge')) {
                const active = edge.dataset.method === id;
                edge.classList.toggle('active', active);
                edge.querySelector('.edge-line').setAttribute('marker-end', active ? 'url(#arrow-on)' : 'url(#arrow-normal)');
            }
            for (const link of root.querySelectorAll('#network .method, #mobile-methods a')) {
                const active = link.getAttribute('href') === '#map-' + id;
                link.classList.toggle('active', active);
                current(link, active, 'true');
            }
            for (const link of root.querySelectorAll('#network .question-node')) {
                link.classList.toggle('related', targets.has(link.getAttribute('href').slice(1)));
            }
            byId('method-title').textContent = selected.name;
            byId('method-description').textContent = selected.description;
            const related = selected.links.map(link => {
                if (!questions.some(q => q.id === link.target)) throw new Error('Unknown study question');
                const a = document.createElement('a');
                const name = document.createElement('strong');
                const label = document.createElement('span');
                a.href = '#' + link.target;
                name.textContent = link.name;
                label.textContent = link.label;
                a.append(name, label);
                return a;
            });
            byId('method-links').replaceChildren(...related);
        }
        function showQuestion(index) {
            question = questions[index].id;
            for (const item of questions) item.classList.toggle('active', item.id === question);
            const list = root.querySelector('.q-list');
            for (const a of list.querySelectorAll('a')) current(a, a.hash === '#' + question);
            if (list.scrollWidth > list.clientWidth) {
                const active = list.querySelector('[aria-current=page]');
                if (active) list.scrollLeft += active.getBoundingClientRect().left
                    - list.getBoundingClientRect().left - (list.clientWidth - active.offsetWidth) / 2;
            }
            for (const [button, offset] of [['prev-q', -1], ['next-q', 1]]) {
                const link = byId(button);
                const next = questions[index + offset];
                link.hidden = !next;
                if (next) {
                    link.href = '#' + next.id;
                    const name = next.querySelector('h2').textContent;
                    link.textContent = offset < 0 ? '← 上一题 · ' + name : '下一题 · ' + name + ' →';
                }
            }
        }
        function render(hash, navigate) {
            const id = hash.slice(1);
            const mapId = id.startsWith('map-') ? id.slice(4) : null;
            const isMap = methods.has(mapId);
            const target = id && byId(id);
            const article = target && target.closest('.question');
            if (id && !isMap && !article) return openOriginal();
            const alreadyMap = !byId('atlas').hidden;
            byId('reader').hidden = isMap;
            byId('atlas').hidden = !isMap;
            current(byId('map-tab'), isMap);
            current(byId('reading-tab'), !isMap);
            if (isMap) {
                showMap(mapId);
                if (!alreadyMap) sourceNavigation?.(null);
            } else {
                const index = article ? questions.indexOf(article) : 0;
                const changed = question !== questions[index].id;
                showQuestion(index);
                if (changed) sourceNavigation?.(index);
            }
            byId('reading-tab').href = '#' + question;
            if (method) byId('map-tab').href = '#map-' + method;
            if (article && target !== article) {
                for (let parent = target.parentElement; parent && parent !== article; parent = parent.parentElement) {
                    if (parent.tagName === 'DETAILS') parent.open = true;
                }
                target.focus({preventScroll: true});
                target.scrollIntoView({block: 'center'});
            } else if (navigate && !(alreadyMap && isMap)) {
                const title = isMap ? byId('atlas-title') : byId(question).querySelector('h2');
                title.focus({preventScroll: true});
                window.scrollTo(0, 0);
            }
        }
        document.documentElement.classList.add('ready');
        render(location.hash, false);
        root.addEventListener('click', event => {
            const link = event.target.closest('a[href^="#"]');
            if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const hash = link.getAttribute('href');
            event.preventDefault();
            if (hash !== location.hash) history.pushState(null, '', hash);
            render(hash, true);
        });
        window.addEventListener('hashchange', () => render(location.hash, true));
        const filter = byId('only-large');
        if (filter) filter.addEventListener('change', () => {
            byId('count-table').classList.toggle('filtered', filter.checked);
            byId('table-status').textContent = sheet.filterText[filter.checked ? 'on' : 'off'];
        });
    }
    function coverSolutions() {
        function wrap(solution, label) {
            const disclosure = document.createElement('details');
            disclosure.className = 'solution-cover';
            const summary = document.createElement('summary');
            summary.textContent = '查看' + label;
            disclosure.addEventListener('toggle', () => {
                summary.textContent = (disclosure.open ? '收起' : '查看') + label;
            });
            solution.before(disclosure);
            disclosure.append(summary, solution);
            if (location.hash && solution.contains(document.getElementById(location.hash.slice(1)))) disclosure.open = true;
        }
        for (const solution of root.querySelectorAll('.question .solution')) {
            if (!solution.children.length) continue;
            const answer = solution.querySelector(':scope > .answer');
            if (answer && solution.children.length > 1) {
                const answerSection = solution.cloneNode(false);
                solution.after(answerSection);
                answerSection.append(answer);
                wrap(solution, '解题思路');
                wrap(answerSection, '答案');
            } else wrap(solution, answer ? '答案' : '解题思路');
        }
    }

    async function encodeFigure(file) {
        if (file.size > 12 * 1024 * 1024) throw new Error('请选用小于 12 MB 的题图。');
        const bitmap = await createImageBitmap(file);
        try {
            const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            const context = canvas.getContext('2d');
            context.fillStyle = 'white';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            for (const quality of [.88, .72, .55, .4]) {
                const data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
                if (data && data.length <= 900000) return data;
            }
            throw new Error('图片内容太多，请裁出题图后重试。');
        } finally {
            bitmap.close();
        }
    }

    function enableCorrection(dialog, sheet) {
        const form = dialog.querySelector('form');
        const fields = form.querySelector('.question-fields');
        const status = form.querySelector('[role="alert"]');
        const save = form.querySelector('button[type="submit"]');
        const cancel = form.querySelector('[data-cancel]');
        const picker = form.querySelector('.figure-picker input');
        const preview = form.querySelector('.figure-preview');
        const remove = form.querySelector('.figure-remove');
        let index, figureAction, previewUrl;
        function figureUrl(i) {
            return dialog.dataset.save + i + '/figure/' + encodeURIComponent(sheet.questions[i].figure);
        }
        function previewFigure(url) {
            if (url) preview.src = url;
            else preview.removeAttribute('src');
            preview.hidden = remove.hidden = !url;
        }
        function releasePreview() {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            previewUrl = null;
        }
        dialog.addEventListener('close', () => {
            releasePreview();
            root.querySelector('#q' + (index + 1) + '.question .question-tools summary')?.focus();
        });
        picker.onchange = () => {
            const file = picker.files[0];
            if (!file) return;
            releasePreview();
            figureAction = file;
            previewUrl = URL.createObjectURL(file);
            previewFigure(previewUrl);
        };
        remove.onclick = () => {
            releasePreview();
            picker.value = '';
            figureAction = '';
            previewFigure(null);
        };
        function openEditor(i, options = false) {
            index = i;
            picker.value = '';
            figureAction = null;
            previewFigure(sheet.questions[i].figure ? figureUrl(i) : null);
            status.textContent = '';
            QuestionFields.render(fields, sheet.questions[i]);
            dialog.showModal();
            if (options) fields.querySelector('.choice-photo-button')?.focus();
        }
        root.querySelectorAll('.question').forEach((article, i) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'question-edit';
            button.textContent = '修改这道题';
            button.addEventListener('click', () => openEditor(i));
            const meta = article.querySelector('.exam-stem .kicker');
            const toolbar = document.createElement('div');
            toolbar.className = 'question-toolbar';
            const tools = document.createElement('details');
            tools.className = 'question-tools';
            const toggle = document.createElement('summary');
            toggle.setAttribute('aria-label', '题目操作');
            toggle.textContent = '⋯';
            const actions = document.createElement('div');
            actions.append(button);
            tools.append(toggle, actions);
            actions.addEventListener('click', () => { tools.open = false; });
            tools.addEventListener('focusout', event => {
                if (event.relatedTarget && !tools.contains(event.relatedTarget)) tools.open = false;
            });
            tools.addEventListener('keydown', event => {
                if (event.key === 'Escape' && tools.open) {
                    tools.open = false;
                    toggle.focus();
                }
            });
            meta.before(toolbar);
            toolbar.append(meta, tools);
            const stem = article.querySelector('.exam-stem');
            if (QuestionFields.needsOptions(sheet.questions[i])) {
                const supplement = document.createElement('button');
                supplement.type = 'button';
                supplement.className = 'choice-photo-button';
                supplement.textContent = '补拍选项';
                supplement.onclick = () => openEditor(i, true);
                actions.append(supplement);
            }
            if (sheet.questions[i].figure) {
                const img = document.createElement('img');
                img.className = 'question-figure';
                img.alt = sheet.questions[i].topic + ' · 原题配图';
                img.loading = 'lazy';
                img.src = figureUrl(i);
                stem.append(img);
            } else if (/如图|下图|见图|图中|图所示/.test(sheet.questions[i].stem)) {
                const add = document.createElement('button');
                add.type = 'button';
                add.className = 'missing-figure';
                add.textContent = '补传原题配图';
                add.onclick = () => { openEditor(i); picker.click(); };
                actions.append(add);
            }
        });
        document.addEventListener('click', event => {
            for (const tools of root.querySelectorAll('.question-tools[open]')) {
                if (!tools.contains(event.target)) tools.open = false;
            }
        });
        cancel.onclick = () => dialog.close();
        dialog.addEventListener('cancel', event => { if (save.disabled) event.preventDefault(); });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (save.disabled) return;
            const original = sheet.questions[index];
            const edited = QuestionFields.read(fields);
            status.textContent = QuestionFields.error(edited);
            if (status.textContent) return;
            save.disabled = cancel.disabled = true;
            try {
                let figureData = figureAction;
                if (figureAction instanceof File) {
                    try { figureData = await encodeFigure(figureAction); }
                    catch (error) {
                        status.textContent = error.name === 'Error' ? error.message : '无法读取图片，请重新选择 JPG、PNG 或 WebP。';
                        return;
                    }
                }
                const response = await fetch(dialog.dataset.save + index, {
                    method:'POST', headers:{'Content-Type':'application/json', 'X-CSRF-TOKEN':document.querySelector('meta[name="_csrf"]').content},
                    body:JSON.stringify({original, edited, figureData})
                });
                if (response.status !== 204) {
                    status.textContent = response.status === 409 ? '这道题已有其他修改，请复制你的修改后刷新页面。' : '保存失败，请检查登录状态后重试。';
                    return;
                }
                document.dispatchEvent(new CustomEvent('note-saved'));
                history.replaceState(null, '', '#q' + (index + 1));
                location.reload();
            } catch {
                status.textContent = '连接失败，修改仍在这里，可以重试。';
            } finally {
                save.disabled = cancel.disabled = false;
            }
        });
    }

    function enableSourceReview(dialog, base, sheet) {
        const count = sheet.sourcePageCount;
        const wide = window.matchMedia('(min-width: 840px)');
        const canvas = dialog.querySelector('.source-canvas');
        const photo = dialog.querySelector('#source-page-image');
        const status = dialog.querySelector('.source-load-status');
        const pageStatus = dialog.querySelector('#source-page-status');
        const thumbnails = dialog.querySelector('.source-thumbnails');
        const pagePicker = dialog.querySelector('.source-page-picker');
        const close = dialog.querySelector('[data-source-close]');
        const previous = dialog.querySelector('[data-source-prev]');
        const next = dialog.querySelector('[data-source-next]');
        const out = dialog.querySelector('[data-source-out]');
        const fit = dialog.querySelector('[data-source-fit]');
        const enlarge = dialog.querySelector('[data-source-in]');
        const zoomLevels = [1, 1.5, 2, 3, 4];
        let zoom = 0;
        let page = 1;
        let trigger;

        const setStatus = text => {
            status.textContent = text;
            status.hidden = !text;
        };

        function sizeImage() {
            const scale = zoomLevels[zoom];
            const ready = !photo.hidden;
            out.disabled = !ready || zoom === 0;
            fit.disabled = !ready || zoom === 0;
            fit.textContent = zoom === 0 ? '适合屏幕' : Math.round(scale * 100) + '%';
            fit.setAttribute('aria-label', zoom === 0 ? '适合屏幕' : '恢复适合屏幕');
            enlarge.disabled = !ready || zoom === zoomLevels.length - 1;
            if (!ready) return;
            const width = Math.min(canvas.clientWidth - 20,
                (canvas.clientHeight - 20) * photo.naturalWidth / photo.naturalHeight);
            photo.style.width = Math.max(1, width * scale) + 'px';
        }

        function showPage(number) {
            page = number;
            zoom = 0;
            photo.hidden = true;
            pageStatus.textContent = '第 ' + page + ' 页 / 共 ' + count + ' 页';
            pagePicker.value = String(page);
            previous.disabled = page === 1;
            next.disabled = page === count;
            for (const [i, tab] of [...thumbnails.children].entries()) {
                if (i + 1 === page) tab.setAttribute('aria-current', 'page');
                else tab.removeAttribute('aria-current');
            }
            setStatus('正在加载原卷…');
            sizeImage();
            photo.alt = '原卷第 ' + page + ' 页';
            photo.src = base + page;
        }

        photo.addEventListener('load', () => {
            photo.hidden = false;
            setStatus('');
            sizeImage();
            canvas.scrollTo(0, 0);
        });
        photo.addEventListener('error', () => {
            photo.hidden = true;
            sizeImage();
            setStatus('这页原图暂时无法打开。');
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.textContent = '重新加载';
            retry.addEventListener('click', () => {
                photo.removeAttribute('src');
                showPage(page);
            });
            status.append(' ', retry);
        });

        function changeZoom(level) {
            const x = (canvas.scrollLeft + canvas.clientWidth / 2) / canvas.scrollWidth;
            const y = (canvas.scrollTop + canvas.clientHeight / 2) / canvas.scrollHeight;
            zoom = level;
            sizeImage();
            canvas.scrollTo(x * canvas.scrollWidth - canvas.clientWidth / 2,
                y * canvas.scrollHeight - canvas.clientHeight / 2);
        }

        function openViewer(number, link) {
            trigger = link;
            if (!dialog.open) {
                if (!thumbnails.childElementCount) {
                    for (let i = 1; i <= count; i++) {
                        const tab = document.createElement('button');
                        const thumb = document.createElement('img');
                        thumb.alt = '';
                        thumb.loading = 'lazy';
                        thumb.src = base + i;
                        thumb.addEventListener('error', () => { thumb.hidden = true; });
                        tab.type = 'button';
                        tab.append(thumb, document.createTextNode('第 ' + i + ' 页'));
                        tab.addEventListener('click', () => { if (i !== page) showPage(i); });
                        thumbnails.append(tab);
                    }
                }
                document.body.classList.add('source-review-open');
                if (wide.matches) dialog.show();
                else dialog.showModal();
            }
            if (photo.hidden || page !== number) showPage(number);
            else sizeImage();
            if (wide.matches) dialog.scrollIntoView({block:'nearest', inline:'nearest'});
            close.focus({preventScroll:true});
        }

        function closeViewer(restoreFocus = true) {
            dialog.close();
            document.body.classList.remove('source-review-open');
            if (restoreFocus) trigger?.focus({preventScroll:true});
            trigger = null;
        }

        close.addEventListener('click', () => closeViewer());
        dialog.addEventListener('cancel', event => {
            event.preventDefault();
            closeViewer();
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && dialog.open && wide.matches && !document.querySelector('dialog:modal')) {
                event.preventDefault();
                closeViewer();
            }
        });
        wide.addEventListener('change', () => {
            if (!dialog.open) return;
            dialog.close();
            if (wide.matches) dialog.show();
            else dialog.showModal();
            sizeImage();
        });
        new ResizeObserver(sizeImage).observe(canvas);
        previous.addEventListener('click', () => showPage(page - 1));
        next.addEventListener('click', () => showPage(page + 1));
        pagePicker.addEventListener('change', () => showPage(Number(pagePicker.value)));
        out.addEventListener('click', () => changeZoom(zoom - 1));
        fit.addEventListener('click', () => changeZoom(0));
        enlarge.addEventListener('click', () => changeZoom(zoom + 1));

        function launcher(number, label) {
            const link = document.createElement('a');
            link.className = 'source-review-launcher';
            link.href = base + number;
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = label;
            link.setAttribute('aria-controls', dialog.id);
            link.setAttribute('aria-haspopup', 'dialog');
            link.addEventListener('click', event => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                openViewer(number, link);
            });
            return link;
        }

        const allPages = launcher(1, '原卷照片（' + count + ' 页）');
        allPages.classList.add('source-overview-launcher');
        const overview = root.querySelector('.page-sub');
        for (let i = 1; i <= count; i++) pagePicker.add(new Option('第 ' + i + ' 页 / 共 ' + count + ' 页', String(i)));
        const questionLinks = sheet.questions.map((question, index) => {
            const number = question.sourcePage || (count === 1 ? 1 : 0);
            if (number < 1 || number > count) return null;
            const link = launcher(number, '对照原卷 · 第 ' + number + ' 页');
            root.querySelector('#q' + (index + 1) + ' .exam-stem')
                ?.append(link);
            return {number, link};
        });
        if (overview) overview.append(allPages);
        else if (count > 1 || !questionLinks.some(Boolean)) root.querySelector('.exam-stem').prepend(allPages);
        return index => {
            if (!dialog.open) return;
            const source = questionLinks[index];
            if (!source) {
                closeViewer(false);
                return;
            }
            trigger = source.link;
            if (page !== source.number) showPage(source.number);
        };
    }

    async function load() {
        const sample = data.hasAttribute('data-guide') && window.frameElement?.dataset.previewSheet;
        const sheet = JSON.parse(sample || data.content.textContent);
        const sourceBase = data.dataset.sourceBase;
        data.remove();
        if (sheet.version === 2) {
            const exam = await import(assets.examModule);
            const frame = sample && window.frameElement;
            let sourceNavigation;
            document.body.classList.add('exam-reader');
            if (sheet.questions.length === 1 && sheet.layout === 'solved-note') {
                document.body.classList.add('single-note');
                const question = sheet.questions[0];
                const card = makeNode(exam.article(question, 0));
                card.querySelector('h2').textContent = frame ? frame.dataset.previewTitle : sheet.title;
                root.replaceChildren(card);
            } else {
                start(exam.prepare(sheet), exam, sheet.questions, index => sourceNavigation?.(index));
            }
            if (sourceBase && sheet.sourcePageCount > 0) {
                sourceNavigation = enableSourceReview(document.getElementById('source-viewer'), sourceBase, sheet);
            }
            coverSolutions();
            const dialog = document.getElementById('correct-question');
            if (dialog) enableCorrection(dialog, sheet);
            const library = document.createElement('script');
            library.onload = () => exam.typeset(root, window.katex, document.body.classList.contains('single-note'));
            library.src = assets.mathLib;
            document.head.append(library);
        } else {
            start(sheet);
            coverSolutions();
            const edit = document.getElementById('correct-question')?.dataset.edit;
            if (edit) {
                const link = document.createElement('a');
                link.className = 'source-link';
                link.href = edit;
                link.textContent = '编辑笔记原文';
                sourceLink.before(link);
            }
        }
    }
    load().catch(openOriginal);
})();
