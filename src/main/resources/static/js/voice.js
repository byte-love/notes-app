(() => {
    const processor = document.currentScript.dataset.processor;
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

    window.NoteVoice = ({panel,input,sendBtn,autoGrow,busy,lastReply}) => {
        const mic = document.createElement('button');
        mic.type='button';
        mic.className='voice-mic';
        mic.title='语音问答';
        mic.setAttribute('aria-label',mic.title);
        mic.setAttribute('aria-expanded','false');
        mic.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6"/></svg>';
        sendBtn.before(mic);
        const strip = document.createElement('div');
        strip.className='voice-strip';
        strip.hidden=true;
        strip.innerHTML='<div role="status"></div><div class="voice-tools">'+
            '<button class="voice-go" type="button">开始录音</button>'+
            '<button class="voice-read" type="button">朗读回答</button>'+
            '<label><input type="checkbox" checked>自动朗读</label>'+
            '<button class="voice-exit" type="button">收起</button></div>';
        input.before(strip);
        const get = s => strip.querySelector(s);
        const status = get('[role=status]'), go=get('.voice-go'), read=get('.voice-read');
        const auto=get('input'), exit=get('.voice-exit');
        let session=null, epoch=0, quota=null, draft=false, waiting=false, speech=null;
        const show = text => {
            strip.hidden=false;
            mic.setAttribute('aria-expanded','true');
            status.textContent=text;
            status.scrollTop=status.scrollHeight;
        };
        const audioReady = () => window.isSecureContext && navigator.mediaDevices?.getUserMedia &&
            window.AudioContext && window.AudioWorkletNode;
        const clock = seconds => Math.floor(seconds/60)+'分'+seconds%60+'秒';
        function controls() {
            const recording = !!session;
            strip.toggleAttribute('data-recording',recording);
            go.hidden=!!speech || waiting;
            go.disabled=recording ? session.state!=='live' : !quota?.configured || !quota.max || !audioReady() || !!busy();
            go.textContent=recording ? '完成' : '开始录音';
            read.hidden=recording || waiting || !!busy() || (!speech && !lastReply());
            read.textContent=speech ? '停止朗读' : '朗读回答';
            exit.textContent=recording ? '取消' : '收起';
            auto.parentElement.hidden=!!speech || waiting;
            mic.disabled=!!busy() && strip.hidden;
        }

        async function prepare(message) {
            const token=++epoch;
            quota=null;
            show(message || '正在检查语音服务…');
            controls();
            try {
                const result=await request('');
                if (token!==epoch) return;
                quota=result;
                let tip='录音交给阿里云百炼转文字，本站不存录音。每次最多 '+quota.max+' 秒。';
                if (!audioReady()) tip='当前页面无法录音，请使用支持麦克风的安全浏览器。';
                if (!quota.configured) tip='尚未配置语音识别，可继续打字。';
                else if (!quota.max) tip='今天的录音额度已用完，可继续打字。';
                const used='今日 '+clock(quota.used)+' / '+clock(quota.limit);
                show((message || tip)+(quota.configured ? ' · '+used : ''));
                controls();
            } catch(e) { if (token===epoch) show(e.message); }
        }
        function stopSpeech() {
            if (!speech) return;
            speech=null;
            synthesis.cancel();
        }
        function speak(text) {
            const voice=localVoice();
            const plain=readable(text);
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
            ++epoch;
            if (session) endRecording(session,true);
            stopSpeech();
            waiting=false;
            draft=false;
            strip.hidden=true;
            mic.setAttribute('aria-expanded','false');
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
            prepare(message);
        }

        function enqueue(s,buffer) {
            if (session!==s || s.bytes>=s.limit) return;
            if (s.pending>=10) { fail(s,new Error('网络跟不上录音，已停止。请检查网络。')); return; }
            if (s.bytes+buffer.byteLength>s.limit) buffer=buffer.slice(0,s.limit-s.bytes);
            s.bytes+=buffer.byteLength;
            s.pending++;
            s.queue=s.queue.then(async()=>{
                if (session!==s) return;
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
            const seconds=Math.min(quota.max,Math.floor((performance.now()-s.start)/1000));
            show('正在聆听 '+seconds+' / '+quota.max+' 秒 · '+(s.text || '说完点「完成」'));
            if (seconds>=quota.max) finish(s);
        }
        async function finish(s) {
            if (session!==s || s.state!=='live') return;
            s.state='finishing';
            clearInterval(s.timer);
            controls();
            show('正在确认识别结果…');
            try {
                await new Promise((resolve,reject)=>{
                    s.flush=resolve;
                    s.flushTimer=setTimeout(()=>reject(new Error('录音中断，请重试。')),1500);
                    s.node.port.postMessage('flush');
                });
                if (session!==s) return;
                release(s);
                await s.queue;
                if (session!==s) return;
                const data=await request('/'+s.id+'/finish?count='+s.count,'');
                if (session!==s) return;
                endRecording(s,false);
                input.value += (input.value && !/\s$/.test(input.value) ? ' ' : '')+data.text;
                autoGrow();
                draft=true;
                prepare('已转成文字，核对后点「发送」。');
            } catch(e) { fail(s,e); }
        }

        async function start() {
            if (session || busy() || !quota?.max || !quota.configured) return;
            ++epoch;
            const s=session={state:'starting',pending:0,count:0,bytes:0,queue:Promise.resolve(),
                readOnly:input.readOnly,disabled:sendBtn.disabled,limit:quota.max*32000,
                pickers:[...panel.querySelectorAll('.ai-picker:not(:disabled)')]};
            show('正在连接麦克风，请稍候…');
            controls();
            input.readOnly=true;
            sendBtn.disabled=true;
            for (const el of s.pickers) el.disabled=true;
            try {
                s.ctx=new AudioContext();
                const resumed=s.ctx.resume();
                resumed.catch(()=>{});
                s.media=await navigator.mediaDevices.getUserMedia({audio:{
                    echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1
                }});
                if (session!==s) { release(s); return; }
                s.media.getAudioTracks()[0].onended=()=>fail(s,new Error('麦克风连接已断开。'));
                await Promise.all([resumed,s.ctx.audioWorklet.addModule(processor)]);
                if (session!==s) return;
                s.source=s.ctx.createMediaStreamSource(s.media);
                s.node=new AudioWorkletNode(s.ctx,'note-voice-pcm',{numberOfInputs:1,numberOfOutputs:1,channelCount:1});
                s.node.onprocessorerror=()=>fail(s,new Error('音频处理失败，请重试。'));
                s.node.port.onmessage=e=>{
                    if (e.data==='done') s.flush?.();
                    else enqueue(s,e.data);
                };
                const result=await request('/start','',18000);
                if (session!==s) { discard(result.id); return; }
                s.id=result.id;
                s.state='live';
                s.start=performance.now();
                s.source.connect(s.node);
                s.node.connect(s.ctx.destination);
                controls();
                showLive(s);
                s.timer=setInterval(()=>showLive(s),1000);
            } catch (e) { fail(s,e); }
        }

        go.onclick=()=>session ? finish(session) : start();
        read.onclick=()=>{
            if (speech) { stopSpeech(); prepare('已停止朗读。'); }
            else if (lastReply()) speak(lastReply());
        };
        mic.onclick=()=>strip.hidden ? prepare() : reset();
        exit.onclick=reset;
        input.addEventListener('input',()=>{ if (!input.value.trim()) draft=false; });
        window.addEventListener('pagehide',reset);
        document.addEventListener('visibilitychange',()=>{ if (document.hidden) reset(); });
        return {
            reset,
            recording:()=>!!session,
            consume:()=>{
                const spoken=draft && !!input.value.trim();
                draft=false;
                waiting=spoken && auto.checked;
                if (waiting) { ++epoch; show('回答完成后将自动朗读。'); controls(); }
                else reset();
                return spoken;
            },
            sending:active=>{
                if (active) {
                    if (session) endRecording(session,true);
                    stopSpeech();
                } else if (waiting) { waiting=false; prepare('本次没有可朗读的回答。'); }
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
