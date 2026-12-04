// node deploy/test-exam-map.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source = await readFile(new URL('../src/main/resources/static/js/exam-photo.js', import.meta.url));
const {prepare} = await import('data:text/javascript;base64,' + source.toString('base64'));
const question = (number, topic, concepts, review = '') => ({
    number, topic, concepts, review, stem: topic, steps: [], answer: ''
});
const questions = [
    question('7', '有理数相加', ['通分', '通分']),
    question('8（1）', '解方程', ['等式性质', '通分']),
    question('8（2）', '遮住的题干', [], '等号左侧模糊')
];
function nodes(spec, tag) {
    if (!Array.isArray(spec)) return [];
    return [...(spec[0] === tag ? [spec] : []), ...spec.slice(2).flatMap(child => nodes(child, tag))];
}
const sheet = prepare({title: '随拍练习', questions});
assert.deepEqual(sheet.methods.map(m => [m.name, m.links.map(link => link.target)]),
    [['通分', ['q1', 'q2']], ['等式性质', ['q2']]]);
assert.equal(sheet.nodes.flatMap(spec => nodes(spec, 'article')).length, 3);
assert.ok(sheet.nodes.flatMap(spec => nodes(spec, 'a')).some(a => a[1].href === '#q3-review'));
const unclear = prepare({title: '模糊照片', questions: [questions[2]]});
assert.equal(unclear.methods.length, 0);
assert.ok(unclear.nodes.flatMap(spec => nodes(spec, 'a')).some(a => a[1].id === 'map-tab' && 'hidden' in a[1]));
console.log('知识点去重、跨题关联、原卷小问、待核跳转和无知识点试卷通过。');
