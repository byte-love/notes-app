// All filters and chart interactions stay in the owner page. No external chart resources.
(() => {
    const $ = id => document.getElementById('ops-' + id);
    const rows = [...$('users').rows];
    const limit = 12;
    let page = 0;
    function render() {
        const term = $('search').value.trim().toLowerCase();
        const matches = rows.filter(row => row.cells[0].textContent.toLowerCase().includes(term));
        const start = page * limit;
        $('users').replaceChildren(...matches.slice(start, start + limit));
        $('count').textContent = matches.length + ' 人';
        $('empty').hidden = matches.length > 0;
        $('index').textContent = (page + 1) + ' / ' + Math.ceil(matches.length / limit);
        $('index').parentElement.hidden = matches.length <= limit;
        $('prev').disabled = !page;
        $('next').disabled = start + limit >= matches.length;
    }
    $('prev').onclick = () => { page--; render(); };
    $('next').onclick = () => { page++; render(); };
    $('search').oninput = () => { page = 0; render(); };
    document.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => {
        const col = +b.dataset.sort;
        const desc = b.parentElement.getAttribute('aria-sort') !== 'descending';
        document.querySelectorAll('[aria-sort]').forEach(h => h.removeAttribute('aria-sort'));
        b.parentElement.setAttribute('aria-sort', desc ? 'descending' : 'ascending');
        rows.sort((a,b) => {
            const x = a.cells[col].textContent, y = b.cells[col].textContent;
            if (x === '—' || y === '—') return Number(x === '—') - Number(y === '—');
            return (desc ? -1 : 1) * (col >= 6 ? Number(x) - Number(y) : x.localeCompare(y));
        });
        page = 0;
        render();
    });
    render();

    const plot = $('plot'), days = [...$('days').rows].map(row => {
        const [date, active, signups, notes, seconds] = [...row.cells].map(c => c.textContent);
        return {date, active: active === '—' ? null : +active, signups:+signups, notes:+notes, seconds:+seconds};
    });
    const last = days.length - 1;
    let key = 'active', index = last;
    const units = {active:' 人', signups:' 人', notes:' 篇', seconds:' 分钟'};
    function add(tag, attrs, label) {
        const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const [k,v] of Object.entries(attrs)) e.setAttribute(k, v);
        if (label != null) e.textContent = label;
        plot.append(e);
    }
    function draw() {
        const width = plot.clientWidth, left = 48, right = width - 22;
        if (right <= left) return;
        const x = i => left + (right - left) * i / last;
        const values = days.map(d => key === 'seconds' ? d.seconds / 60 : d[key]);
        const max = Math.max(4, Math.ceil(Math.max(...values) / 4) * 4);
        const y = n => 169 - 152 * n / max;
        plot.replaceChildren();
        for (let i=0; i<=4; i++) {
            const n = max*i/4;
            add('line',{x1:left,x2:right,y1:y(n),y2:y(n),stroke:'var(--line)','stroke-dasharray':'3 3'});
            add('text',{x:left-10,y:y(n)+4,'text-anchor':'end'}, n);
        }
        const ticks = width < 400 ? 2 : 4;
        for (let i=0; i<=ticks; i++) {
            const j = Math.round(last*i/ticks);
            add('text',{x:x(j),y:193,'text-anchor':'middle'},days[j].date.slice(5));
        }
        const points = values.map((v,i) => v === null ? '' : x(i)+','+y(v)).filter(Boolean);
        add('polyline',{points:points.join(' '),fill:'none',stroke:'var(--ui-accent)','stroke-width':2.5,'stroke-linejoin':'round'});
        values.forEach((v,i) => {
            if (v !== null && (days.length <= 31 || i === index || points.length === 1))
                add('circle',{cx:x(i),cy:y(v),r:i === index ? 5 : 2.6,fill:'var(--ui-accent)'});
        });
        const v = values[index];
        $('value').textContent = days[index].date + '　' + (v === null ? '未开始统计'
            : (key === 'seconds' && v > 0 && v < 1 ? days[index].seconds + ' 秒' : +v.toFixed(1) + units[key]));
    }
    const modes = document.querySelectorAll('[data-key]');
    modes.forEach(b => b.onclick = () => {
        modes.forEach(el => el.setAttribute('aria-pressed',String(b === el)));
        key = b.dataset.key;
        index = last;
        draw();
    });
    const select = i => { index = Math.min(last,Math.max(0,i)); draw(); };
    plot.onpointermove = plot.onpointerdown = e => {
        const i = Math.round((e.clientX-plot.getBoundingClientRect().left-48)*last/(plot.clientWidth-70));
        if (i !== index) select(i);
    };
    plot.onkeydown = e => {
        if (['ArrowLeft','ArrowRight'].includes(e.key)) {
            e.preventDefault();
            select(index + (e.key === 'ArrowLeft' ? -1 : 1));
        }
    };
    new ResizeObserver(draw).observe(plot);
    draw();

    // Never reveal a previous session's table on history restoration.
    window.addEventListener('pagehide', () => { document.body.hidden = true; });
    window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
})();
