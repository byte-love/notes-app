// 限制只存在于本页。返回指南即销毁练习，不向普通笔记或考核进度写入数据。
(() => {
    const $ = selector => document.querySelector(selector);
    const all = selector => Array.from(document.querySelectorAll(selector));
    const tip = $('#lesson-tip');
    const coach = $('#lesson-coach');
    const exit = coach.querySelector('a');
    new ResizeObserver(() => {
        document.body.style.setProperty('--coach-height', coach.offsetHeight + 'px');
    }).observe(coach);
    const controls = 'a[href],button,input,textarea,select,summary,[tabindex],[contenteditable="true"],iframe';
    const actions = new Map();
    let allowed = new Set([exit]);
    const nav = path => '.site-header a[href="' + App.root + path + '"]';
    function unlock(el) {
        el.inert = false;
        el.removeAttribute('data-lesson-blocked');
    }
    function step(message, targets) {
        actions.clear();
        allowed = new Set([exit]);
        for (const [selector, action] of targets) {
            for (const el of all(selector)) {
                allowed.add(el);
                if (action) actions.set(el, action);
            }
        }
        for (const el of all(controls)) {
            if (allowed.has(el)) unlock(el);
            else {
                el.inert = true;
                el.dataset.lessonBlocked = '';
            }
            el.toggleAttribute('data-lesson-target', allowed.has(el) && el !== exit);
        }
        tip.textContent = message;
        const first = Array.from(allowed)[1] || exit;
        first.focus({preventScroll:true});
        first.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    function view(name) {
        for (const el of all('[data-view]')) el.hidden = el.dataset.view !== name;
        window.scrollTo(0,0);
    }
    function finish(message) {
        exit.textContent = '完成，返回指南';
        step(message, []);
    }
    function permitted(target) {
        return target instanceof Element && [...allowed].some(el => el === target || el.contains(target));
    }
    function cancel(event) {
        event.preventDefault();
        event.stopImmediatePropagation();
    }
    // inert removes tab stops. Capture also guards bubbling from labels, SVGs and dynamically added controls.
    for (const type of ['pointerdown','click','auxclick','dblclick','contextmenu','dragstart','submit']) {
        window.addEventListener(type, event => {
            if (event.target.closest?.('.assistant-name-dialog[open]') || (event.target.closest?.('.ML__keyboard') && $('.ai-proposal-editor'))) return;
            if (!permitted(event.target) || ['auxclick','contextmenu','dragstart','submit'].includes(type)
                    || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return cancel(event);
            if (type === 'click') {
                const target = [...actions.keys()].find(el => el.contains(event.target));
                if (target) { cancel(event); actions.get(target)(); }
            }
        }, true);
    }
    window.addEventListener('keydown', event => {
        if (event.target.closest?.('.assistant-name-dialog[open]') || (event.target.closest?.('.ML__keyboard') && $('.ai-proposal-editor'))) return;
        if (event.key === 'Escape') { cancel(event); location.assign(exit.href); }
        else if (event.key === 'Tab') {
            const stops = [...allowed].filter(el => !el.disabled && el.getClientRects().length);
            const i = stops.indexOf(document.activeElement);
            const next = (i + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
            cancel(event);
            stops[next]?.focus();
        } else if (!permitted(event.target)) cancel(event);
    }, true);

    $('#lesson-site').inert = false;
    function plaza() {
        step('点击站点导航的「技术广场」。', [[nav('/explore'), () => {
            view('plaza');
            step('打开「网络与 Web」分组。', [['.tpl-title', () => {
                view('group');
                step('在示例笔记行尾点击「加入」。', [['.rec-list form[action*="/explore/copy/"] button, .rec-list a.rec-action[href$="/login"]', () => {
                    view('plaza');
                    $('.tpl-foot .btn-small').textContent = '已加入';
                    step('笔记已加入练习空间。请打开「我的笔记」。', [['.site-header nav a:first-child', () => {
                        view('library');
                        step('打开刚加入的笔记。', [['.item-title', () => {
                            view('note');
                            finish('这就是你加入的笔记副本。');
                        }]]);
                    }]]);
                }]]);
            }]]);
        }]]);
    }
    function quiz() {
        step('点击站点导航的「知识考核」。', [[nav('/quest'), () => {
            view('chapters');
            step('打开「网络与 Web」章节。', [['.quest-chapter', () => {
                view('levels');
                step('点击题目进入关卡。', [['.quest-row', () => {
                    view('question');
                    step('阅读原文后点击「开始自测」。', [['#q-start']]);
                }]]);
            }]]);
        }]]);
        new MutationObserver(() => {
            if (!$('#step-result').hidden) {
                exit.textContent = '完成，返回指南';
                step('对照你的答案和参考答案，也可以再考一次。', [['#q-again']]);
            } else if (!$('#step-check').hidden) {
                exit.textContent = '退出引导';
                step('填出关键词，再点击「提交」。', [['.q-blank'],['#q-submit']]);
            }
        }).observe($('.quest-level'), {subtree:true,attributes:true,attributeFilter:['hidden']});
    }
    function ai() {
        const panel = $('.ai-panel'), msgs = $('.ai-msgs'), box = $('.ai-keybox');
        const input = $('.ai-compose textarea');
        const photo = () => $('#lesson-photo').content.firstElementChild.cloneNode();
        const noteTitle = '一元一次方程 · 分数移项', examTitle = '数学练习 · 分数与方程';
        function message(text, user = false) {
            const el = document.createElement('div');
            el.className = 'ai-msg ' + (user ? 'user' : 'assistant');
            el.textContent = text;
            msgs.append(el);
            msgs.scrollTop = msgs.scrollHeight;
            return el;
        }
        async function reply(text, answer) {
            step(AssistantName.get() + '正在回复…', []);
            const el = message('');
            const chars = Array.from(text);
            const stride = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? chars.length : 2;
            for (let i = 0; i < chars.length; i += stride) {
                el.textContent += chars.slice(i, i + stride).join('');
                msgs.scrollTop = msgs.scrollHeight;
                if (i + stride < chars.length) await new Promise(resolve => setTimeout(resolve, 48));
            }
            if (answer) {
                el.classList.add('lesson-solution');
                const result = document.createElement('strong');
                result.textContent = answer;
                el.append(result);
                msgs.scrollTop = msgs.scrollHeight;
            }
        }
        function button(parent, label, id) {
            const el = document.createElement('button');
            el.type = 'button'; el.className = 'btn-quiet'; el.id = id; el.textContent = label;
            parent.append(el);
        }
        let draft;
        function preview(back) {
            panel.hidden = true;
            view('sheet');
            const frame = $('[data-sheet]');
            if (frame.dataset.previewSheet !== draft.studySheet) {
                frame.title = draft.title;
                frame.dataset.previewTitle = draft.title;
                frame.dataset.previewSheet = draft.studySheet;
                frame.src = frame.dataset.src;
            }
            button(coach.querySelector('.lesson-nav'), '返回引导', 'lesson-resume');
            const resume = ['#lesson-resume', () => {
                $('#lesson-resume').remove();
                view('home');
                panel.hidden = false;
                back();
            }];
            step('查看后返回引导，继续刚才的步骤。', [resume,['[data-sheet]']]);
        }
        function saved(image) {
            const again = () => step('可查看刚收录的笔记，也可以继续。', [
                ['#lesson-read', () => preview(again)],
                ['#lesson-next', image ? () => location.assign(exit.href) : attach]]);
            const el = message('已收录到「我的笔记 / 数学」。');
            button(el, image ? '打开刚收录的试卷' : '查看收录后的笔记', 'lesson-read');
            button(el, image ? '完成引导' : '试试图片识别', 'lesson-next');
            again();
        }
        function propose(image) {
            draft = {action:'create', title:image ? examTitle : noteTitle,
                body:image ? '数学练习 · 共 3 道题' : '两边减去 1/2，通分得到 x = 5/6 − 3/6 = 1/3。',
                studySheet:image ? $('#lesson-sheet-data').content.textContent : JSON.stringify({
                    version:2, layout:'solved-note', title:noteTitle, questions:[{
                        number:'1', topic:'分数移项', stem:'x + 1/2 = 5/6，求 x。',
                        steps:['等式两边同时减去 1/2，得到 x = 5/6 − 1/2。',
                            '把 1/2 通分为 3/6，再相减：x = 5/6 − 3/6。'],
                        answer:'x = 1/3', concepts:['等式性质','通分'], review:''
                    }]
                })};
            document.dispatchEvent(new CustomEvent('guide-proposal', {detail:draft}));
            const card = msgs.lastElementChild;
            if (image) button(card.querySelector('.ai-proposal-actions'), '先看解析', 'lesson-preview');
            const offer = () => {
                const choices = [['.ai-edit-draft'], ['[data-guide-write]', () => {card.remove(); saved(image);}]];
                if (image) choices.push(['#lesson-preview', () => preview(offer)]);
                else choices.push(['[data-guide-ignore]', () => {card.remove(); attach();}]);
                step(image ? '可先看解析或修改识别结果，确认后点「写入」。' : '可先修改解析，再点「写入」收录题目。', choices);
            };
            card.addEventListener('draft-editing', () => {
                if (card.querySelector('.ai-proposal-editor'))
                    step('改好后点「保留修改」，再决定是否写入。', [['.ai-proposal-editor :is(input,select,textarea,button,math-field,.formula-prose)']]);
            });
            card.addEventListener('draft-closed', offer);
            offer();
        }
        function attach() {
            $('#lesson-read')?.remove(); $('#lesson-next')?.remove();
            message('请点击附件按钮，添加示例数学卷。');
            step('点击输入框旁的附件按钮。', [['.ai-file', () => {
                const strip = $('.ai-attach');
                strip.hidden = false; strip.replaceChildren(photo());
                step('示例卷已附上。点击「发送」。', [['.ai-send', async () => {
                    strip.hidden = true;
                    message('数学练习 · 分数与方程', true).append(photo());
                    await reply('已识别 3 道题。前两题有解析，第 3 题条件不清，需核对原卷。');
                    propose(true);
                }]]);
            }]]);
        }
        step('点击右下角的助手头像。', [['.ai-fab', async () => {
            const name = AssistantName.get() || await AssistantName.ask();
            if (!name) return;
            panel.querySelector('.ai-title').textContent = name + ' · 演示模式';
            panel.hidden = false;
            box.querySelector('input').value = 'demo-only';
            box.querySelector('input').readOnly = true;
            step('演示密钥已填好。点击「保存」进入聊天。', [['.ai-keysave', () => {
                box.hidden = true;
                input.value = '帮我解这道题：x + 1/2 = 5/6，求 x。';
                input.readOnly = true;
                step('点击「发送」，向' + name + '提问。', [['.ai-send', async () => {
                    message(input.value, true); input.value = '';
                    await reply('两边同时减去 1/2，再通分相减。\nx = 5/6 − 3/6', '答案　x = 1/3');
                    propose(false);
                }]]);
            }]]);
        }]]);
    }
    ({ai, plaza, quiz})[document.body.dataset.practice]();
})();
