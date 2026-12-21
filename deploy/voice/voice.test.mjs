import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';

const read=name=>readFileSync(new URL('../../src/main/resources/static/js/'+name+'.js',import.meta.url),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

for (const sampleRate of [16000,44100,48000]) {
    test('AudioWorklet '+sampleRate+' Hz to 16kHz mono, signed PCM and flush',()=>{
        const buffers=[];
        let Pcm;
        class AudioWorkletProcessor {
            port={postMessage:v=>buffers.push(v)};
        }
        runInNewContext(read('voice-pcm'),{AudioWorkletProcessor,sampleRate,registerProcessor:(n,c)=>Pcm=c});
        const worklet=new Pcm();
        const wave=new Float32Array(sampleRate).fill(0.5);
        wave.fill(-1,sampleRate/2);
        for (let i=0;i<wave.length;i+=128) worklet.process([[wave.subarray(i,i+128)]]);
        worklet.port.onmessage({data:'flush'});
        assert.equal(buffers.pop(),'done');
        assert.deepEqual(buffers.map(x=>x.byteLength),[12800,12800,6400]);
        const samples=buffers.flatMap(x=>[...new Int16Array(x)]);
        assert(samples.slice(0,8000).every(x=>x===16384));
        assert(samples.slice(8000).every(x=>x===-32768));
        assert.equal(worklet.process([]),false);
    });
}

function fixture({permission=true,configured=true,connection=true,local=true,saved=null,originalVoices=""}={}) {
    const widgets={}, calls=[],spoken=[],listeners={};
    const el=(name)=>widgets[name]??={
        value:'',parentElement:{},dataset:{},checked:false,disabled:false,readOnly:false,
        after(node){this.next=node;},setPointerCapture(){},before(node){this.sibling=node;},setAttribute(key,val){this[key]=val;},toggleAttribute(){},
        focus(){widgets.focused=this;},style:{},offsetWidth:218,getBoundingClientRect:()=>({top:500,bottom:532,left:240}),
        querySelector:el,querySelectorAll:()=>[],addEventListener:(type,cb)=>listeners[type]=cb
    };
    let time=1, count=0;
    const input=el('text'),sendBtn=el('send');
    el('.voice-menu').hidden=true;
    el('.voice-menu').querySelectorAll=()=>widgets.items=Array.from(
        widgets['.ai-bar'].next.innerHTML.matchAll(/role="menuitemradio" tabindex="-1" value="(\w*)"/g),
        ([,value])=>Object.assign(el('option-'+value),{value}));
    const t={released:false};
    class AudioContext {
        resume(){return Promise.resolve();}
        close(){return Promise.resolve();}
        createMediaStreamSource(){return {connect(){},disconnect(){}};}
        audioWorklet={addModule:async()=>{}};
    }
    class AudioWorkletNode {
        constructor(){t.node=this;}
        connect(){} disconnect(){}
        port={postMessage:()=>this.port.onmessage({data:'done'})};
    }
    const api={
        App:{root:'/app',csrf:()=> 'test',post:async url=>calls.push(url)},
        innerWidth:360,innerHeight:720,localStorage:{getItem:()=>saved,setItem:(_,value)=>{saved=value;}},
        document:{currentScript:{dataset:{speechLimit:'10000',originalVoices}},createElement:tag=>el(tag+(++count)),addEventListener:(name,cb)=>listeners[name]=cb},
        addEventListener(){},isSecureContext:true,AudioContext,AudioWorkletNode,
        AbortController,DOMException,setTimeout,clearTimeout,setInterval,clearInterval,performance:{now:()=>time},
        SpeechSynthesisUtterance:class {constructor(text){this.text=text;}},
        speechSynthesis:{getVoices:()=>[{lang:'zh-CN',localService:local}],
            speak:u=>spoken.push(u),cancel:()=>spoken.push('stop')},
        navigator:{mediaDevices:{getUserMedia:async()=>{
            if (!permission) throw new DOMException('denied','NotAllowedError');
            return {getAudioTracks:()=>[{}],getTracks:()=>[{stop(){t.released=true;}}]};
        }}},
        fetch:async(url,options)=>{
            calls.push(url);
            if (url.includes('/audio/') && !connection) throw new DOMException('timeout','AbortError');
            if (options.method==='POST') assert.equal(options.headers['X-CSRF-TOKEN'],'test');
            return {ok:true,json:async()=>url.endsWith('/voice') ? {used:0,max:60,limit:300,configured} :
                url.endsWith('/start') ? {id:'fixture'} : {text:url.includes('/finish')?'最终结果':'临时结果'}};
        }
    };
    api.window=api;
    runInNewContext(read('voice'),api);
    const voice=api.NoteVoice({panel:el('panel'),input,sendBtn,autoGrow(){},busy:()=>false,lastReply:()=> '原回答'});
    const mic=sendBtn.sibling;
    const press=()=>mic.onpointerdown({button:0,isPrimary:true,pointerId:7,preventDefault(){}});
    const lift=()=>{time+=500;return mic.onpointerup({pointerId:7});};
    return Object.assign(t,{mic,press,lift,input,sendBtn,calls,spoken,voice,api,widgets,
        strip:el('.ai-bar').next,open:el('.ai-key').next.onclick,
        status:el('span'),read:el('.voice-read'),
        packet:()=>t.node.port.onmessage({data:new ArrayBuffer(12800)})});
}

test('partial is transient, final appended once, no auto send, local speech can stop',async()=>{
    const f=fixture({saved:''});
    f.input.value='已有草稿';
    f.widgets.input.checked=true;
    await f.press();
    assert(f.voice.recording() && f.sendBtn.disabled);
    f.packet(); await tick();
    assert.match(f.status.textContent,/临时结果/);
    assert.equal(f.input.value,'已有草稿');
    await f.lift();
    await tick();
    assert(f.released && !f.sendBtn.disabled);
    assert.equal(f.input.value,'已有草稿 最终结果');
    assert(f.calls.some(x=>x.endsWith('/finish?count=1')));
    assert(!f.calls.some(x=>x.includes('/chat')));
    assert(f.voice.consume());
    f.voice.answer('**可以**[1]。https://example.org');
    assert.equal(f.spoken[0].text,'可以。');
    f.read.onclick();
    assert.equal(f.spoken.at(-1),'stop');
    assert(!f.voice.consume());
});

test('cancel and late packet do not affect existing text',async()=>{
    const f=fixture();
    f.input.value='原文';
    await f.press();
    f.packet();await tick();f.mic.onpointercancel({pointerId:7});f.packet();await tick();
    assert(f.released && !f.voice.recording());
    assert(f.calls.at(-1).endsWith('/cancel'));
    assert.equal(f.input.value,'原文');
    assert(!f.voice.consume());
});

test('missing credentials and denied permission do not open any paid stream',async()=>{
    for (const options of [{configured:false},{permission:false}]) {
        const f=fixture(options);
        await f.press();await tick();
        assert(!f.calls.some(x=>x.endsWith('/start')));
        assert(!f.voice.recording() && !f.sendBtn.disabled);
        assert.match(f.status.textContent,/未配置|未获授权/);
    }
});

test('network timeout releases mic and does not send interim text',async()=>{
    const f=fixture({connection:false});
    await f.press();f.packet();await tick();
    assert(f.released && !f.voice.recording() && !f.sendBtn.disabled);
    assert.equal(f.input.value,'');
    assert.match(f.status.textContent,/连接中断/);
});

test('no remote speech when local voice is unavailable',async()=>{
    const f=fixture({local:false,saved:''});
    await f.open();f.read.onclick();
    assert.equal(f.spoken.length,0);
    assert.match(f.widgets['[role=status]'].textContent,/本机中文语音/);
});

test('new and retired preferences default to Maia, explicit choices persist',()=>{
    for (const saved of [null,'Chelsie','Bunny','Bella','Vivian']) {
        assert.equal(fixture({saved}).widgets['.voice-trigger'].value,'Maia');
    }
    for (const saved of ['','Maia','Nini','Momo','Stella','Ethan']) {
        assert.equal(fixture({saved}).widgets['.voice-trigger'].value,saved);
    }
});

test('default cloud voice displays daily allowance without initiating speech',async()=>{
    const f=fixture();
    await f.open();
    assert.equal(f.widgets['.voice-label'].textContent,'四月 · 温柔');
    assert.equal(f.widgets['.voice-notice'].hidden,false);
    assert.match(f.strip.innerHTML,/每天最多 10000 字/);
    assert(!f.calls.some(url=>url.endsWith('/speech')));
});

test('menu fits narrow width, arrows and Escape preserve the choice, click saves it',async()=>{
    const f=fixture({saved:'Nini'});
    await f.open();
    const w=f.widgets, menu=w['.voice-menu'],trigger=w['.voice-trigger'];
    trigger.onclick();
    assert.equal(menu.style.left,'134px');
    assert.equal(w.focused.value,'Nini');
    const key=key=>menu.onkeydown({key,target:w.focused,preventDefault(){},stopPropagation(){}});
    key('ArrowDown');
    assert.equal(w.focused.value,'Momo');
    key('Escape');
    assert(menu.hidden && w.focused===trigger);
    assert.equal(trigger.value,'Nini');
    trigger.onclick();
    w['option-Maia'].onclick();
    assert.equal(f.api.localStorage.getItem(),'Maia');
    assert.deepEqual(w.items.filter(i=>i['aria-checked']==='true').map(i=>i.value),['Maia']);
    trigger.onclick();
    f.voice.reset();
    assert(menu.hidden);
});

test('every cloud voice previews a bundled clip without synthesizing the reply',async()=>{
    const names=['Paopao','Xiaoman','Nuomi','Boji','Haiyan','Xiaoju'];
    const originalVoices=names.join(',');
    for (const saved of names) {
        assert.equal(fixture({saved,originalVoices}).widgets['.voice-trigger'].value,saved);
        assert.equal(fixture({saved}).widgets['.voice-trigger'].value,'Maia');
    }
    const f=fixture({originalVoices:originalVoices+',Unlisted'});
    await f.open();
    let url,stopped=false;
    f.api.Audio=class {
        constructor(path){url=path;}
        play(){return Promise.resolve();}
        pause(){stopped=true;}
    };
    const choices=f.widgets.items.map(item=>item.value).filter(Boolean);
    assert.deepEqual(choices,['Stella','Nini','Momo','Maia','Ethan',...names]);
    for(const id of choices){
        stopped=false;
        f.widgets['option-'+id].onclick();
        f.widgets['.voice-preview'].onclick();
        assert.equal(url,'/app/voice/'+id+'.mp3');
        assert(readFileSync(new URL('../../src/main/resources/static/voice/'+id+'.mp3',import.meta.url)).length>0);
        f.read.onclick();
        assert(stopped);
    }
    assert(!f.calls.some(url=>url.endsWith('/speech')));
});

test('default speech uses Maia, posts only readable text and discards cancelled audio',async()=>{
    const f=fixture();
    await f.open();
    let sent;
    const original=f.api.fetch;
    f.api.fetch=(url,opts)=>{
        if (!url.endsWith('/speech')) return original(url,opts);
        sent=opts;
        return new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new Error())));
    };
    f.read.onclick();
    assert.deepEqual(JSON.parse(sent.body),{voice:'Maia',text:'原回答'});
    assert.equal(sent.headers['X-CSRF-TOKEN'],'test');
    f.voice.reset();
    await tick();
    assert(sent.signal.aborted);
    assert.equal(f.spoken.length,0);
});

