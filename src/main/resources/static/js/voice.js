(() => {
    const processor = document.currentScript.dataset.processor;
    const speechLimit = Number(document.currentScript.dataset.speechLimit);
    const path = App.root + '/api/agent/voice';
    const synthesis = window.speechSynthesis;
    const localVoice = () => synthesis?.getVoices().find(v => v.localService &&
        /^(zh([-_](CN|Hans|SG))?|cmn)([-_]|$)/i.test(v.lang) && !/HK|TW|Hant/i.test(v.lang));
    function readable(text) {
        return text.replace(/```[\s\S]*?```/g,' 代码请看文字。')
            .replace(/\$\$[\s\S]*?\$\$/g,' 公式请看文字。')
            .replace(/!?\[([^\]]*)\]\([^)]+\)/g,'$1').replace(/https?:\/\/\S+/g,'')
            .replace(/\[(?:来源\s*)?\d+(?:[,，、\s]+\d+)*\]/g,'')
            .replace(/^[\s>#*-]+/gm,'').replace(/[`*_~|]/g,'').trim();
    }

    async function request(route, body, timeout = 15000) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(),timeout);
        try {
            const options = {cache:'no-store', signal:controller.signal};
            if (body !== undefined) {
                options.method = 'POST';
                options.headers = {'X-CSRF-TOKEN':App.csrf(), 'Content-Type':'application/octet-stream'};
                options.body = body;
            }
            const res = await fetch(path+route,options);
            const data = await res.json().catch(() => null);
            if (!res.ok || !data) throw new Error(data?.message || '登录已过期，请刷新后再试。');
            return data;
        } catch (e) {
            if (e.name === 'AbortError' || e instanceof TypeError) throw new Error('语音连接中断，请重试。');
            throw e;
        } finally { clearTimeout(timer); }
    }
    function discard(id) {
        if (id) App.post(path+'/'+id+'/cancel',{}, {keepalive:true}).catch(()=>{});
    }

    const enabled = new Set((document.currentScript.dataset.originalVoices || '').split(','));
    const originals = [
        ['Paopao','泡泡 · 甜萌'],
        ['Xiaoman','小满 · 元气'],
        ['Nuomi','糯米 · 软糯'],
        ['Boji','啵叽 · 俏皮'],
        ['Haiyan','海盐 · 清爽'],
        ['Xiaoju','小橘 · 灵动']
    ].filter(([id])=>enabled.has(id));
    const classic = [
        ['Stella','少女阿月 · 元气'],
        ['Nini','邻家妹妹 · 软糯'],
        ['Momo','茉兔 · 轻甜'],
        ['Maia','四月 · 温柔'],
        ['Ethan','晨煦 · 清朗男声']
    ];
    const voices = new Map([...classic,...originals]);
    function voiceOption(id,label) {
        const [name,style]=label.split(' · ');
        return `<button type="button" role="menuitemradio" tabindex="-1" value="${id}" aria-checked="false">
            <span>${name}</span><small>${style || ''}</small>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 8 3 3 7-7"/></svg>
        </button>`;
    }

    function setupVoiceMenu(get,key,changed) {
        const tone=get('.voice-trigger'), menu=get('.voice-menu');
        const items=Array.from(menu.querySelectorAll('[role=menuitemradio]'));
        function select(id) {
            tone.value=voices.has(id) ? id : '';
            const label=voices.get(tone.value) || '本机语音';
            get('.voice-label').textContent=label;
            tone.setAttribute('aria-label','朗读音色，'+label);
            for (const item of items) item.setAttribute('aria-checked',String(item.value===tone.value));
        }
        let saved;
        try { saved=localStorage.getItem(key); } catch {}
        // An empty string is an explicit choice of device speech.
        select(saved==='' || voices.has(saved) ? saved : 'Maia');
        function close(focus=false) {
            menu.hidden=true;
            tone.setAttribute('aria-expanded','false');
            if (focus) tone.focus({preventScroll:true});
        }
        function open() {
            const box=tone.getBoundingClientRect();
            menu.hidden=false;
            const above=box.top > innerHeight-box.bottom;
            menu.style.maxHeight=Math.max(0,(above ? box.top : innerHeight-box.bottom)-16)+'px';
            menu.style.left=Math.max(8,Math.min(box.left,innerWidth-menu.offsetWidth-8))+'px';
            menu.style.top=above ? 'auto' : box.bottom+6+'px';
            menu.style.bottom=above ? innerHeight-box.top+6+'px' : 'auto';
            tone.setAttribute('aria-expanded','true');
            items.find(item=>item.value===tone.value).focus();
        }
        tone.onclick=()=>menu.hidden ? open() : close();
        tone.onkeydown=e=>{
            if (e.key==='ArrowUp' || e.key==='ArrowDown') {e.preventDefault();open();}
        };
        for (const item of items) item.onclick=()=>{
            select(item.value);
            try { localStorage.setItem(key,tone.value); } catch {}
            close(true);
            changed();
        };
        menu.onkeydown=e=>{
            if (e.key==='Tab') {close(true);return;}
            const index=items.indexOf(e.target);
            const next={ArrowDown:(index+1)%items.length,ArrowUp:(index+items.length-1)%items.length,
                Home:0,End:items.length-1}[e.key];
            if (e.key!=='Escape' && next===undefined) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key==='Escape') close(true);
            else items[next].focus();
        };
        function outside(e) {
            if (!menu.hidden && !menu.contains(e.target) && !tone.contains(e.target)) close();
        }
        document.addEventListener('pointerdown',outside,true);
        document.addEventListener('focusin',outside);
        window.addEventListener('resize',()=>close());
        return {tone,close};
    }

    function passages(text) {
        const list=[];
        let current='';
        for (const piece of text.match(/[^。！？；\n]{1,179}[。！？；\n]?|[。！？；\n]/gu) || []) {
            if (current && [...(current+piece)].length>180) {
                list.push(current);
                current='';
            }
            current+=piece;
        }
        return [...list,current].filter(p=>p.trim());
    }

    window.NoteVoice = ({panel,input,sendBtn,autoGrow,busy,lastReply,user}) => {
        const mic = document.createElement('button');
        mic.type='button';
        mic.className='voice-mic';
        mic.title='按住说话，松开转文字';
        mic.setAttribute('aria-label',mic.title);
        mic.setAttribute('aria-pressed','false');
        mic.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6"/></svg>';
        sendBtn.before(mic);
        const settings=document.createElement('button');
        settings.type='button';
        settings.className='ai-icon voice-settings';
        settings.title='语音设置';
        settings.setAttribute('aria-label',settings.title);
        settings.setAttribute('aria-expanded','false');
        settings.setAttribute('aria-controls','voice-settings');
        settings.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/></svg>';
        panel.querySelector('.ai-key').after(settings);
        const strip = document.createElement('div');
        strip.className='voice-strip';
        strip.id='voice-settings';
        strip.hidden=true;
        strip.innerHTML='<div class="voice-heading"><strong>语音设置</strong>'+
            '<button class="ai-icon voice-exit" type="button" aria-label="关闭语音设置">×</button></div>'+
            '<div class="voice-tools">'+
            '<div class="voice-tone"><button class="voice-trigger" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="voice-menu">'+
            '<span class="voice-label"></span><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m4 6 4 4 4-4"/></svg></button>'+
            '<div class="voice-menu" id="voice-menu" role="menu" aria-label="朗读音色" hidden>'+
            voiceOption('','本机语音')+
            '<div class="voice-group" role="group" aria-label="云端音色，朗读文字发送至阿里云百炼">'+
            '<div class="voice-caption">朗读文字将发送至阿里云百炼</div>'+
            classic.map(([id,label])=>voiceOption(id,label)).join('')+'</div>'+
            (originals.length ? '<div class="voice-group" role="group" aria-label="大肥鱼专属音色，朗读文字发送至阿里云百炼">'+
                '<div class="voice-caption">大肥鱼专属音色 · 云端</div>'+
                originals.map(([id,label])=>voiceOption(id,label)).join('')+'</div>' : '')+'</div>'+
            '<button class="voice-preview" type="button">试听</button></div>'+
            '<label><input type="checkbox">自动朗读语音提问的回答</label>'+
            '<button class="voice-read" type="button">朗读回答</button></div>'+
            '<div role="status"></div>'+
            `<small class="voice-notice" hidden>云端朗读会将朗读文字发给阿里云百炼，每天最多 ${speechLimit} 字。</small>`;
        panel.querySelector('.ai-bar').after(strip);
        const feedback=document.createElement('div');
        feedback.className='voice-feedback';
        feedback.hidden=true;
        feedback.innerHTML='<span role="status"></span><button type="button"></button>';
        input.before(feedback);
        const hint=feedback.querySelector('span'), stop=feedback.querySelector('button');
        const get = s => strip.querySelector(s);
        const status = get('[role=status]'), read=get('.voice-read');
        const auto=get('input'), exit=get('.voice-exit');
        const preview=get('.voice-preview');
        const {tone,close:closeMenu}=setupVoiceMenu(get,'agent-voice:'+user,controls);
        let playback=null, hintTimer;
        let session=null, epoch=0, draft=false, waiting=false, speech=null;
        function notice(text='',action='') {
            clearTimeout(hintTimer);
            feedback.hidden=!text;
            hint.textContent=text;
            stop.hidden=!action;
            stop.textContent=action;
            if (text && !action) hintTimer=setTimeout(()=>notice(),4500);
        }
        function show(text) {
            if (!strip.hidden) {notice();status.textContent=text;}
            else notice(text, speech ? '停止朗读' : waiting ? '取消朗读' : '');
        }
        function hideSettings() {
            strip.hidden=true;
            settings.setAttribute('aria-expanded','false');
            closeMenu();
            ++epoch;
        }
        const audioReady = () => window.isSecureContext && navigator.mediaDevices?.getUserMedia &&
            window.AudioContext && window.AudioWorkletNode;
        const clock = seconds => Math.floor(seconds/60)+'分'+seconds%60+'秒';
        function controls() {
            const recording=!!session;
            mic.setAttribute('aria-pressed',String(recording && session.state!=='finishing'));
            mic.disabled=!!busy() && !recording;
            settings.disabled=recording;
            read.hidden=recording || waiting || !!busy() || (!speech && !lastReply());
            read.textContent=speech ? '停止朗读' : '朗读回答';
            auto.parentElement.hidden=!!speech || waiting;
            get('.voice-tone').hidden=recording || !!speech || waiting;
            if (strip.hidden || get('.voice-tone').hidden) closeMenu();
            get('.voice-notice').hidden=!tone.value || recording || !!speech || waiting;
            preview.disabled=!!busy();
        }

        async function prepare(message) {
            const token=++epoch;
            show(message || '正在检查语音服务…');
            controls();
            if (strip.hidden || message) return;
            try {
                const quota=await request('');
                if (token!==epoch || speech) return;
                let tip='录音交给阿里云百炼转文字，本站不存录音。每次最多 '+quota.max+' 秒。';
                if (!audioReady()) tip='当前页面无法录音，请使用支持麦克风的安全浏览器。';
                if (!quota.configured) tip='尚未配置语音识别，可继续打字。';
                else if (!quota.max) tip='今天的录音额度已用完，可继续打字。';
                const used='今日 '+clock(quota.used)+' / '+clock(quota.limit);
                show((message || tip)+(quota.configured ? ' · '+used : ''));
                controls();
            } catch(e) { if (token===epoch && !speech) show(e.message); }
        }
        function closePlayback() {
            playback?.close().catch(()=>{});
            playback=null;
        }
        function unlockPlayback() {
            playback??=new AudioContext();
            playback.resume().catch(()=>{});
        }
        function stopSpeech() {
            if (!speech) return;
            const old=speech;
            speech=null;
            if (old.controller) { old.controller.abort(); closePlayback(); }
            else if (old.sample) old.sample.pause();
            else synthesis?.cancel();
        }
        async function playCloud(plain) {
            const token=speech={controller:new AbortController()};
            const voice=tone.value;
            show('正在合成语音…');
            controls();
            try {
                unlockPlayback();
                const ctx=playback;
                let ended=Promise.resolve();
                for (const text of passages(plain)) {
                    if (speech!==token) return;
                    const timer=setTimeout(()=>token.controller.abort(),35000);
                    let bytes;
                    try {
                        const response=await fetch(path+'/speech',{
                            method:'POST',cache:'no-store',signal:token.controller.signal,
                            headers:{'Content-Type':'application/json','X-CSRF-TOKEN':App.csrf()},
                            body:JSON.stringify({voice,text})
                        });
                        if (!response.ok) {
                            const data=await response.json().catch(()=>null);
                            throw new Error(data?.message || '云端朗读暂不可用，可切换到本机。');
                        }
                        if (!response.headers.get('content-type')?.includes('application/octet-stream'))
                            throw new Error('请刷新页面后重试。');
                        bytes=await response.arrayBuffer();
                    } finally { clearTimeout(timer); }
                    if (speech!==token) return;
                    const pcm=new Int16Array(bytes);
                    const clip=ctx.createBuffer(1,pcm.length,24000);
                    clip.copyToChannel(Float32Array.from(pcm,n=>n/32768),0);
                    // Fetch at most one segment ahead, and never overlap playback.
                    await ended;
                    if (speech!==token) return;
                    if (ctx.state!=='running') throw new Error('浏览器暂停了声音，请点「朗读回答」重试。');
                    const node=ctx.createBufferSource();
                    node.buffer=clip;
                    node.connect(ctx.destination);
                    ended=new Promise(resolve=>{node.onended=resolve;});
                    show('正在朗读回答…');
                    node.start();
                }
                await ended;
                if (speech!==token) return;
                stopSpeech();
                prepare('朗读结束。');
            } catch(e) {
                if (speech!==token) return;
                stopSpeech();
                prepare(e.name==='Error' ? e.message : '云端朗读中断，请重试或切换到本机。');
            }
        }
        function speak(text, sample=false) {
            const plain=readable(text);
            if (tone.value && plain) {
                if (!sample) return playCloud(plain);
                const audio=new Audio(App.root+'/voice/'+tone.value+'.mp3');
                const token=speech={sample:audio};
                const finish=msg=>{ if (speech===token) {stopSpeech();prepare(msg);} };
                show('正在试听…');
                controls();
                audio.onended=()=>finish('试听结束。');
                audio.play().catch(()=>finish('试听失败，请重试。'));
                return;
            }
            closePlayback();
            const voice=localVoice();
            if (!voice || !plain) {
                show(voice ? '没有可朗读的文字。' : '没有可用的本机中文语音，请查看文字回答。');
                controls();
                return;
            }
            const parts=plain.match(/[^。！？；\n]{1,120}[。！？；\n]?/gu) || [];
            const token=speech={};
            show('正在朗读回答…');
            controls();
            const failed=()=>{
                if (speech!==token) return;
                stopSpeech();
                prepare('浏览器未能播放，请点「朗读回答」重试。');
            };
            const next=()=>{
                if (speech!==token) return;
                if (!parts.length) { speech=null; prepare('朗读结束。'); return; }
                const u=new SpeechSynthesisUtterance(parts.shift());
                u.voice=voice;
                u.lang=voice.lang;
                u.onend=next;
                u.onerror=failed;
                token.current=u;
                try { synthesis.speak(u); } catch { failed(); }
            };
            next();
        }
        function release(s) {
            clearInterval(s.timer);
            clearTimeout(s.flushTimer);
            s.node?.disconnect();
            s.source?.disconnect();
            s.media?.getTracks().forEach(t=>t.stop());
            if (s.ctx?.state !== 'closed') s.ctx?.close().catch(()=>{});
        }
        function endRecording(s, cancel) {
            if (s!==session) return;
            session=null;
            release(s);
            if (cancel) discard(s.id);
            input.readOnly=s.readOnly;
            sendBtn.disabled=s.disabled;
            for (const el of s.pickers) el.disabled=false;
            controls();
        }
        function reset() {
            if (session) endRecording(session,true);
            stopSpeech();
            closePlayback();
            waiting=false;
            draft=false;
            hideSettings();
            notice();
            controls();
        }
        function fail(s,e) {
            if (session!==s) return;
            endRecording(s,true);
            const message = ({
                NotAllowedError:'麦克风未获授权，请在浏览器中允许后重试。',
                NotFoundError:'未找到麦克风，请检查设备。',
                NotReadableError:'麦克风不可用，请检查是否被占用。'
            })[e.name] || (e instanceof DOMException ? '录音设备不可用，请重试。' : e.message);
            notice(message);
        }

        function enqueue(s,buffer) {
            if (session!==s || s.bytes>=s.limit) return;
            if (s.pending>=10) { fail(s,new Error('网络跟不上录音，已停止。请检查网络。')); return; }
            if (s.bytes+buffer.byteLength>s.limit) buffer=buffer.slice(0,s.limit-s.bytes);
            s.bytes+=buffer.byteLength;
            s.pending++;
            s.queue=s.queue.then(async()=>{
                if (session!==s) return;
                // Capture locally while the quota check and recognizer connect.
                // Opening only on the first packet also avoids charging for taps.
                if (!s.id) {
                    await s.quota;
                    if (session!==s) return;
                    const result=await request('/start','',18000);
                    if (session!==s) { discard(result.id); return; }
                    s.id=result.id;
                }
                if (s.sent>=s.limit) return;
                if (s.sent+buffer.byteLength>s.limit) buffer=buffer.slice(0,s.limit-s.sent);
                s.sent+=buffer.byteLength;
                const data=await request('/'+s.id+'/audio/'+s.count++,buffer,7000);
                s.pending--;
                if (session===s && s.state==='live' && data.text) {
                    s.text=data.text;
                    showLive(s);
                }
            }).catch(e=>fail(s,e));
            if (s.bytes>=s.limit && s.state==='live') finish(s);
        }
        function showLive(s) {
            const seconds=Math.min(s.max,Math.floor((performance.now()-s.start)/1000));
            notice('录音中 '+seconds+' 秒 · 松开转文字'+(s.text ? '　'+s.text : ''),'取消');
            if (seconds>=s.max) finish(s);
        }
        async function finish(s) {
            if (session!==s || s.state!=='live') return;
            s.state='finishing';
            clearInterval(s.timer);
            controls();
            notice('正在转文字…','取消');
            try {
                await new Promise((resolve,reject)=>{
                    s.flush=resolve;
                    s.flushTimer=setTimeout(()=>reject(new Error('录音中断，请重试。')),1500);
                    s.node.port.postMessage('flush');
                });
                if (session!==s) return;
                release(s);
                if (!s.bytes) throw new Error('按住麦克风说话，松开转文字。');
                await s.queue;
                if (session!==s) return;
                const data=await request('/'+s.id+'/finish?count='+s.count,'');
                if (session!==s) return;
                endRecording(s,false);
                input.value += (input.value && !/\s$/.test(input.value) ? ' ' : '')+data.text;
                autoGrow();
                draft=true;
                notice();
                input.scrollTop=input.scrollHeight;
            } catch(e) { fail(s,e); }
        }

        async function start(hold) {
            if (session || busy()) return;
            hideSettings();
            stopSpeech();
            if (!audioReady()) {notice('当前页面无法录音，请使用支持麦克风的安全浏览器。');return;}
            const s=session={hold,state:'starting',pending:0,count:0,bytes:0,sent:0,queue:Promise.resolve(),
                readOnly:input.readOnly,disabled:sendBtn.disabled,max:60,limit:60*32000,
                pickers:[...panel.querySelectorAll('.ai-picker:not(:disabled)')]};
            notice('正在打开麦克风…','取消');
            controls();
            input.readOnly=true;
            sendBtn.disabled=true;
            for (const el of s.pickers) el.disabled=true;
            try {
                s.quota=request('').then(q=>{
                    if (!q.configured) throw new Error('尚未配置语音识别，可继续打字。');
                    if (!q.max) throw new Error('今天的录音额度已用完，可继续打字。');
                    s.max=q.max;
                    s.limit=s.max*32000;
                    return q;
                });
                s.quota.catch(e=>fail(s,e));
                s.ctx=new AudioContext();
                const ready=Promise.all([s.ctx.resume(),s.ctx.audioWorklet.addModule(processor)]);
                ready.catch(e=>fail(s,e));
                s.media=await navigator.mediaDevices.getUserMedia({audio:{
                    echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1
                }});
                if (session!==s) { release(s); return; }
                s.media.getAudioTracks()[0].onended=()=>fail(s,new Error('麦克风连接已断开。'));
                await ready;
                if (session!==s) return;
                s.source=s.ctx.createMediaStreamSource(s.media);
                s.node=new AudioWorkletNode(s.ctx,'note-voice-pcm',{numberOfInputs:1,numberOfOutputs:1,channelCount:1});
                s.node.onprocessorerror=()=>fail(s,new Error('音频处理失败，请重试。'));
                s.node.port.onmessage=e=>{
                    if (e.data==='done') s.flush?.();
                    else enqueue(s,e.data);
                };
                s.state='live';
                s.start=performance.now();
                s.source.connect(s.node);
                s.node.connect(s.ctx.destination);
                controls();
                showLive(s);
                s.timer=setInterval(()=>showLive(s),1000);
            } catch (e) { fail(s,e); }
        }

        function cancel() {
            if (!session) return;
            endRecording(session,true);
            notice();
        }
        function lift(hold,aborted=false) {
            const s=session;
            if (!s || s.hold!==hold || s.state==='finishing') return;
            if (aborted) return cancel();
            if (s.state==='starting' || performance.now()-s.start<180) {
                cancel();
                notice('按住麦克风说话，松开转文字。');
                return;
            }
            return finish(s);
        }
        mic.onpointerdown=e=>{
            if (!e.isPrimary || e.button!==0 || session || busy()) return;
            e.preventDefault();
            mic.setPointerCapture(e.pointerId);
            return start(e.pointerId);
        };
        mic.onpointerup=e=>lift(e.pointerId);
        mic.onpointercancel=mic.onlostpointercapture=e=>lift(e.pointerId,true);
        mic.oncontextmenu=e=>e.preventDefault();
        mic.onkeydown=e=>{
            if (e.key!==' ' && e.key!=='Enter') return;
            e.preventDefault();
            if (!e.repeat) return start(e.key);
        };
        mic.onkeyup=e=>lift(e.key);
        mic.onblur=()=>{if (typeof session?.hold==='string') cancel();};
        window.addEventListener('blur',()=>{if (session && session.state!=='finishing') cancel();});
        function dismiss() {
            if (strip.hidden) return;
            hideSettings();
            if (speech) {stopSpeech();notice();}
            controls();
        }
        settings.onclick=()=>{
            if (!strip.hidden) return dismiss();
            if (session) return;
            strip.hidden=false;
            settings.setAttribute('aria-expanded','true');
            if (speech || waiting) {status.textContent=hint.textContent;controls();return;}
            notice();
            return prepare();
        };
        exit.onclick=()=>{dismiss();settings.focus();};
        document.addEventListener('pointerdown',e=>{
            if (!strip.hidden && !strip.contains(e.target) && !settings.contains(e.target)) dismiss();
        },true);
        panel.addEventListener('keydown',e=>{
            if (e.key!=='Escape') return;
            if (session) cancel();
            else if (!strip.hidden) exit.onclick();
            else return;
            e.preventDefault();
            e.stopPropagation();
        });
        stop.onclick=()=>{
            if (session) return cancel();
            stopSpeech();
            waiting=false;
            closePlayback();
            notice();
            controls();
        };
        preview.onclick=()=>speak('嗨，我是你的笔记助手。今天想复习点什么？上次聊到的缓存穿透，要不要接着讲？',true);
        read.onclick=()=>{
            if (speech) { stopSpeech(); prepare('已停止朗读。'); }
            else if (lastReply()) speak(lastReply());
        };
        input.addEventListener('input',()=>{ if (!input.value.trim()) draft=false; });
        window.addEventListener('pagehide',reset);
        document.addEventListener('visibilitychange',()=>{ if (document.hidden) reset(); });
        return {
            reset,
            recording:()=>!!session,
            consume:()=>{
                const spoken=draft && !!input.value.trim();
                draft=false;
                hideSettings();
                waiting=spoken && auto.checked;
                if (waiting && tone.value) {
                    try { unlockPlayback(); } catch {}
                }
                if (waiting) { show('回答完成后将自动朗读。'); controls(); }
                else reset();
                return spoken;
            },
            sending:active=>{
                if (active) {
                    if (session) endRecording(session,true);
                    stopSpeech();
                } else if (waiting) { waiting=false; closePlayback(); prepare('本次没有可朗读的回答。'); }
                controls();
            },
            answer:text=>{
                if (!waiting || panel.hidden || document.hidden) return;
                waiting=false;
                speak(text);
            }
        };
    };
})();
