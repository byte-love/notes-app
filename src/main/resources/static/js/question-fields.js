// 文字和公式分别编辑。未改动的公式保留原始写法，写入仍使用原有的文本字段。
const FormulaFields = (() => {
    const libraryUrl = new URL(document.currentScript.dataset.mathEditor, location.href);
    const sources = new WeakMap();
    let loading;
    function library() {
        if (!loading) loading = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = libraryUrl.href;
            script.onload = () => {
                MathfieldElement.fontsDirectory = new URL('fonts/', libraryUrl).href;
                MathfieldElement.soundsDirectory = null;
                MathfieldElement.locale = 'zh-cn';
                resolve();
            };
            script.onerror = () => { loading = null; reject(new Error('公式编辑器加载失败')); };
            document.head.append(script);
        });
        return loading;
    }
    // 与阅读器支持的数学分隔符一致，也识别无分隔符的普通数字分数。
    const token = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\s)[^\n$]+?\$|\\(?:dfrac|tfrac|frac)\s*\{[^{}]+\}\s*\{[^{}]+\}|(?<![\w/])\d+\/\d+(?![\w/])/g;
    function parts(value) {
        return Array.from(value.matchAll(token));
    }
    function formula(raw) {
        if (/^\d/.test(raw)) return raw.replace(/^(\d+)\/(\d+)$/, '\\frac{$1}{$2}');
        if (raw.startsWith('\\') && !['[','('].includes(raw[1])) return raw;
        const edge = raw.startsWith('$$') || raw.startsWith('\\') ? 2 : 1;
        return raw.slice(edge, -edge).replace(/(?<![\w/])(\d+)\/(\d+)(?![\w/])/g, '\\frac{$1}{$2}');
    }
    // 常见分式用系统输入框。上下两格各自获得焦点，手机可直接用数字键盘替换。
    function simpleExpression(raw, latex, label) {
        const fraction = /\\(?:dfrac|tfrac|frac)\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g;
        const hits = [...latex.matchAll(fraction)];
        if (!hits.length || /[\\{}_^]/.test(latex.replace(fraction,'')) ||
            hits.some(hit => /[\\{}_^]/.test(hit[1] + hit[2]))) return null;
        const expr = document.createElement('span');
        expr.className = 'fraction-expression';
        let last = 0;
        function symbols(value) {
            if (!value) return;
            const span = document.createElement('span');
            span.className = 'formula-prose fraction-symbols';
            span.contentEditable = 'plaintext-only';
            span.setAttribute('role','textbox');
            span.setAttribute('aria-label',label + '算式');
            span.textContent = value;
            expr.append(span);
        }
        for (const hit of hits) {
            symbols(latex.slice(last,hit.index));
            const pair = document.createElement('span');
            pair.className = 'fraction-pair';
            for (const [i, part] of ['分子','分母'].entries()) {
                const field = document.createElement('input');
                field.type = 'text';
                field.setAttribute('aria-label',label + ' ' + part);
                field.value = hit[i + 1];
                field.autocomplete = 'off';
                field.spellcheck = false;
                if (/^\d+$/.test(field.value)) field.inputMode = 'numeric';
                const resize = () => field.style.width = Math.min(18, Math.max(2,field.value.length + 1)) + 'ch';
                resize();
                field.addEventListener('input',resize);
                field.addEventListener('focus',() => field.select());
                field.addEventListener('pointerdown', () => {
                    if (document.activeElement !== field)
                        field.addEventListener('pointerup', () => field.select(), {once:true});
                });
                pair.append(field);
            }
            expr.append(pair);
            last = hit.index + hit[0].length;
        }
        symbols(latex.slice(last));
        sources.set(expr,{raw,original:expressionValue(expr)});
        return expr;
    }
    function expressionValue(expr) {
        return Array.from(expr.children, el => {
            if (!el.classList.contains('fraction-pair')) return el.textContent;
            const [numerator,denominator] = el.children;
            return '\\frac{' + numerator.value.trim() + '}{' + denominator.value.trim() + '}';
        }).join('');
    }
    function render(input, label, matches, expressions) {
        const group = document.createElement('div');
        group.className = 'formula-field';
        group.dataset.visualName = input.name;
        group.setAttribute('role','group');
        group.setAttribute('aria-label', label);
        const source = input.value;
        const text = (value) => {
            const span = document.createElement('span');
            span.className = 'formula-prose';
            span.contentEditable = 'plaintext-only';
            span.setAttribute('role','textbox');
            span.setAttribute('aria-label',label + '文字');
            span.textContent = value;
            group.append(span);
        };
        let last = 0;
        for (const [index, match] of matches.entries()) {
            text(source.slice(last, match.index));
            if (expressions[index]) {
                group.append(expressions[index]);
                last = match.index + match[0].length;
                continue;
            }
            const field = document.createElement('math-field');
            field.setAttribute('aria-label',label + '公式');
            field.setAttribute('popover-policy','off');
            field.setAttribute('smart-fence','false');
            field.value = formula(match[0]);

            field.addEventListener('focusin', () => {
                window.mathVirtualKeyboard.container = field.closest('dialog[open]') || document.body;
            });
            group.append(field);
            sources.set(field,{raw:match[0],original:field.value});
            last = match.index + match[0].length;
        }
        text(source.slice(last));
        input.replaceWith(group);
        // MathLive 在接入 DOM 后规范化公式。以此比较，只重新序列化真正改过的公式。
        for (const field of group.querySelectorAll('math-field')) sources.get(field).original = field.value;
    }
    function enhance(input, label) {
        const matches = parts(input.value);
        if (!matches.length) return;
        const original = input.value;
        const expressions = matches.map(match => simpleExpression(match[0],formula(match[0]),label));
        if (expressions.every(Boolean)) {
            render(input,label,matches,expressions);
            return;
        }
        library().then(() => {
            if (!input.isConnected || input.value !== original) return;
            const card = input.closest('.ai-proposal');
            render(input,label,matches,expressions);
            card?.dispatchEvent(new Event('draft-editing'));
        }).catch(() => { /* 网络失败时原文本框还可继续编辑、保存。 */ });
    }
    function read(group) {
        return Array.from(group.children, part => {
            const source = sources.get(part);
            if (!source) return part.innerText;
            const value = part.localName === 'math-field' ? part.value : expressionValue(part);
            if (value === source.original) return source.raw;
            if (!value.trim()) return '';
            const display = source.raw.startsWith('$$') || source.raw.startsWith('\\[');
            const delimiter = display ? '$$' : '$';
            return delimiter + value + delimiter;
        }).join('');
    }
    return {enhance, read, parts};
})();

