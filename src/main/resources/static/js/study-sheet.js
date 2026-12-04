// 阅读稿是笔记所有者的结构化数据；普通正文仍走原来的 Markdown 编辑器。
(() => {
    const root = document.getElementById('study-content');
    const sourceLink = document.getElementById('original-note');
    const data = document.getElementById('study-data');
    const assets = document.currentScript.dataset;
    const svg = 'http://www.w3.org/2000/svg';
    const math = 'http://www.w3.org/1998/Math/MathML';
    const words = value => new Set(value.split(' '));
    const htmlTags = words('a article aside b caption details div em figcaption figure footer h1 h2 h3 h4 i input label li nav ol p section small span strong summary table tbody td th thead tr');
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

    function start(sheet) {
        if (sheet.version !== 1 || !sheet.nodes.length) throw new Error('Unknown study sheet');
        root.replaceChildren(...sheet.nodes.map(node => makeNode(node)));
        const questions = [...root.querySelectorAll('.question')];
        const methods = new Map(sheet.methods.map(method => [method.id, method]));
        const byId = id => document.getElementById(id);
        let question = questions[0].id;
        let method = sheet.methods[0]?.id;
        function current(element, active, value = 'page') {
            if (active) element.setAttribute('aria-current', value);
            else element.removeAttribute('aria-current');
        }
        function showMap(id) {
            method = id;
            const selected = methods.get(id);
            const targets = new Set(selected.links.map(link => link.target));
            for (const edge of root.querySelectorAll('#network .edge')) {
                const active = edge.dataset.method === id;
                edge.classList.toggle('active', active);
                edge.querySelector('.edge-line').setAttribute('marker-end', active ? 'url(#arrow-on)' : 'url(#arrow-normal)');
            }
            for (const link of root.querySelectorAll('#network .method, #mobile-methods a, .atlas-topics a')) {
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
            for (const a of root.querySelectorAll('.q-list a')) current(a, a.hash === '#' + question);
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
            if (isMap) showMap(mapId);
            else showQuestion(article ? questions.indexOf(article) : 0);
            byId('reading-tab').href = '#' + question;
            if (method) byId('map-tab').href = '#map-' + method;
            if (article && target !== article) {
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
    function enableCorrection(dialog, sheet) {
        const form = dialog.querySelector('form');
        const fields = form.querySelector('.question-fields');
        const status = form.querySelector('[role="alert"]');
        const save = form.querySelector('button[type="submit"]');
        const cancel = form.querySelector('[data-cancel]');
        let index;
        function openEditor(i) {
            index = i;
            status.textContent = '';
            QuestionFields.render(fields, sheet.questions[i]);
            dialog.showModal();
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
            meta.before(toolbar);
            toolbar.append(meta, button);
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
                const response = await fetch(dialog.dataset.save + index, {
                    method:'POST', headers:{'Content-Type':'application/json', 'X-CSRF-TOKEN':document.querySelector('meta[name="_csrf"]').content},
                    body:JSON.stringify({original, edited})
                });
                if (response.status !== 204) {
                    status.textContent = response.status === 409 ? '这道题已有其他修改，请复制你的修改后刷新页面。' : '保存失败，请检查登录状态后重试。';
                    return;
                }
                history.replaceState(null, '', '#q' + (index + 1));
                location.reload();
            } catch {
                status.textContent = '连接失败，修改仍在这里，可以重试。';
            } finally {
                save.disabled = cancel.disabled = false;
            }
        });
    }

    async function load() {
        const sample = data.hasAttribute('data-guide') && window.frameElement?.dataset.previewSheet;
        const sheet = JSON.parse(sample || data.content.textContent);
        data.remove();
        if (sheet.version === 2) {
            const exam = await import(assets.examModule);
            const frame = sample && window.frameElement;
            if (sheet.questions.length === 1 && sheet.layout === 'solved-note') {
                document.body.classList.add('single-note');
                const question = sheet.questions[0];
                const card = makeNode(exam.article(question, 0));
                card.querySelector('h2').textContent = frame ? frame.dataset.previewTitle : sheet.title;
                root.replaceChildren(card);
            } else {
                start(exam.prepare(sheet));
            }
            const dialog = document.getElementById('correct-question');
            if (dialog) enableCorrection(dialog, sheet);
            const library = document.createElement('script');
            library.onload = () => exam.typeset(root, window.katex, document.body.classList.contains('single-note'));
            library.src = assets.mathLib;
            document.head.append(library);
        } else {
            start(sheet);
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
