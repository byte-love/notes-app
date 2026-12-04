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
        select.value=option.value;
        root.querySelector('#picker-current').textContent=option.querySelector('.picker-title').textContent;
        for(const row of options) row.setAttribute('aria-pressed',String(row===option));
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
    const paper = root.querySelector('#review-paper');
    const status = root.querySelector('#review-status');
    const account = document.querySelector('meta[name="user-name"]').content;
    function element(tag, value, cls) {
        const el = document.createElement(tag);
        if (value) el.textContent = value;
        if (cls) el.className = cls;
        return el;
    }
    async function request(path, data, useKey = false) {
        const headers = {'Content-Type':'application/json','X-CSRF-TOKEN':App.csrf()};
        if (useKey) {
            const key = localStorage.getItem('agent-key:' + account);
            if (!key) throw new Error('请点笔记助手头像，保存 DeepSeek API Key 后再试。');
            headers['X-Agent-Key'] = key;
        }
        const response = await fetch(root.dataset.base + path, {method:'POST', headers, body:JSON.stringify(data)});
        const json = await response.json().catch(() => ({}));
        if (!response.ok || response.redirected) throw new Error(json.errorMessage || json.message || json.error || '请求未成功，请确认已登录后重试。');
        return json;
    }
    function typeset(el) { window.QuestionFields?.typesetPreview(el); }
    function render(deck) {
        const form = element('form');
        form.append(element('h2',deck.title));
        if (deck.passage) form.append(element('div',deck.passage,'review-passage exam-text'));
        const fields = deck.questions.map((q,i) => {
            const field = element('fieldset', '', 'review-question');
            const title = element('h3',q.stem,'exam-text');
            title.id='review-question-'+i;
            field.setAttribute('aria-labelledby',title.id);
            field.append(title);
            if (q.type === 'choice') {
                for (const option of q.options) {
                    const label = element('label');
                    const radio = element('input');
                    radio.type='radio'; radio.name='question-'+i; radio.value=option; radio.required=true;
                    label.append(radio,element('span',option,'exam-text')); field.append(label);
                }
            } else {
                const input = element(q.type === 'short' ? 'textarea' : 'input');
                if (q.type==='blank') input.type='text';
                input.placeholder=q.type==='short'?'写下你的思路':'填写答案'; input.required=true; input.maxLength=6000;
                input.setAttribute('aria-labelledby', title.id);
                field.append(input);
            }
            form.append(field);
            return field;
        });
        const submit=element('button','提交并核对','review-action');
        form.append(submit); paper.replaceChildren(form); typeset(form);
        form.addEventListener('submit',async event => {
            event.preventDefault();
            const answers=fields.map(f => f.querySelector('input:checked,textarea,input[type=text]')?.value.trim() || '');
            if (answers.some(x=>!x)) {status.textContent='请先完成每道题。';return;}
            submit.disabled=true;
            try {
                const data=await request('/'+deck.id+'/check',{answers});
                fields.forEach((field,i)=>{
                    for (const input of field.querySelectorAll('input,textarea')) input.disabled=true;
                    const row=data.results[i];
                    const feedback=element('div','','review-feedback');
                    feedback.append(element('strong',row.status),element('div','参考答案　'+row.answer,'exam-text'));
                    const analysis=element('p','','exam-text');
                    const ask=element('button','分析我的答案','review-analyze'); ask.type='button';
                    ask.onclick=async ()=>{
                        ask.disabled=true;analysis.textContent='AI 正在分析你的作答…';
                        try {
                            const result=await request('/'+deck.id+'/analysis/'+i,{},true);
                            analysis.textContent=result.analysis;typeset(analysis.parentElement);ask.remove();
                        } catch(e) {analysis.textContent=e.message;ask.disabled=false;}
                    };
                    const explanation=element('div'); explanation.append(analysis);
                    feedback.append(ask,explanation);field.append(feedback);typeset(feedback);
                });
                submit.remove();status.textContent='已核对，可以逐题查看参考答案与解析。';
            } catch(e) {status.textContent=e.message;submit.disabled=false;}
        });
    }
    start.onclick=async ()=>{
        start.disabled=true;select.disabled=true;status.textContent='AI 正在阅读这篇笔记并整理题目…';
        try {
            const deck=await request('/start/'+encodeURIComponent(select.value),{},true);
            render(deck);status.textContent='已生成 '+deck.questions.length+' 道题。';
            paper.scrollIntoView({block:'start'});
        } catch(e) {status.textContent=e.message;}
        finally {start.disabled=false;select.disabled=false;}
    };
})();
