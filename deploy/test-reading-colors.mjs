// Run with node deploy/test-reading-colors.mjs. Covers direct colors and theme tokens.
// Dynamic selectors and hover/focus states still need a browser pass.
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFile, readdir} from 'node:fs/promises';

const dir = new URL('../src/main/resources/static/css/', import.meta.url);
const read = file => readFile(new URL(file, dir), 'utf8');
const expand = hex => hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
const blue = hex => {
    const [r, g, b] = expand(hex).match(/../g).map(part => Number.parseInt(part, 16));
    return b - r >= 38 && b - g >= 24 && r < 150;
};
assert(blue('00f'));
assert(blue('2156ec'));
assert(blue('244dc7'));
assert(!blue('525b57'));
assert(!blue('326652'));

const checks = [];
const textTokens = new Set(['--accent','--fg','--fg-2','--fg-3','--sheet-accent','--control-ink']);
const rootTokens = new Set(['--ink','--body','--muted']); // Local illustration palettes use --ink too.
for (const file of await readdir(dir)) {
    if (!file.endsWith('.css')) continue;
    const css = (await read(file)).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [,selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const interactive = /(?:^|[\s,:>])(a|summary)\b|#drill|\.project-|\.note-btn/.test(selector);
        for (const [,name,value] of body.matchAll(/(?:^|;)\s*(--[\w-]+|color)\s*:\s*([^;]+)/g)) {
            if (!textTokens.has(name) && !(selector.includes(':root') && rootTokens.has(name))
                    && !(interactive && name === 'color')) continue;
            for (const [,hex] of value.matchAll(/#([\da-f]{6}|[\da-f]{3})\b/gi)) {
                checks.push(name);
                assert(!blue(hex), file + ' ' + selector.trim() + ' ' + name + ' #' + hex);
            }
        }
    }
}
assert(checks.includes('--accent') && checks.includes('--sheet-accent'));
console.log('PASS reading palette · ' + checks.length + ' colors');

// Both reading pages reuse the edit action. The note keeps it inside More.
const template = file => readFile(new URL('../../templates/' + file, dir), 'utf8');
for (const file of ['project.html', 'detail.html']) {
    const page = await template(file);
    assert.match(page, /fragments\/layout\s*::\s*editNote\(/, file + ' must reuse the edit action');
    assert.doesNotMatch(page, /<a\b[^>]*>\s*编辑笔记\s*<\/a>/, file + ' has a text-only edit link');
}
const layout = await template('fragments/layout.html');
const edit = layout.match(/<a\b[^>]*th:fragment="editNote\([^>]*>[\s\S]*?<\/a>/)?.[0] ?? '';
assert.match(edit, /class="[^"]*\breader-action\b/);
assert.match(edit, /\bicon-write\b/);
assert.match(edit, /编辑笔记/);
const css = await read('app.css');
const resting = css.match(/^a\.reader-action\s*\{([^}]+)\}/m)?.[1] ?? '';
assert.match(resting, /\bborder:\s*1px solid/);
assert.match(resting, /\bbackground:/);
for (const state of ['hover','focus-visible','active']) {
    assert(new RegExp('\\.reader-action[^{}]*:' + state + '\\s*\\{').test(css), state);
}
console.log('PASS shared edit action · project and note');

// Preview options are a subset of the themes supported on the next page load.
const settings = await template('settings.html');
const shelf = await template('list.html');
const reader = await template('detail.html');
const actions = reader.match(/id="doc-acts"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '';
assert.equal(reader.match(/data-favorite=/g)?.length, 1);
for (const control of ['editNote(', 'note-check :: open', 'data-favorite=', 'data-export-note']) {
    assert(actions.includes(control), control + ' must be in the note menu');
}
assert.doesNotMatch(reader, /data-archives|fragments\/archives/);
for (const page of [shelf, settings]) {
    assert.equal(page.match(/\bdata-archives\b/g)?.length, 1);
    assert.match(page, /fragments\/archives :: dialog/);
}
console.log('PASS note actions and batch export entry points');
const palettes = Array.from(shelf.matchAll(/data-palette="([a-z]+)"/g), match => match[1]);
assert(palettes.includes('light') && palettes.includes('blue') && new Set(palettes).size >= 5);
assert.doesNotMatch(settings, /data-value="mist"|雾青/);
const boot = layout.match(/<script th:inline="javascript">([\s\S]*?)<\/script>/)?.[1];
assert(boot);
for (const saved of [null, 'mist', 'unknown', 'system', 'dark', 'sepia', 'dusk', ...palettes]) {
    const root = {dataset: {}, removeAttribute(name) { if (name === 'data-theme') delete this.dataset.theme; }};
    runInNewContext(boot, {
        document: {documentElement: root},
        localStorage: {getItem(key) { return key === 'theme' ? saved : null; }}
    });
    const expected = [null, 'mist', 'unknown'].includes(saved) ? 'blue' : saved;
    assert.equal(root.dataset.theme ?? 'system', expected, 'saved theme: ' + saved);
}
console.log('PASS default blue, retired mist and existing preferences');
const luminance = hex => expand(hex).match(/../g).reduce((total, part, i) => {
    const x = Number.parseInt(part, 16) / 255;
    return total + [0.2126, 0.7152, 0.0722][i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
}, 0);
for (const key of palettes) {
    assert(settings.includes('data-value="' + key + '"'), key + ' is absent from settings');
    assert(layout.includes("'" + key + "'"), key + ' is absent from the initial theme list');
    const block = css.split('html[data-theme="' + key + '"] {')[1]?.split('}')[0];
    assert(block, 'missing palette ' + key);
    const tokens = Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*#([0-9a-f]{6}|[0-9a-f]{3})/gi)].map(m=>m.slice(1)));
    if (key === 'blue') {
        // Keep the classic blue surfaces. Text links use a separate neutral token.
        assert.equal(tokens['ui-accent'], '2156ec');
        assert.equal(tokens['action-fill'], '2355ed');
        assert.equal(tokens['accent-soft'], 'e6edff');
        assert(!blue(tokens.accent));
        assert.match(css, /^a\s*\{[^}]*color:\s*var\(--accent\)/m);
        assert((luminance(tokens['accent-soft']) + .05) / (luminance(tokens['ui-accent']) + .05) >= 4.5);
    }
    for (const [fg, bg] of [['fg','bg'], ['accent','accent-soft'], ['fg','accent-soft']]) {
        const ratio = (luminance(tokens[bg]) + .05) / (luminance(tokens[fg]) + .05);
        assert(ratio >= 4.5, key + ': insufficient ' + fg + ' contrast on ' + bg);
    }
    assert(1.05 / (luminance(tokens['action-fill'] || tokens.accent) + .05) >= 4.5, key + ' button contrast');
}
console.log('PASS shelf preview and contrast · ' + palettes.join(', '));
