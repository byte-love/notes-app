// 将识图数据排成现有阅读器的题目和知识图谱。所有用户文字均作为文本节点处理。
const node = (tag, attrs, ...children) => [tag, attrs, ...children];
const box = (cls, ...children) => node('div', {class: cls}, ...children);
const text = (tag, value) => node(tag, {class: 'exam-text'}, value);
const link = (hash, label, attrs = {}) => node('a', {href: '#' + hash, ...attrs}, label);
const number = q => /^\d+$/.test(q.number) ? '第 ' + q.number + ' 题' : q.number;
const questionId = index => 'q' + (index + 1);

export function article(q, i) {
    const id = questionId(i);
    const solution = [];
    if (q.steps.length) solution.push(node('h3', {}, '解题过程'),
        node('ol', {class: 'steps'}, ...q.steps.map(step => node('li', {}, text('p', step)))));
    if (q.answer) solution.push(box('answer', node('span', {}, '答案'), text('strong', q.answer)));
    if (q.review) solution.push(node('aside', {class: 'note review', id: id + '-review', tabindex: '-1'},
        node('b', {}, '待核原卷'), text('p', q.review)));
    return node('article', {class: 'question', id},
        box('question-hero exam-hero', box('exam-stem', box('kicker', node('span', {}, number(q)), q.concepts.join(' · ')),
            node('h2', {tabindex: '-1'}, q.topic), text('p', q.stem))),
        box('solution', ...solution));
}

function graph(questions, methods) {
    const row = 58, top = 44;
    const ypos = i => top + i * row;
    const svgNode = (x, y, hash, label, cls) => {
        const chars = Array.from(label);
        return node('a', {class: 'map-node ' + cls, href: '#' + hash, 'aria-label': label},
            node('rect', {x: String(x), y: String(y), width: '232', height: '38', rx: '9'}),
            node('text', {class: 'node-name', x: String(x + 10), y: String(y + 25)},
                chars.length > 13 ? chars.slice(0, 12).join('') + '…' : label));
    };
    const edges = [];
    const methodNodes = methods.map((method, i) => {
        for (const ref of method.links) {
            const y1 = ypos(i) + 19, y2 = ypos(ref.index) + 19;
            edges.push(node('g', {class: 'edge', 'data-method': method.id},
                node('path', {class: 'edge-line', d: 'M244 ' + y1 + ' C300 ' + y1 + ' 340 ' + y2 + ' 400 ' + y2})));
        }
        return svgNode(12, ypos(i), 'map-' + method.id, method.name, 'method');
    });
    const questionNodes = questions.map((q, i) => svgNode(402, ypos(i), questionId(i),
        number(q) + ' · ' + q.topic, 'question-node'));
    function marker(id, color) {
        return node('marker', {id, viewBox: '0 0 8 8', refX: '7', refY: '4', markerWidth: '5', markerHeight: '5', orient: 'auto'},
            node('path', {d: 'M0 0 L8 4 L0 8 Z', fill: color}));
    }
    return node('svg', {id: 'network', viewBox: '0 0 650 ' + (top + Math.max(questions.length, methods.length) * row),
        'aria-label': '知识点与题目的对应关系'},
        node('defs', {}, marker('arrow-on', '#335fc3'), marker('arrow-normal', '#a3b1c5')),
        node('text', {class: 'column-title', x: '18', y: '25'}, '解题方法'),
        node('text', {class: 'column-title', x: '410', y: '25'}, '对应题目'), ...edges, ...methodNodes, ...questionNodes);
}

export function prepare(exam) {
    const qs = exam.questions;
    const grouped = new Map();
    const indexLinks = [], reviews = [];
    qs.forEach((q, i) => {
        const id = questionId(i);
        for (const name of new Set(q.concepts)) {
            if (!grouped.has(name)) grouped.set(name, {id: 'm' + (grouped.size + 1), name, links: []});
            grouped.get(name).links.push({target: id, index: i, name: number(q), label: q.topic});
        }
        if (q.review) reviews.push(link(id + '-review', number(q) + ' · ' + q.topic));
        indexLinks.push(node('a', {href: '#' + id}, node('span', {class: 'q-no'}, q.number), q.topic,
            ...(q.review ? [node('span', {class: 'flag-dot', 'aria-label': '待核原卷'})] : [])));
    });
    const methods = [...grouped.values()];
    for (const m of methods) m.description = '这份试卷中有 ' + m.links.length + ' 道题用到「' + m.name + '」。';
    const firstMap = methods.length ? 'map-' + methods[0].id : 'q1';
    const head = box('page-head', box('exam-heading', node('h1', {}, exam.title),
        node('p', {class: 'page-sub'}, '共 ' + qs.length + ' 题' + (reviews.length ? '　·　' + reviews.length + ' 题待核原卷' : ''))),
        node('nav', {class: 'view-switch', 'aria-label': '阅读视图'}, link('q1', '题目解析', {id: 'reading-tab'}),
            link(firstMap, '知识图谱', {id: 'map-tab', ...(methods.length ? {} : {hidden: ''})})));
    const rail = node('aside', {class: 'rail'}, node('h2', {class: 'rail-title'}, '本页题目'),
        node('nav', {class: 'q-list', 'aria-label': '本页题目'}, ...indexLinks),
        ...(reviews.length ? [box('rail-notes', node('h2', {}, '待核原卷'), ...reviews)] : []));
    const reader = node('section', {class: 'reader-grid', id: 'reader'}, rail, box('questions', ...qs.map(article),
        node('nav', {class: 'page-turn'}, link('q1', '上一题', {id: 'prev-q'}), link('q1', '下一题', {id: 'next-q'}))));
    const atlas = node('section', {class: 'map-view', id: 'atlas', hidden: ''},
        box('atlas-head', node('h2', {id: 'atlas-title', tabindex: '-1'}, '本卷知识图谱')),
        box('map-grid', box('map-board graph-paper exam-network', graph(qs, methods),
            node('nav', {id: 'mobile-methods', 'aria-label': '解题方法'}, ...methods.map(m => link('map-' + m.id, m.name)))),
            node('aside', {class: 'method-card'}, node('h3', {id: 'method-title'}), node('p', {id: 'method-description'}),
                node('h4', {}, '相关题目'), node('div', {id: 'method-links'}))));
    return {version: 1, nodes: [head, reader, atlas], methods};
}

export function typeset(root, katex, plainFractions = false) {
    const formula = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\s)[^\n$]+?\$)/g;
    const tokens = plainFractions ? new RegExp(formula.source + '|\\b\\d+/\\d+\\b', 'g') : formula;
    for (const el of root.querySelectorAll('.exam-text')) {
        const value = el.textContent;
        const parts = [];
        let last = 0;
        for (const match of value.matchAll(tokens)) {
            parts.push(value.slice(last, match.index));
            const raw = match[0], display = raw.startsWith('$$') || raw.startsWith('\\[');
            const offset = raw.startsWith('$') && !display ? 1 : 2;
            const span = document.createElement('span');
            span.className = display ? 'exam-formula exam-formula-block' : 'exam-formula';
            try {
                const expression = /^\d/.test(raw) ? raw.replace(/^(\d+)\/(\d+)$/, '\\frac{$1}{$2}') : raw.slice(offset, -offset);
                katex.render(expression, span, {output: 'mathml', displayMode: display, trust: false, maxSize: 12});
                parts.push(span);
            } catch {
                parts.push(raw);
            }
            last = match.index + raw.length;
        }
        if (parts.length) el.replaceChildren(...parts, value.slice(last));
    }
}
