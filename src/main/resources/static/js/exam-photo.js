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
    const options = (q.options || []).map(option => node('li', {},
        node('strong', {class:'exam-option-letter'}, option.slice(0,1)), text('span', option.slice(2).trim())));
    return node('article', {class: 'question', id},
        box('question-hero exam-hero', box('exam-stem', box('kicker', node('span', {}, number(q)), text('span', q.concepts.join(' · '))),
            node('h2', {tabindex: '-1'}, q.topic), text('p', q.stem),
            ...(options.length ? [node('ul', {class:'exam-options', 'aria-label':'题目选项'}, ...options)] : []))),
        ...(q.review ? [node('aside', {class: 'note review', id: id + '-review', tabindex: '-1'},
            node('b', {}, '待核原卷'), text('p', q.review))] : []),
        ...(q.studentWork ? [node('aside', {class: 'note'}, node('b', {}, '照片中的作答'), text('p', q.studentWork))] : []),
        ...(solution.length ? [box('solution', ...solution)] : []));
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
        node('p', {class: 'page-sub'}, (exam.subject ? exam.subject + '　·　' : '') + '共 ' + qs.length + ' 题'
            + (reviews.length ? '　·　' + reviews.length + ' 题待核原卷' : ''))),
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
        box('star-legend', node('span', {class: 'planet-key'}, '题目'), node('span', {class: 'moon-key'}, '知识点')),
        node('div', {class: 'star-chart', role: 'group', 'aria-label': '试卷星图，选择知识点或打开题目'}),
        node('section', {class: 'atlas-focus', 'aria-labelledby': 'method-title'},
            box('atlas-focus-head', node('h3', {id: 'method-title'}), node('p', {id: 'method-description'})),
            node('nav', {class: 'atlas-questions', id: 'method-links', 'aria-label': '关联题目'})));
    return {version: 1, nodes: [head, reader, atlas], methods};
}

// Each question anchors a cluster. A shared concept has one moon, linked to every question that uses it.
export function mountStars(chart, questions, methods) {
    const ns = 'http://www.w3.org/2000/svg';
    function draw(parent, tag, attrs, text) {
        const el = document.createElementNS(ns, tag);
        for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
        if (text) el.textContent = text;
        parent.append(el);
        return el;
    }
    const clusters = questions.map(() => []);
    for (const method of methods) clusters[Number(method.links[0].target.slice(1)) - 1].push(method);
    let columns = 0;
    function layout() {
        if (!chart.clientWidth) return;
        const count = Math.min(questions.length, Math.max(1, Math.floor(chart.clientWidth / 320)), 3);
        if (count === columns) return;
        columns = count;
        const width = 340, positions = [], moons = [];
        let top = 0;
        for (let row = 0; row < questions.length; row += count) {
            const group = clusters.slice(row, row + count);
            const height = Math.max(226, ...group.map(list => list.length > 6 ? 375 : list.length > 3 ? 280 : 226));
            group.forEach((list, col) => {
                const x = (col + .5) * width, y = top + height / 2;
                positions.push({x, y});
                list.forEach((method, i) => {
                    const outer = list.length > 6 && i >= 4;
                    const n = list.length <= 6 ? list.length : outer ? list.length - 4 : 4;
                    const angle = 2 * Math.PI * (outer ? i - 4 + .5 : i) / n - Math.PI / 2 + (row + col) % 3 * .19 + .32;
                    const rx = list.length <= 6 || outer ? 116 : 68;
                    const ry = outer ? 151 : list.length > 3 ? 98 : 75;
                    moons.push({method, x:x + rx * Math.cos(angle), y:y + ry * Math.sin(angle)});
                });
            });
            top += height;
        }
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 ' + count * width + ' ' + top);
        svg.setAttribute('aria-label', '题目与知识点的关联');
        const defs = draw(svg,'defs',{});
        for (const [id, light, dark] of [['planet','#c6e3cf','#659c83'],['moon','#fee7aa','#b8753e']]) {
            const fill = draw(defs,'radialGradient',{id:'star-'+id,cx:'.3',cy:'.25',r:'.85'});
            draw(fill,'stop',{offset:'0','stop-color':light});
            draw(fill,'stop',{offset:'1','stop-color':dark});
        }
        for (const {method,x,y} of moons) for (const target of method.links) {
            const q = positions[Number(target.target.slice(1)) - 1];
            draw(svg,'path',{class:'star-edge','data-method':method.id,d:'M'+x+' '+y+' L'+q.x+' '+q.y});
        }
        function star(x,y,kind,hash,label,caption,radius) {
            const a = draw(svg,'a',{href:'#'+hash,class:'star '+kind,'aria-label':label});
            draw(a,'title',{},label);
            const g = draw(a,'g',{transform:'translate('+x+' '+y+')'});
            draw(g,'circle',{class:'star-hit',r:Math.max(23,radius+6)});
            draw(g,'circle',{class:'star-halo',r:radius+4});
            draw(g,'circle',{r:radius,fill:'url(#star-'+kind+')'});
            if (kind === 'planet') draw(g,'ellipse',{class:'planet-ring',rx:radius+7,ry:radius*.31,transform:'rotate(-24)'});
            const chars = Array.from(caption);
            draw(g,'text',{y:radius+17,'text-anchor':'middle'},chars.length>8 ? chars.slice(0,7).join('')+'…' : caption);
        }
        questions.forEach((q,i) => star(positions[i].x,positions[i].y,'planet',questionId(i),number(q)+' · '+q.topic,q.number+' · '+q.topic,20));
        for (const {method,x,y} of moons) star(x,y,'moon','map-'+method.id,method.name,method.name,9);
        chart.replaceChildren(svg);
        selectStars(chart,methods.find(m=>'#map-'+m.id===location.hash) || methods[0]);
    }
    new ResizeObserver(layout).observe(chart);
    layout();
}

export function selectStars(chart, method) {
    if (!method) return;
    const targets = new Set(method.links.map(l=>'#'+l.target));
    for (const edge of chart.querySelectorAll('.star-edge')) edge.classList.toggle('lit',edge.dataset.method===method.id);
    for (const a of chart.querySelectorAll('.star')) {
        const href=a.getAttribute('href'), active=href==='#map-'+method.id;
        a.classList.toggle('lit',active || targets.has(href));
        if (active) a.setAttribute('aria-current','true'); else a.removeAttribute('aria-current');
    }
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
                parts.push(el.dataset.formulaFallback || raw);
            }
            last = match.index + raw.length;
        }
        if (parts.length) el.replaceChildren(...parts, value.slice(last));
    }
}