// 同一组字段用于识卷草稿和已收录的题目。
window.QuestionFields = (() => {
    const names = {number:'题号', topic:'小标题', stem:'题干', steps:'解题步骤', answer:'答案', concepts:'知识点', review:'待核原卷'};
    const limits = {number:40, topic:160, stem:16000, steps:6000, answer:4000, concepts:80, review:1200};
    const assets = document.currentScript.dataset;
    let previewRenderer;
    function typesetPreview(body) {
        if (!previewRenderer) {
            const katex = new Promise((resolve,reject) => {
                if (window.katex) { resolve(window.katex); return; }
                const script = document.createElement('script');
                script.src = assets.mathLib;
                script.onload = () => resolve(window.katex);
                script.onerror = reject;
                document.head.append(script);
            });
            previewRenderer = Promise.all([import(assets.examModule),katex]).catch(error => {
                previewRenderer = null;
                throw error;
            });
        }
        previewRenderer.then(([exam,katex]) => exam.typeset(body,katex,true)).catch(() => {});
    }
    function render(fields, question) {
        fields.replaceChildren();
        let hasFormulas = false;
        for (const [name, label] of Object.entries(names)) {
            const list = Array.isArray(question[name]);
            const values = list && question[name].length ? question[name] : [list ? '' : question[name]];
            values.forEach((value, i) => {
                const visual = /^(stem|steps|answer|review)$/.test(name) && FormulaFields.parts(value).length > 0;
                const row = document.createElement(visual ? 'div' : 'label');
                if (visual) row.className = 'formula-row';
                row.dataset.field = name;
                row.textContent = list ? label + ' ' + (i + 1) : label;
                const input = document.createElement(['number','topic','concepts'].includes(name) ? 'input' : 'textarea');
                input.name = name;
                input.maxLength = limits[name];
                input.required = ['number','topic','stem'].includes(name);
                input.value = value;
                row.append(input);
                fields.append(row);
                if (visual) {
                    hasFormulas = true;
                    input.setAttribute('aria-label',row.firstChild.textContent);
                    FormulaFields.enhance(input, row.firstChild.textContent);
                }
            });
        }
        if (hasFormulas) {
            const tip = document.createElement('p');
            tip.className = 'formula-help';
            tip.textContent = '轻点分子或分母即可修改。';
            fields.prepend(tip);
        }
    }
    function read(fields) {
        const q = {steps:[], concepts:[]};
        for (const input of fields.querySelectorAll('input[name],textarea[name],[data-visual-name]')) {
            const name = input.dataset.visualName || input.name;
            const value = (input.dataset.visualName ? FormulaFields.read(input) : input.value).trim();
            if (Array.isArray(q[name])) {
                if (value) q[name].push(value);
            } else q[name] = value;
        }
        return q;
    }
    function error(q) {
        for (const [key, limit] of Object.entries(limits)) {
            const values = Array.isArray(q[key]) ? q[key] : [q[key]];
            if (values.some(value => /\\(?:dfrac|tfrac|frac)\s*\{\s*\}|\\(?:dfrac|tfrac|frac)\s*\{[^{}]*\}\s*\{\s*\}/.test(value || '')))
                return names[key] + '里有空白的分子或分母，请填写。';
            if (values.some(value => value?.length > limit)) return names[key] + '过长，请缩短后保存。';
        }
        if (!q.number || !q.topic || !q.stem) return '请填写题号、小标题和题干。';
        if (!q.review && (!q.answer || !q.steps.length || !q.concepts.length))
            return '请补全答案、步骤和知识点，或在「待核原卷」写明待确认之处。';
        return '';
    }
    return {render, read, error, typesetPreview};
})();
