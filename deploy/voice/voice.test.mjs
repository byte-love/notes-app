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

function fixture({permission=true,configured=true,connection=true,local=true,saved=''}={}) {
    const widgets={}, calls=[],spoken=[],listeners={};
    const el=(name)=>widgets[name]??={
        value:'',parentElement:{},dataset:{},checked:true,disabled:false,readOnly:false,
        before(node){this.sibling=node;},setAttribute(){},toggleAttribute(){},
        querySelector:el,querySelectorAll:()=>[],addEventListener:(type,cb)=>listeners[type]=cb
    };
    const input=el('text'),sendBtn=el('send');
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
        localStorage:{getItem:()=>saved,setItem:(_,value)=>{saved=value;}},
        document:{currentScript:{dataset:{}},createElement:el,addEventListener:(name,cb)=>listeners[name]=cb},
        addEventListener(){},isSecureContext:true,AudioContext,AudioWorkletNode,
        AbortController,DOMException,setTimeout,clearTimeout,setInterval,clearInterval,performance,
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
    return Object.assign(t,{input,sendBtn,calls,spoken,voice,api,widgets,open:sendBtn.sibling.onclick,
        go:el('.voice-go'),exit:el('.voice-exit'),status:el('[role=status]'),read:el('.voice-read'),
        packet:()=>t.node.port.onmessage({data:new ArrayBuffer(12800)})});
}

test('partial is transient, final appended once, no auto send, local speech can stop',async()=>{
    const f=fixture();
    f.input.value='已有草稿';
    await f.open();
    await f.go.onclick();
    assert(f.voice.recording() && f.sendBtn.disabled);
    f.packet(); await tick();
    assert.match(f.status.textContent,/临时结果/);
    assert.equal(f.input.value,'已有草稿');
    await f.go.onclick();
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
    await f.open();await f.go.onclick();
    f.exit.onclick();f.packet();await tick();
    assert(f.released && !f.voice.recording());
    assert(f.calls.at(-1).endsWith('/cancel'));
    assert.equal(f.input.value,'原文');
    assert(!f.voice.consume());
});

test('missing credentials and denied permission do not open any paid stream',async()=>{
    for (const options of [{configured:false},{permission:false}]) {
        const f=fixture(options);
        await f.open();await f.go.onclick();await tick();
        assert(!f.calls.some(x=>x.endsWith('/start')));
        assert(!f.voice.recording() && !f.sendBtn.disabled);
        assert.match(f.status.textContent,/未配置|未获授权/);
    }
});

test('network timeout releases mic and does not send interim text',async()=>{
    const f=fixture({connection:false});
    await f.open();await f.go.onclick();f.packet();await tick();
    assert(f.released && !f.voice.recording() && !f.sendBtn.disabled);
    assert.equal(f.input.value,'');
    assert.match(f.status.textContent,/连接中断/);
});

test('no remote speech when local voice is unavailable',async()=>{
    const f=fixture({local:false});
    await f.open();f.read.onclick();
    assert.equal(f.spoken.length,0);
    assert.match(f.status.textContent,/本机中文语音/);
});

test('restore only available voices, default to local for removed voices',()=>{
    assert.equal(fixture({saved:'Chelsie'}).widgets.select.value,'');
    assert.equal(fixture({saved:'Maia'}).widgets.select.value,'Maia');
    assert.equal(fixture({saved:'Bunny'}).widgets.select.value,'Bunny');
});

test('every cloud voice previews a bundled clip without synthesizing the reply',async()=>{
    const f=fixture();
    await f.open();
    let url,stopped=false;
    f.api.Audio=class {
        constructor(path){url=path;}
        play(){return Promise.resolve();}
        pause(){stopped=true;}
    };
    const choices=Array.from(f.widgets.div.innerHTML.matchAll(/<option value="(\w+)">/g),m=>m[1]);
    assert.deepEqual(choices,['Bunny','Stella','Nini','Bella','Momo','Vivian','Maia','Ethan']);
    for(const id of choices){
        stopped=false;
        f.widgets.select.value=id;
        f.widgets.select.onchange();
        f.widgets['.voice-preview'].onclick();
        assert.equal(url,'/app/voice/'+id+'.mp3');
        assert(readFileSync(new URL('../../src/main/resources/static/voice/'+id+'.mp3',import.meta.url)).length>0);
        f.read.onclick();
        assert(stopped);
    }
    assert(!f.calls.some(url=>url.endsWith('/speech')));
});

test('opt-in speech posts only readable text and cancellation discards pending audio',async()=>{
    const f=fixture();
    await f.open();
    f.widgets.select.value='Maia';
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