test('hold and release leaves an editable draft, settings closed and speech off',async()=>{
    const f=fixture();
    assert(!f.strip.innerHTML.includes('checked>'));
    await f.press();
    assert(f.strip.hidden && f.voice.recording());
    f.packet();
    f.mic.onpointerup({pointerId:8});
    assert(f.voice.recording());
    await f.lift();
    assert(!f.input.readOnly && !f.sendBtn.disabled && f.strip.hidden);
    assert.equal(f.input.value,'最终结果');
    assert(f.voice.consume());
    f.voice.answer('安静');
    assert(!f.spoken.length && !f.calls.some(c=>/speech|chat/.test(c)));
});

test('release before permission returns immediately discards late microphone',async()=>{
    const f=fixture();
    const original=f.api.navigator.mediaDevices.getUserMedia;
    let permit;
    f.api.navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{permit=resolve;});
    const starting=f.press();
    await f.lift();
    permit(await original());
    await starting;
    assert(f.released && !f.voice.recording() && !f.sendBtn.disabled);
    assert(!f.calls.some(c=>c.endsWith('/start')));
});

test('slow recognizer preserves early audio and releases microphone before uploading',async()=>{
    const f=fixture();
    const fetch=f.api.fetch;
    let ready;
    f.api.fetch=(url,opts)=>url.endsWith('/start') ?
        new Promise(resolve=>{ready=()=>resolve(fetch(url,opts));}) : fetch(url,opts);
    await f.press();
    f.packet();
    await tick();
    const done=f.lift();
    f.mic.onlostpointercapture({pointerId:7});
    await tick();
    assert(f.released && f.input.readOnly);
    ready();
    await done;
    assert.equal(f.input.value,'最终结果');
    assert.equal(f.calls.filter(c=>c.endsWith('/audio/0')).length,1);
});

test('settings do not activate the mic, closing them preserves recorded draft',async()=>{
    const f=fixture();
    await f.press();f.packet();await f.lift();
    await f.open();
    f.widgets['.voice-exit'].onclick();
    assert.equal(f.input.value,'最终结果');
    assert(f.voice.consume());
    assert(f.calls.filter(c=>c.endsWith('/start')).length===1);
});
