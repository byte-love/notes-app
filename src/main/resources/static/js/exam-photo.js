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

export function prepare(exam) {
    const qs = exam.questions;
    const grouped = new Map();
    const indexLinks = [], reviews = [];
    qs.forEach((q, i) => {
        const id = questionId(i);
        for (const name of new Set(q.concepts)) {
            if (!grouped.has(name)) grouped.set(name, {id: 'm' + (grouped.size + 1), name, links: []});
            grouped.get(name).links.push({target: id, name: number(q), label: q.topic});
        }
        if (q.review) reviews.push(link(id + '-review', number(q) + ' · ' + q.topic));
        indexLinks.push(node('a', {href: '#' + id}, node('span', {class: 'q-no'}, q.number), q.topic,
            ...(q.review ? [node('span', {class: 'flag-dot', 'aria-label': '待核原卷'})] : [])));
    });
    const methods = [...grouped.values()];
    for (const m of methods) m.description = '关联 ' + m.links.length + ' 道题';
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
    const atlas = node('section', {class: 'map-view exam-atlas', id: 'atlas', hidden: ''},
        box('atlas-head', node('h2', {id: 'atlas-title', tabindex: '-1'}, '本卷知识图谱'),
            node('p', {}, methods.length + ' 个知识点 · ' + qs.length + ' 道题')),
        node('nav', {class: 'atlas-topics', 'aria-label': '选择知识点'},
            ...methods.map(m => link('map-' + m.id, m.name))),
        node('section', {class: 'atlas-focus', 'aria-labelledby': 'method-title'},
            box('atlas-focus-head', node('h3', {id: 'method-title'}), node('p', {id: 'method-description'})),
            node('nav', {class: 'atlas-questions', id: 'method-links', 'aria-label': '关联题目'})));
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
