import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const resources = new URL('../src/main/resources/', import.meta.url);
const read = file => fs.readFileSync(new URL(file, resources), 'utf8');
const root = '/app/img/assistant-looks/';

function image(src, broken = false) {
    return {
        current: src, complete: broken, naturalWidth: 0,
        get src() { return this.current; },
        set src(url) { this.current = url; this.complete = false; },
        getAttribute(name) { return this[name] ?? null; },
        removeAttribute(name) { this[name] = undefined; },
        fail() { this.complete = true; this.onerror?.(); },
    };
}

function load(staticImages = []) {
    const window = {};
    const document = {
        querySelector: () => null,
        querySelectorAll: selector => selector === 'img[data-assistant-image]' ? staticImages : [],
    };
    vm.runInNewContext(read('static/js/assistant-name.js'), {window, document, App: {root:'/app'}});
    return window.setAssistantImage;
}

test('a guest or drill portrait can fail before deferred scripts run', () => {
    const img = image(root + 'A-still.webp?v=2', true);
    load([img]);
    assert.match(img.src, /^\/app\/img\/assistant-looks\/whale-tab\.png\?/);
    for (const file of ['layout', 'drill']) {
        assert.match(read('templates/fragments/' + file + '.html'), /<img [^>]*data-assistant-image[^>]*A-still\.webp/);
    }
});

test('all looks keep their own still frame first, then PNG, without repeated requests', () => {
    const set = load();
    for (const id of 'ABCD') {
        const img = image();
        const url = root + id + '-idle.webp?v=2';
        set(img, url);
        assert.equal(img.src, url);
        img.fail();
        assert.equal(img.src, root + id + '-still.webp?v=2');
        set(img, url);
        assert.equal(img.src, root + id + '-still.webp?v=2');
        img.fail();
        assert.match(img.src, /whale-tab\.png\?/);
        img.fail();
        assert.match(img.src, /^data:image\//);
        assert.equal(img.onerror, null);
        set(img, root + 'B.webp?v=2');
        assert.equal(img.src, root + 'B.webp?v=2');
        img.fail();
        assert.match(img.src, /whale-tab\.png\?/);
    }
});

test('hiding cancels fallback and showing restores the selected image', () => {
    const set = load();
    const img = image();
    const url = root + 'D-idle.webp?v=2';
    set(img, url);
    set(img, null);
    img.fail();
    assert.equal(img.src, undefined);
    set(img, url);
    assert.equal(img.src, url);
});

// Load the unmodified launcher scripts with Android Edge signals and a minimal DOM.
// No remote calls, stored accounts or real chat sessions are used.
test('mobile launcher selects the saved look and responds to data saver and visibility', () => {
    const element = () => Object.assign(image(), {
        dataset:{}, children:[], classList:{toggle(){},remove(){}},
        querySelector:element, querySelectorAll:()=>[], cloneNode:element,
        before(){}, replaceWith(){}, setAttribute(){}, addEventListener(){},
        append(child){this.children.push(child);}, appendChild(child){this.append(child);},
    });
    const events = {};
    const document = {
        body:element(), createElement:element, getElementById:()=>null,
        querySelector:sel => sel === 'meta[name="user-name"]' ? {content:'test'} : null,
        querySelectorAll:()=>[], addEventListener:(name, fn) => events[name]=fn,
    };
    const connection = {saveData:false, addEventListener:(name, fn) => connection[name]=fn};
    const context = {
        URL, document, App:{root:'/app'}, location:{href:'https://example.invalid/app/notes'},
        navigator:{userAgent:'Android Mobile EdgA', userAgentData:{mobile:true}, connection},
        localStorage:{getItem:key => key==='agent-appearance:test' ? 'C' : null, setItem(){}},
        addEventListener(){}, matchMedia:q => ({matches:q.includes('max-width'), addEventListener(){}}),
    };
    context.window=context;
    vm.createContext(context);
    for (const file of ['assistant-name.js','assistant.js']) {
        vm.runInContext(read('static/js/' + file), context, {filename:file});
    }
    const fab = document.body.children.find(el => el.className === 'ai-fab');
    const img = fab.children[0];
    assert.equal(img.src, root+'C-idle.webp?v=2');
    img.fail();
    assert.equal(img.src, root+'C-still.webp?v=2');
    connection.saveData=true;
    connection.change();
    assert.equal(img.src, root+'C-still.webp?v=2');
    img.fail();
    assert.equal(img.src, root+'whale-tab.png?v=2');
    fab.hidden=true;
    events['float-change']({detail:{id:'assistant', hidden:true}});
    assert.equal(img.src, undefined);
    fab.hidden=false;
    events['float-change']({detail:{id:'assistant', hidden:false}});
    assert.equal(img.src, root+'C-still.webp?v=2');
});
