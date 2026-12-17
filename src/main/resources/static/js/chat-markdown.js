// Parse GFM into tokens, then construct only known DOM nodes. Raw HTML, images,
// embedded controls and arbitrary URL schemes from model output are never inserted.
(() => {
    if (!window.ChatSyntax) return;
    const {Marked,hljs} = window.ChatSyntax;
    const formula = /^(?:\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([^\n]+?\\\)|\$(?!\s)[^\n$]+?\$)/;
    const parser = new Marked({gfm:true, breaks:true, extensions:[{
        name:'math', level:'inline',
        start(src) { return src.search(/\$|\\[[(]/); },
        tokenizer(src) {
            const m = formula.exec(src);
            if (m) return {type:'math',raw:m[0],text:m[0]};
        }
    }]});
    function node(tag,cls,text) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text != null) el.textContent = text;
        return el;
    }
    function codeBlock(token,final) {
        const lang = (token.lang || '').split(/\s/)[0].slice(0,25).toLowerCase();
        const block = node('div','md-code');
        const header = node('div','md-code-head');
        const code = node('code',null,token.text);
        const pre = node('pre');
        header.append(node('span',null,lang || '代码'));
        if (final) {
            if (lang && hljs.getLanguage(lang) && token.text.length < 40000) {
                // Only the local highlighter generates these escaped spans.
                code.innerHTML = hljs.highlight(token.text,{language:lang,ignoreIllegals:true}).value;
            }
            const copy = node('button',null,'复制代码');
            copy.type='button';
            copy.onclick=async()=>{
                try {
                    await navigator.clipboard.writeText(token.text);
                    copy.textContent='已复制';
                } catch {
                    window.getSelection().selectAllChildren(code);
                    copy.textContent='已选中，请复制';
                }
                setTimeout(()=>copy.textContent='复制代码',1600);
            };
            header.append(copy);
        }
        pre.append(code);
        block.append(header,pre);
        return block;
    }
    function render(root,value,final=true) {
        function fill(parent,tokens,depth=0) {
            if (depth>30) throw new Error('Nested Markdown');
            const children=(el,t)=>fill(el,t.tokens || [],depth+1);
            for (const t of tokens) {
                switch(t.type) {
                    case 'space': break;
                    case 'br': case 'hr': parent.append(node(t.type)); break;
                    case 'heading': parent.append(children(node('h'+Math.min(t.depth+2,6)),t)); break;
                    case 'paragraph': parent.append(children(node('p'),t)); break;
                    case 'blockquote': case 'strong': case 'em': case 'del':
                        parent.append(children(node(t.type),t)); break;
                    case 'list': {
                        const list=node(t.ordered?'ol':'ul');
                        if (t.ordered) list.start=t.start;
                        for (const item of t.items) {
                            const li=node('li');
                            if (item.task) li.append(item.checked?'☑ ':'☐ ');
                            list.append(children(li,item));
                        }
                        parent.append(list);
                        break;
                    }
                    case 'table': {
                        const wrap=node('div','md-table'), table=node('table');
                        const row=(cells,tag)=>{
                            const tr=node('tr');
                            cells.forEach((c,i)=>{
                                const cell=children(node(tag),c);
                                if (t.align[i]) cell.style.textAlign=t.align[i];
                                tr.append(cell);
                            });
                            return tr;
                        };
                        table.createTHead().append(row(t.header,'th'));
                        const body=table.createTBody();
                        t.rows.forEach(cells=>body.append(row(cells,'td')));
                        wrap.append(table);
                        parent.append(wrap);
                        break;
                    }
                    case 'link': {
                        if (!/^https?:\/\//i.test(t.href) || (URL.canParse && !URL.canParse(t.href))) {
                            children(parent,t);
                            break;
                        }
                        const a=node('a');
                        a.href=t.href;
                        a.rel='noopener noreferrer nofollow';
                        a.target='_blank';
                        parent.append(children(a,t));
                        break;
                    }
                    case 'codespan': parent.append(node('code',null,t.text)); break;
                    case 'code': parent.append(codeBlock(t,final)); break;
                    case 'text':
                        if (t.tokens) {children(parent,t);break;}
                        // Drop stray internal markers in prose. Never convert them into unverified links.
                        const plain = t.text.replace(/\{\{note:\d{1,3}\}\}/g,'');
                        if (/\d\/\d/.test(plain)) {parent.append(node('span','exam-text',plain));break;}
                        parent.append(plain);
                        break;
                    case 'math': parent.append(node('span','exam-text',t.text)); break;
                    case 'escape': parent.append(t.text); break;
                    case 'image': parent.append(t.text || '图片'); break;
                    default: parent.append(t.raw || '');
                }
            }
            return parent;
        }
        try {
            const parts = fill(document.createDocumentFragment(),parser.lexer(value));
            root.classList.add('ai-markdown');
            root.replaceChildren(parts);
            if (final && root.querySelector('.exam-text')) window.QuestionFields?.typesetPreview(root);
        } catch {
            root.classList.remove('ai-markdown');
            root.textContent=value;
        }
    }
    window.ChatMarkdown={render};
})();
