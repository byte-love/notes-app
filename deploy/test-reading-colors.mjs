// Run with node deploy/test-reading-colors.mjs. Covers direct colors and theme tokens.
// Dynamic selectors and hover/focus states still need a browser pass.
import assert from 'node:assert/strict';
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

// Edit navigation must keep its visible button affordance on both reading pages.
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
const palettes = Array.from(shelf.matchAll(/data-palette="([a-z]+)"/g), match => match[1]);
assert(palettes.includes('light') && new Set(palettes).size >= 4);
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
    for (const [fg, bg] of [['fg','bg'], ['accent','accent-soft'], ['fg','accent-soft']]) {
        const ratio = (luminance(tokens[bg]) + .05) / (luminance(tokens[fg]) + .05);
        assert(ratio >= 4.5, key + ': insufficient ' + fg + ' contrast on ' + bg);
    }
    assert(1.05 / (luminance(tokens['action-fill'] || tokens.accent) + .05) >= 4.5, key + ' button contrast');
}
console.log('PASS shelf preview and contrast · ' + palettes.join(', '));
