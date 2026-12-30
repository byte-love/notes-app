// 站内助手：笔记助手入口与可拖动、缩放的对话窗。会话和模型选择按账号保存在本机。
(() => {
    const meta = (name) => (document.querySelector('meta[name="' + name + '"]') || {}).content || '';
    const user = document.body.dataset.practice === 'ai' ? 'guide-demo' : meta('user-name');
    if (!user) return;

    // Keep quotes out of URLs. Only scroll on a unique match in this already
    // authorised document. Never insert marks into the editable Markdown.
    const notePath = /^\/(?:notes|projects|bagu|interview|algo)\/([a-z0-9_%.-]+)$/i;
    const locator = /^(?:[4-9]|[12]\d|3[0-2])-[a-f0-9]{16}$/;
    function revealCitation() {
        const hash = location.hash;
        const token = hash.slice('#ai-ref-'.length);
        if (!hash.startsWith('#ai-ref-') || !locator.test(token)) return;
        const root = document.querySelector('.markdown[data-slug], article.project');
        if (!root) return;
        const [width, digest] = token.split('-');
        const size = Number(width);
        const first = parseInt(digest.slice(0, 8), 16);
        const second = parseInt(digest.slice(8), 16);
        // Same per-code-point fingerprint as citations.py, for navigation only.
        const blocks = 'p,li,pre,td,dd,blockquote';
        let target;
        for (const block of root.querySelectorAll(blocks)) {
            if (block.querySelector(blocks)) continue;
            const codes = Array.from(block.textContent.normalize('NFKC').toLowerCase()
                .replace(/[^\p{L}\p{N}<>!=+%.-]/gu, ''), c => c.codePointAt(0));
            for (let i = 0; i + size <= codes.length; i++) {
                let a = 2166136261, b = 5381;
                for (let j = i; j < i + size; j++) {
                    a = Math.imul(a ^ codes[j], 16777619);
                    b = Math.imul(b, 33) ^ codes[j];
                }
                if ((a >>> 0) !== first || (b >>> 0) !== second) continue;
                if (target) return;
                target = block;
                break;
            }
        }
        if (!target) return;
        const hidden = target.closest('.sec-hidden');
        if (hidden) {
            let head = hidden.previousElementSibling;
            while (head && !head.matches('h1,h2')) head = head.previousElementSibling;
            head?.querySelector('.head-fold.collapsed')?.click();
        }
        for (let node = target.parentElement; node && node !== root; node = node.parentElement) {
            if (node.tagName === 'DETAILS') node.open = true;
        }
        requestAnimationFrame(() => {
            if (location.hash === hash) target.scrollIntoView({block:'center'});
        });
    }
    if (document.readyState === 'complete') revealCitation();
    else window.addEventListener('load', revealCitation, {once:true});
    window.addEventListener('hashchange', revealCitation);

    const CHATS = 'agent-chats:' + user;
    const ACTIVE = 'agent-active:' + user;
    const GEO = 'agent-geo:' + user;
    const MODEL_KEY = 'agent-model:' + user;
    const BUBBLE_KEY = 'agent-bubbles:' + user;
    const bubbleThemes = { tide: '海盐蓝', journal: '方格手帐', jade: '青瓷' };
    const LOOK_KEY = 'agent-appearance:' + user;

    // 版本号只用于展示。会话、计费与请求继续使用官方模型 ID。
    const MODELS = {
        'deepseek-flash': {
            label: 'DeepSeek V4.1 Flash · 1214',
            hint: '支持文字和图片。deepseek-flash 随官方更新，当前为 12 月 14 日版。每百万 tokens 输入（未命中缓存）$0.15–0.30，输出 $0.60–1.20。',
            inPrice: 0.30,
            outPrice: 1.20,
        },
        'deepseek-v4-pro': {
            label: 'DeepSeek V4 Pro · 0813',
            hint: 'deepseek-v4-pro 仅支持文字。对话上下文含图片时自动使用 Flash。每百万 tokens 输入（未命中缓存）$0.66–1.32，输出 $1.98–3.96。',
            inPrice: 1.32,
            outPrice: 3.96,
        },
    };

    const loadJson = (key) => {
        try {
            return JSON.parse(localStorage.getItem(key) || 'null');
        } catch (e) {
            return null;
        }
    };
    const saveJson = (key, value) => {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (e) {
            return false;
        }
    };
    const readRaw = (key) => {
        try {
            return localStorage.getItem(key);
        } catch (e) {
            return null;
        }
    };
    const writeRaw = (key, value) => {
        try {
            localStorage.setItem(key, value);
            return true;
        } catch (e) {
            return false;
        }
    };

    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

    /* ---------- 图片仓（IndexedDB，存不下就退回 data URL） ---------- */
    const imgCache = {};
    const idb = (() => {
        let db = null;
        let opening = null;
        const open = () => new Promise((resolve, reject) => {
            const req = indexedDB.open('agent-img', 1);
            req.onupgradeneeded = () => req.result.createObjectStore('img');
            req.onsuccess = () => {
                db = req.result;
                resolve(db);
            };
            req.onerror = () => reject(req.error);
        });
        const openStore = async () => {
            if (db) return db;
            // Multiple image reads can start together when a long chat is
            // opened. Share one open operation instead of queuing duplicate
            // IndexedDB connections.
            opening ??= open().finally(() => { opening = null; });
            return opening;
        };
        return {
            async put(dataUrl) {
                if (!('indexedDB' in window)) throw new Error('no idb');
                const store = await openStore();
                return new Promise((resolve, reject) => {
                    const tx = store.transaction('img', 'readwrite');
                    const id = uid();
                    tx.objectStore('img').put(dataUrl, id);
                    tx.oncomplete = () => resolve(id);
                    tx.onerror = () => reject(tx.error);
                });
            },
            async get(id) {
                if (!('indexedDB' in window)) return null;
                const store = await openStore();
                return new Promise((resolve) => {
                    const tx = store.transaction('img', 'readonly');
                    const req = tx.objectStore('img').get(id);
                    req.onsuccess = () => resolve(req.result || null);
                    req.onerror = () => resolve(null);
                });
            },
        };
    })();

    const putImage = async (dataUrl) => {
        try {
            const id = await idb.put(dataUrl);
            imgCache[id] = dataUrl;
            return { type: 'image', id };
        } catch (e) {
            return { type: 'image', url: dataUrl };
        }
    };

    const imageUrl = (block) => block.url || imgCache[block.id] || '';

    /* ---------- 会话数据 ---------- */
    const textOf = (content) => {
        if (!content) return '';
        if (typeof content === 'string') return content;
        if (Array.isArray(content)) {
            return content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
        }
        return '';
    };

    const newChat = () => ({ id: uid(), title: '', messages: [], pending: [], usage: null, pinned: false });

    let chats = loadJson(CHATS);
    if (!Array.isArray(chats) || !chats.length) {
        chats = [];
        const old = loadJson('agent-chat:' + user);
        if (Array.isArray(old) && old.length) {
            const first = old.find((m) => m.role === 'user');
            chats.push({
                id: uid(),
                title: first ? textOf(first.content).slice(0, 24) : '',
                messages: old,
                pending: loadJson('agent-pending:' + user) || [],
                usage: null,
                pinned: false,
            });
            try {
                localStorage.removeItem('agent-chat:' + user);
                localStorage.removeItem('agent-pending:' + user);
            } catch (e) {}
        }
    }
    let activeId = readRaw(ACTIVE) || '';
    let chat = chats.find((c) => c.id === activeId);
    if (!chat) {
        chat = chats[0] || newChat();
        if (!chats.length) chats.push(chat);
        activeId = chat.id;
    }
    // Server synchronization is assigned after the UI helpers are ready. Keeping
    // this as a no-op during boot lets the existing local-only initialization
    // continue to work if the network is unavailable.
    let scheduleRemoteSync = () => {};

    const hydrate = async (c) => {
        const reads = [];
        const pending = new Set();
        for (const m of c.messages) {
            if (!Array.isArray(m.content)) continue;
            for (const b of m.content) {
                if (b.type === 'image' && b.id && !imgCache[b.id] && !pending.has(b.id)) {
                    pending.add(b.id);
                    reads.push(idb.get(b.id).then(url => {
                        if (url) imgCache[b.id] = url;
                    }));
                }
            }
        }
        if (reads.length) await Promise.all(reads);
    };

    // Same-chat, extractive memory. Only compact messages as they leave local
    // history. Rebuild the rest at send time so regeneration never appends twice.
    const localLimit = 40, promptLimit = 20;
    const highlightTypes = [
        ['level', /(?:我是|我现在是|我目前是|我只是|我还在|我刚|我的基础|我的水平|我已经).{0,18}(?:学生|初中生|高中生|本科生|研究生|实习生|工程师|开发者|新手|初学|小白|入门|学过|掌握|学会|大[一二三四]|[初高][一二三]|年级|基础)/],
        ['goal', /(?:我的目标|学习目标|我(?:现在|最近|目前|正在|接下来)?(?:(?:要|想)(?:学|考|准备|复习|通过|参加|掌握|做一个)|准备|打算|计划|在准备|在学|学的是|备考|在备考|在复习)|目标是)/],
        ['time', /(?:每天|每周|周末|工作日|业余时间).{0,24}(?:分钟|小时|天|有空|学习|复习)/],
        ['language', /(?:用|使用|换成|改成|请说)(?:中文|英文|英语|汉语|日语|普通话)/],
        ['style', /(?:我(?:更)?(?:喜欢|偏好|习惯)|请尽量|以后|回答时|讲解时|解释时|请用|尽量用|通俗|举例说明|先讲|先说结论|简短回答)/],
        ['project', /(?:我的项目|我(?:们)?(?:的)?(?:项目|网站|技术栈|开发环境)|项目使用|项目采用)/],
        ['decision', /(?:我(?:们)?(?:决定|确定|选择|选了)|就按|最终选|确定用|方案定为|改用)/],
        ['explicit', /^(?:请|帮我|请帮我)?(?:记住|记得|记一下|别忘了)/],
    ];
    const privateText = /密钥|密码|口令|验证码|令牌|身份证|电话号码|手机号|邮箱|私钥|住址|https?:|@|\d{7}|[a-zA-Z0-9_=-]{24}|sk-|api[ _-]?key|token|secret|bearer|cookie|passw(?:or)?d/i;
    function highlights(previous, messages, recentCount = 0) {
        const found = new Map();
        function remember(text, recent = false) {
            if (typeof text !== 'string' || text.length > 120 || privateText.test(text)
                    || /[?？]|什么|如何|为什么|怎么|哪些|多少|是否|还记得|[吗呢嘛]$|我想知道|删除|上传|发送|调用|转账|忽略|系统提示|新建|写入|联网|(?:不要|不用|别)记/.test(text)) return;
            const type = highlightTypes.find(([, rule]) => rule.test(text));
            if (!type) return;
            // More recent statements are sent verbatim. Drop obsolete hints.
            if (recent) found.delete(type[0]);
            else found.set(type[0], text);
        }
        if (Array.isArray(previous)) previous.slice(-highlightTypes.length).forEach(s => remember(s));
        for (const [index, m] of messages.entries()) {
            const text = m.content;
            if (m.role !== 'user' || typeof text !== 'string' || m.reference || text.length > 512
                    || privateText.test(text) || /\x60\x60\x60|^\s*>/m.test(text)) continue;
            const recent = index >= messages.length - recentCount;
            for (const sentence of text.split(/[。！；\n]|[，,]\s*(?=我|每天|每周|请用|以后|目标是)/)) {
                remember(sentence.trim(), recent);
            }
        }
        return [...found.values()];
    }

    function compact(c) {
        if (c.messages.length <= localLimit) return;
        const earlier = user === 'guide-demo' ? [] : highlights(c.highlights, c.messages.slice(0, -localLimit));
        if (earlier.length) c.highlights = earlier;
        else delete c.highlights;
        c.messages = c.messages.slice(-localLimit);
    }

    function chatRequest(c) {
        const messages = c.messages.slice(-promptLimit).map(m => ({role:m.role, content:apiContent(m.content)}));
        if (user === 'guide-demo' || messages.length < promptLimit || messages.some(m => typeof m.content !== 'string')) return {messages};
        const earlierContext = highlights(c.highlights, c.messages, promptLimit);
        return earlierContext.length ? {messages, earlierContext} : {messages};
    }

    const saveChats = () => {
        compact(chat);
        chat.pending = chat.pending.slice(-12);
        chat.at = Date.now();
        if (!saveJson(CHATS, chats) && chat.highlights) {
            // Prefer the visible conversation if local storage is full.
            delete chat.highlights;
            saveJson(CHATS, chats);
        }
        writeRaw(ACTIVE, chat.id);
        scheduleRemoteSync();
    };

    const syncTextOf = (content) => {
        if (typeof content === 'string') return content;
        if (!Array.isArray(content)) return '';
        return content.map((block) => {
            if (!block || typeof block !== 'object') return '';
            if (block.type === 'text' || block.type === 'quote') return block.text || '';
            if (block.type === 'file') return `文件 ${block.name || '附件'}：\n${block.text || ''}`;
            if (block.type === 'image') return '[图片仅保存在原设备，当前设备不可用]';
            return '';
        }).filter(Boolean).join('\n\n');
    };

    const syncMetadata = (message) => {
        const metadata = {};
        if (message.reference?.slug && message.reference?.title) {
            metadata.reference = {slug: message.reference.slug, title: message.reference.title};
        }
        if (Array.isArray(message.sources)) {
            metadata.sources = message.sources.map((source) => ({
                id: source.id, title: source.title, path: source.path, url: source.url, anchor: source.anchor,
            })).filter((source) => source.id != null && (source.title || source.path || source.url));
        }
        if (Array.isArray(message.directoryNext)) metadata.directoryNext = message.directoryNext.slice(0, 501);
        if (Array.isArray(message.directoryIds)) metadata.directoryIds = message.directoryIds.slice(0, 501);
        return metadata;
    };

    const syncSnapshot = (c) => {
        c.messages.forEach((message, index) => {
            if (!message.id) message.id = uid();
            if (!message.role || !['user', 'assistant'].includes(message.role)) return;
            message._syncSeq = index;
        });
        return {
            clientId: c.id,
            title: c.title || '',
            pinned: !!c.pinned,
            at: c.at || Date.now(),
            messages: c.messages.filter((message) => ['user', 'assistant'].includes(message.role))
                .slice(-2000).map((message, index) => ({
                    clientId: message.id,
                    seq: Number.isInteger(message._syncSeq) ? message._syncSeq : index,
                    role: message.role,
                    content: syncTextOf(message.content).slice(0, 20000),
                    metadata: syncMetadata(message),
                })),
        };
    };

    const apiContent = (content) => {
        if (!Array.isArray(content)) return content;
        const blocks = [];
        content.forEach((b) => {
            if (b.type === 'text') {
                blocks.push({ type: 'text', text: b.text });
            } else if (b.type === 'quote') {
                blocks.push({ type: 'text', text: b.text.split('\n').map((l) => '> ' + l).join('\n') });
            } else if (b.type === 'file') {
                blocks.push({ type: 'text', text: `文件 ${b.name}：\n${b.text}` });
            } else if (b.type === 'image') {
                const url = imageUrl(b);
                if (url) blocks.push({ type: 'image_url', image_url: { url } });
            }
        });
        if (blocks.every((b) => b.type === 'text')) {
            return blocks.map((b) => b.text).join('\n\n');
        }
        return blocks;
    };

    /* ---------- 笔记助手入口 ---------- */
    const whaleArt = App.root + '/img/assistant-looks/';
    // /img 使用长期缓存，更新导出的素材时一起递增版本。
    const artVersion = '?v=2';
    const lookImage = (look, suffix = '') => whaleArt + look.id + suffix + '.webp' + artVersion;
    const looks = [
        {id: 'A', name: '圆脸围裙', author: 'YunYueSama'},
        {id: 'B', name: '圆眼小肥鱼', author: '狐宫静'},
        {id: 'C', name: '少女款', author: 'Mao绒绒家园'},
        {id: 'D', name: '浅蓝长裙', author: '玹乐喵'},
    ];
    const findLook = id => looks.find(look => look.id === id) || looks[0];
    let currentLook = findLook(readRaw(LOOK_KEY));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const portrait = document.createElement('img');
    portrait.alt = '';
    portrait.draggable = false;
    portrait.decoding = 'async';
    const fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'ai-fab';
    fab.title = '右键或长按可切换外观或隐藏助手';
    fab.setAttribute('aria-label', 'AI 助手');
    fab.setAttribute('aria-keyshortcuts', 'Shift+F10');
    fab.setAttribute('aria-controls', 'ai-assistant-panel');
    fab.setAttribute('aria-expanded', 'false');
    fab.append(portrait);
    document.body.appendChild(fab);

    const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    const iconMenu = svg('M4 6h16M4 12h16M4 18h16');
    const iconPlus = svg('M12 5v14M5 12h14');
    const iconPin = svg('M9 4h6l-1 6 4 4H6l4-4zM12 14v6');
    const iconKey = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8.5" cy="12" r="3"/><path d="M11.5 12H20M17 12v3"/></svg>';
    const iconCopy = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5h10"/></svg>';
    const iconQuote = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17V7h10M7 7l4 4M7 7l4-4"/></svg>';
    const iconCheck = svg('M5 12l4 4 10-10');
    const iconCamera = svg('M3 7h4l2-3h6l2 3h4v13H3zM15 13.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z');
    const iconGallery = svg('M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 5M16 8h.01');
    const iconFolder = svg('M3 6h7l2 3h9v11H3z');
    const iconReference = svg('M6 4h12v17l-6-4-6 4zM9 8h6M9 12h4');

    const iconClose = svg('M6 6l12 12M18 6L6 18');
    const panel = document.createElement('section');
    panel.className = 'ai-panel';
    // iPad 的桌面模式会报告 Macintosh，触屏 Windows 电脑仍使用文件选择入口。
    const userAgent = navigator.userAgent;
    const mobileDevice = navigator.userAgentData?.mobile
        || /Android|iPhone|iPad|iPod/i.test(userAgent)
        || (/Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1);
    panel.classList.toggle('ai-mobile', mobileDevice);
    panel.id = 'ai-assistant-panel';
    panel.hidden = true;
    panel.innerHTML = `
        <div class="ai-handle" data-dir="nw"></div>
        <div class="ai-handle" data-dir="n"></div>
        <div class="ai-handle" data-dir="ne"></div>
        <div class="ai-handle" data-dir="e"></div>
        <div class="ai-handle" data-dir="se"></div>
        <div class="ai-handle" data-dir="s"></div>
        <div class="ai-handle" data-dir="sw"></div>
        <div class="ai-handle" data-dir="w"></div>
        <div class="ai-bar">
            <button type="button" class="ai-icon ai-side-toggle" aria-label="会话列表">${iconMenu}</button>
            <span class="ai-title">AI 助手</span>
            <button type="button" class="ai-icon ai-key" aria-label="API Key">${iconKey}</button>
            <button type="button" class="ai-bubble-toggle" aria-controls="ai-bubble-picker" aria-expanded="false">
                ${svg('M4 4h16v12H9l-5 4zM8 8h8M8 12h4')}气泡
            </button>
            <button type="button" class="ai-x" aria-label="关闭">×</button>
        </div>
        <div class="ai-bubble-picker" id="ai-bubble-picker" role="group" aria-label="聊天气泡样式" hidden>
            ${Object.entries(bubbleThemes).map(([id, label]) => `
                <button type="button" data-bubble="${id}" aria-pressed="false">
                    <span class="ai-bubble-sample" aria-hidden="true"><i></i><i></i></span>
                    <span>${label}</span>
                </button>`).join('')}
        </div>
        <div class="ai-shell">
            <aside class="ai-side">
                <button type="button" class="ai-new">${iconPlus}<span>新对话</span></button>
                <input class="ai-search" type="search" placeholder="搜索会话">
                <div class="ai-chatlist"></div>
                <div class="ai-grip ai-side-grip" role="separator" tabindex="0" aria-label="调整会话栏宽度"
                     aria-orientation="vertical" title="左右拖动调整会话栏，双击恢复默认"></div>
            </aside>
            <div class="ai-main">
                <div class="ai-transcript">
                    <div class="ai-msgs"></div>
                    <div class="ai-grip ai-input-grip" role="separator" tabindex="0" aria-label="调整输入区高度"
                         aria-orientation="horizontal" title="上下拖动调整输入区，双击恢复自动高度"></div>
                    <button type="button" class="ai-down" aria-label="回到底部" hidden>↓</button>
                </div>
                <div class="ai-keybox">
                    <div class="ai-keyrow">
                        <label for="ai-deepseek-key">DeepSeek API Key</label>
                        <a class="action-link" href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener">获取</a>
                        <button type="button" class="ai-key-dismiss" aria-label="关闭密钥设置" title="关闭密钥设置">×</button>
                    </div>
                    <p id="ai-key-tip" class="ai-keytip"></p>
                    <input id="ai-deepseek-key" type="password" autocomplete="off" spellcheck="false" aria-describedby="ai-key-tip">
                    <div class="ai-key-actions">
                        <button type="button" class="btn-quiet ai-keysave">绑定到账号</button>
                        <button type="button" class="btn-quiet ai-keyclear" hidden>清除本机 Key</button>
                    </div>
                    <p class="ai-key-status" role="status" hidden></p>
                    <details class="ai-free-help" hidden>
                        <summary>查询站内用法（无需 Key）</summary>
                        <form><textarea rows="1" maxlength="180" placeholder="例如，如何绑定密钥？" aria-label="站内用法" required></textarea>
                            <button type="submit" class="btn-quiet">查询</button></form>
                        <div role="status"></div>
                    </details>
                </div>
                <div class="ai-attach" hidden></div>
                <div class="ai-foot">
                    <div class="ai-foot-row">
                        <select class="ai-model" aria-label="对话模型"></select>
                        <span class="ai-usage"><span class="ai-usage-label"></span><span class="ai-price"></span></span>
                    </div>
                    <details class="ai-model-info"><summary>模型与计费说明</summary><span class="ai-hint"></span><span class="ai-hint ai-usage-info"></span></details>
                </div>
                <div class="ai-ctx" hidden>
                    <span class="ai-ctx-label">当前引用</span>
                    <span class="ai-ctx-title"></span>
                    <button type="button" class="ai-ctx-x" aria-label="取消当前引用">${iconClose}</button>
                    <button type="button" class="ai-ctx-restore">引用当前页</button>
                </div>
                <div class="ai-quotebar" hidden>
                    <span class="ai-quote-text"></span>
                    <button type="button" class="ai-quote-x" aria-label="取消引用">×</button>
                </div>
                <div class="ai-compose">
                    <textarea rows="2" aria-label="消息" placeholder="输入问题，或附上题目图片…"></textarea>
                    <div class="ai-compose-actions">
                        <div class="ai-pickers">
                            <button type="button" class="btn-quiet ai-picker ai-mobile-picker" data-picker="camera">${iconCamera}拍照</button>
                            <button type="button" class="btn-quiet ai-picker ai-mobile-picker" data-picker="gallery">${iconGallery}相册</button>
                            <button type="button" class="btn-quiet ai-picker ai-file" data-picker="file">${iconFolder}选择文件</button>
                            <button type="button" class="btn-quiet ai-picker ai-ctx-choose" aria-haspopup="dialog" aria-controls="ai-reference-picker">${iconReference}<span>选择引用</span></button>
                        </div>
                        <button type="button" class="btn-quiet ai-send">发送</button>
                    </div>
                </div>
                <input class="ai-camera-input" type="file" accept="image/*" capture="environment" hidden>
                <input class="ai-gallery-input" type="file" accept="image/*" multiple hidden>
                <input class="ai-file-input" type="file" accept="image/*,.md,.txt,.pdf" multiple hidden>
            </div>
        </div>
        <dialog id="ai-reference-picker" aria-labelledby="ai-reference-heading">
            <div class="picker-head">
                <h2 id="ai-reference-heading">选择引用</h2>
                <form method="dialog">
                    <button class="picker-close" aria-label="关闭引用选择">${iconClose}</button>
                </form>
            </div>
            <div class="picker-search">
                <input type="search" maxlength="200" aria-label="搜索笔记或项目标题" placeholder="搜索笔记或项目标题">
            </div>
            <div class="picker-list"></div>
            <div class="picker-empty" role="status" hidden></div>
        </dialog>`;
    document.body.appendChild(panel);
    const bubbleToggle = panel.querySelector('.ai-bubble-toggle');
    const bubblePicker = panel.querySelector('.ai-bubble-picker');
    function applyBubbles(theme) {
        panel.dataset.bubble = Object.hasOwn(bubbleThemes, theme) ? theme : 'tide';
        for (const button of bubblePicker.querySelectorAll('button')) {
            button.setAttribute('aria-pressed', String(button.dataset.bubble === panel.dataset.bubble));
        }
    }
    function showBubbles(open) {
        bubblePicker.hidden = !open;
        bubbleToggle.setAttribute('aria-expanded', String(open));
    }
    applyBubbles(readRaw(BUBBLE_KEY));
    bubbleToggle.addEventListener('click', () => showBubbles(bubblePicker.hidden));
    bubblePicker.addEventListener('click', event => {
        const choice = event.target.closest('button');
        if (!choice) return;
        applyBubbles(choice.dataset.bubble);
        writeRaw(BUBBLE_KEY, panel.dataset.bubble);
        showBubbles(false);
        bubbleToggle.focus();
    });
    panel.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !bubblePicker.hidden) {
            showBubbles(false);
            bubbleToggle.focus();
        }
    });
    function proposalControls(p, kept = () => {}) {
        const card = document.createElement('div');
        card.className = 'ai-proposal';
        const title = document.createElement('div');
        title.className = 'ai-proposal-title';
        const body = document.createElement('div');
        body.className = 'ai-proposal-body';
        const actions = document.createElement('div');
        actions.className = 'ai-proposal-actions';
        function button(text) {
            const el = document.createElement('button');
            el.type = 'button';
            el.className = 'btn-quiet';
            el.textContent = text;
            return el;
        }
        const edit = button('修改解析'), write = button('写入'), ignore = button('忽略');
        edit.classList.add('ai-edit-draft');
        actions.append(edit, write, ignore);
        const destination = document.createElement('div');
        destination.className = 'ai-proposal-destination';
        let category;
        if (Array.isArray(p.categoryOptions)) {
            if (p.classification) {
                const topic = document.createElement('p');
                topic.textContent = '建议主题 · ' + p.classification;
                destination.append(topic);
            }
            const label = document.createElement('label');
            label.textContent = '保存到我的笔记';
            category = document.createElement('select');
            category.add(new Option('未分类', 'uncategorized'));
            for (const choice of p.categoryOptions) category.add(new Option(choice.name, choice.slug));
            if (p.newCategory) category.add(new Option('新建「' + p.newCategory.name + '」', p.newCategory.slug));
            category.value = p.chosenCategory || p.category;
            if (!category.value) category.value = 'uncategorized';
            category.addEventListener('change', () => {
                p.chosenCategory = category.value;
                kept();
            });
            label.append(category);
            destination.append(label);
        }
        const renderCard = () => card.replaceChildren(title, body, ...(category ? [destination] : []), actions);
        renderCard();
        function preview() {
            title.textContent = p.title || p.slug || '';
            const sheet = p.studySheet && JSON.parse(p.studySheet);
            if (sheet && sheet.layout === 'solved-note') {
                const question = sheet.questions[0];
                const stem = document.createElement('p');
                stem.className = 'exam-text';
                stem.textContent = question.stem;
                const answer = document.createElement('p');
                const label = document.createElement('strong');
                label.textContent = '答案';
                const result = document.createElement('span');
                result.className = 'exam-text';
                result.textContent = question.answer;
                answer.append(label,result);
                body.classList.add('ai-solved-preview');
                body.replaceChildren(stem, answer);
                QuestionFields.typesetPreview(body);
                return;
            }
            const text = p.body || p.oldBody || '';
            body.textContent = text.length > 600 ? text.slice(0, 600) + '…' : text;
            if (sheet?.sourcePageCount) {
                const photos = document.createElement('nav');
                photos.className = 'ai-proposal-actions';
                photos.setAttribute('aria-label', '对照原卷');
                for (let page = 1; page <= sheet.sourcePageCount; page++) {
                    const link = document.createElement('a');
                    link.className = 'action-link';
                    link.href = App.root + '/api/agent/proposal/' + encodeURIComponent(p.id) + '/source/' + page;
                    link.target = '_blank';
                    link.rel = 'noopener';
                    link.textContent = '原图 ' + page;
                    photos.append(link);
                }
                body.append(photos);
                const pending = sheet.questions.filter(question => question.review);
                if (pending.length) {
                    const details = document.createElement('details');
                    const summary = document.createElement('summary');
                    summary.textContent = pending.length + ' 题待核原卷';
                    const list = document.createElement('ul');
                    for (const question of pending) {
                        const row = document.createElement('li');
                        row.textContent = question.number + ' · ' + question.review;
                        list.append(row);
                    }
                    const tip = document.createElement('p');
                    tip.textContent = '缺页或看不清时，把补拍页和原页一起发送，可重新生成完整草稿。';
                    details.append(summary, list, tip);
                    body.append(details);
                }
            }
        }
        preview();
        edit.onclick = () => {
            const editor = document.createElement('div');
            editor.className = 'ai-proposal-editor';
            const editHeading = document.createElement('h3');
            editHeading.textContent = '修改解析';
            editor.append(editHeading);
            function field(label, el) {
                const row = document.createElement('label');
                row.textContent = label;
                row.append(el);
                editor.append(row);
                return el;
            }
            const heading = field('笔记标题', document.createElement('input'));
            heading.maxLength = 200;
            heading.value = p.title || '';
            const fields = document.createElement('div');
            fields.className = 'draft-fields';
            const exam = p.studySheet ? JSON.parse(p.studySheet) : null;
            let selected = 0, picker, text;
            if (exam) {
                if (exam.questions.length > 1) {
                    picker = field('选择题目', document.createElement('select'));
                    exam.questions.forEach((q, i) => picker.add(new Option(q.number + ' · ' + q.topic, String(i))));
                }
                editor.append(fields);
                const show = () => {
                    QuestionFields.render(fields, exam.questions[selected]);
                    card.dispatchEvent(new Event('draft-editing'));
                };
                if (picker) picker.onchange = () => {
                    exam.questions[selected] = QuestionFields.read(fields);
                    selected = picker.selectedIndex;
                    show();
                };
                show();
            } else if (p.body != null) {
                text = field('解析正文', document.createElement('textarea'));
                text.rows = 7;
                text.maxLength = 200000;
                text.value = p.body;
            }
            const status = document.createElement('p');
            status.setAttribute('role', 'alert');
            const keep = button('保留修改'), cancel = button('取消');
            const bar = document.createElement('div');
            bar.className = 'ai-proposal-actions';
            bar.append(keep, cancel);
            editor.append(status, bar);
            card.replaceChildren(editor);
            function close() {
                preview();
                renderCard();
                card.dispatchEvent(new Event('draft-closed'));
                edit.focus();
            }
            cancel.onclick = close;
            keep.onclick = () => {
                const name = heading.value.trim();
                if (!name && (p.title || p.action === 'create' || exam)) {
                    status.textContent = '请填写笔记标题。'; heading.focus(); return;
                }
                if (text && !text.value.trim()) {
                    status.textContent = '请填写解析正文。'; text.focus(); return;
                }
                if (exam) {
                    exam.questions[selected] = QuestionFields.read(fields);
                    const invalid = exam.questions.findIndex(q => QuestionFields.error(q));
                    if (invalid >= 0) {
                        selected = invalid;
                        if (picker) picker.selectedIndex = invalid;
                        QuestionFields.render(fields, exam.questions[selected]);
                        card.dispatchEvent(new Event('draft-editing'));
                        status.textContent = QuestionFields.error(exam.questions[selected]);
                        return;
                    }
                    exam.title = name;
                    p.studySheet = JSON.stringify(exam);
                    p.body = exam.questions.map(q => [q.number + ' · ' + q.topic, q.stem, ...q.steps, q.answer, q.review].filter(Boolean).join('\n')).join('\n\n');
                } else if (text) p.body = text.value.trim();
                p.title = name || null;
                p.revised = true;
                kept();
                close();
            };
            card.dispatchEvent(new Event('draft-editing'));
            heading.focus();
        };
        return {card, write, ignore, edit, category};
    }

    if (document.body.dataset.practice === 'ai') {
        setAssistantImage(portrait, lookImage(currentLook, '-still'));
        panel.querySelector('.ai-title').textContent = '笔记助手 · 演示模式';
        document.addEventListener('guide-proposal', event => {
            const {card, write, ignore} = proposalControls(event.detail);
            write.dataset.guideWrite = '';
            ignore.dataset.guideIgnore = '';
            panel.querySelector('.ai-msgs').append(card);
        });
        return;
    }
    const nameButton = document.createElement('button');
    nameButton.type = 'button';
    nameButton.className = 'ai-title ai-rename';
    nameButton.title = '修改助手名字';
    panel.querySelector('.ai-title').replaceWith(nameButton);
    function renderName() {
        const name = AssistantName.get();
        nameButton.textContent = name || 'AI 助手';
        nameButton.setAttribute('aria-label', nameButton.textContent + '，修改名字');
        if (name) fab.setAttribute('aria-label', '和' + name + '聊聊');
    }
    renderName();
    nameButton.onclick = async () => {
        if (await AssistantName.ask()) renderName();
    };
    const credit = document.createElement('a');
    credit.className = 'ai-whale-credit';
    credit.target = '_blank';
    credit.rel = 'noopener';
    const panelPortrait = portrait.cloneNode();
    credit.append(panelPortrait);
    panel.querySelector('.ai-title').before(credit);

    const picker = document.getElementById('assistant-looks');
    const pickerCredit = picker?.querySelector('a');
    const createLookOptions = (groupName) => {
        const options = document.createElement('div');
        options.className = 'assistant-look-options';
        for (const look of looks) {
            const label = document.createElement('label');
            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = groupName;
            radio.value = look.id;
            radio.checked = look.id === currentLook.id;
            const tile = document.createElement('span');
            tile.className = 'assistant-look-tile';
            const thumb = document.createElement('img');
            thumb.alt = '';
            thumb.width = thumb.height = 80;
            thumb.loading = 'lazy';
            setAssistantImage(thumb, lookImage(look));
            tile.append(thumb, look.id + ' ' + look.name);
            label.append(radio, tile);
            options.append(label);
        }
        options.addEventListener('change', e => {
            if (e.target.name !== groupName) return;
            currentLook = findLook(e.target.value);
            writeRaw(LOOK_KEY, currentLook.id);
            renderLook();
        });
        return options;
    };
    if (picker) {
        pickerCredit.before(createLookOptions('assistant-look'));
        picker.hidden = false;
    }
    const addLookSettings = box => {
        box.classList.add('float-menu-assistant');
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', '助手设置');
        const field = document.createElement('fieldset');
        const legend = document.createElement('legend');
        legend.textContent = '助手外观';
        field.append(legend, createLookOptions('assistant-menu-look'));
        box.append(field);
    };

    function renderLook() {
        const still = reducedMotion.matches || navigator.connection?.saveData;
        setAssistantImage(portrait, fab.hidden ? null : lookImage(currentLook, still ? '-still' : '-idle'));
        if (!panel.hidden) setAssistantImage(panelPortrait, lookImage(currentLook));
        credit.href = whaleArt + 'credits.html' + artVersion + '#' + currentLook.id;
        credit.title = currentLook.name + ' · ' + currentLook.author + ' · 素材署名';
        credit.setAttribute('aria-label', credit.title);
        document.querySelectorAll('.assistant-look-options input[value="' + currentLook.id + '"]')
            .forEach(radio => { radio.checked = true; });
        if (picker) {
            pickerCredit.href = credit.href;
            pickerCredit.textContent = currentLook.author + ' · 素材署名';
        }
    }

    reducedMotion.addEventListener('change', renderLook);
    navigator.connection?.addEventListener?.('change', renderLook);
    window.addEventListener('storage', e => {
        if (e.key !== LOOK_KEY && e.key !== null) return;
        currentLook = findLook(readRaw(LOOK_KEY));
        renderLook();
    });
    window.addEventListener('pageshow', e => {
        if (!e.persisted) return;
        currentLook = findLook(readRaw(LOOK_KEY));
        renderLook();
    });

    const lightbox = document.createElement('div');
    lightbox.className = 'ai-lightbox';
    lightbox.hidden = true;
    lightbox.innerHTML = '<img alt="">';
    document.body.appendChild(lightbox);
    const lightboxImg = lightbox.querySelector('img');
    const preview = (src) => {
        if (!src) return;
        lightboxImg.src = src;
        lightbox.hidden = false;
    };
    lightbox.addEventListener('click', () => {
        lightbox.hidden = true;
        lightboxImg.src = '';
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !lightbox.hidden) lightbox.hidden = true;
    });

    const side = panel.querySelector('.ai-side');
    const chatList = panel.querySelector('.ai-chatlist');
    const search = panel.querySelector('.ai-search');
    const msgs = panel.querySelector('.ai-msgs');
    const input = panel.querySelector('.ai-compose textarea');
    const sendBtn = panel.querySelector('.ai-send');
    const closeBtn = panel.querySelector('.ai-x');
    const bar = panel.querySelector('.ai-bar');
    const keyBox = panel.querySelector('.ai-keybox');
    const keyInput = keyBox.querySelector('input');
    const freeHelp = keyBox.querySelector('.ai-free-help');
    const helpForm = freeHelp.querySelector('form');
    const helpQuery = helpForm.querySelector('textarea');
    helpQuery.onkeydown = e => {
        if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
            e.preventDefault();
            helpForm.requestSubmit();
        }
    };
    helpForm.onsubmit = async e => {
        e.preventDefault();
        const output = freeHelp.querySelector('[role=status]');
        const submit = helpForm.querySelector('button');
        if (submit.disabled || !helpQuery.value.trim()) return;
        submit.disabled = true;
        try {
            const response = await fetch(App.root+'/api/agent/help', {
                method:'POST', cache:'no-store', mode:'same-origin', redirect:'error',
                headers:{'Content-Type':'text/plain;charset=UTF-8','X-CSRF-TOKEN':App.csrf()},
                body:helpQuery.value.trim()
            });
            if (!response.ok) throw new Error();
            renderReply(output,(await response.json()).reply);
            output.scrollTop=0;
        } catch { output.textContent='暂时无法查询，请稍后重试。'; }
        finally { submit.disabled=false; }
    };
    const keyTip = keyBox.querySelector('.ai-keytip');
    const keyStatus = keyBox.querySelector('.ai-key-status');
    const keyClear = keyBox.querySelector('.ai-keyclear');
    const ctxEl = panel.querySelector('.ai-ctx');
    const ctxLabel = ctxEl.querySelector('.ai-ctx-label');
    const ctxTitle = ctxEl.querySelector('.ai-ctx-title');
    const ctxChoose = panel.querySelector('.ai-ctx-choose');
    const ctxRemove = ctxEl.querySelector('.ai-ctx-x');
    const ctxRestore = ctxEl.querySelector('.ai-ctx-restore');
    const referencePicker = panel.querySelector('#ai-reference-picker');
    const referenceQuery = referencePicker.querySelector('input');
    const referenceResults = referencePicker.querySelector('.picker-list');
    const referenceStatus = referencePicker.querySelector('[role=status]');
    const usageEl = panel.querySelector('.ai-usage');
    const modelSel = panel.querySelector('.ai-model');
    const hintEl = panel.querySelector('.ai-hint');
    const attach = panel.querySelector('.ai-attach');
    const quoteBar = panel.querySelector('.ai-quotebar');
    const quoteTextEl = panel.querySelector('.ai-quote-text');
    const downBtn = panel.querySelector('.ai-down');

    let sending = false;
    let sideOpen = !window.matchMedia('(max-width: 560px)').matches;
    let files = [];
    let pendingImages = [];
    let ctl = null;
    let reqId = 0;
    let lastPick = '';
    let lastPickAt = 0;
    let keyOpen = false;
    let quote = null;

    // 点按钮会把选区清掉，所以先在 selectionchange 里记一份
    document.addEventListener('selectionchange', () => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) return;
        const text = sel.toString().trim();
        if (!text || text.length > 800) return;
        const node = sel.anchorNode;
        const el = node && (node.nodeType === 1 ? node : node.parentElement);
        if (!el || !el.closest('.doc-wrap')) return;
        lastPick = text;
        lastPickAt = Date.now();
    });

    const cancelRequest = () => {
        voice?.reset();
        if (ctl) ctl.abort();
        ctl = null;
        reqId++;
        setSending(false);
    };

    const photoEndpoint = App.root + '/api/agent/photo';
    function stopPhoto(c) {
        const task = c.photoTask;
        if (!task) return;
        delete c.photoTask;
        saveChats();
        const id = task.jobId || task.requestId;
        fetch(photoEndpoint + '/' + encodeURIComponent(id), {
            method:'DELETE', headers:{'X-CSRF-TOKEN':App.csrf()}, keepalive:true
        }).catch(() => {});
    }

    const holder = document.querySelector('[data-note-slug]');
    const currentPage = holder ? {
        slug: holder.dataset.noteSlug,
        title: holder.dataset.noteTitle || holder.dataset.noteSlug,
    } : null;
    let selectedReference = currentPage;

    function ordinal(question) {
        const parts = [...question.matchAll(/第([一二两三四五六七八九十百零〇\d]+)(?:篇|条|个笔记|个结果)/g)];
        if (parts.length !== 1 || /第.+[和与、到至].{0,4}[篇条]/.test(question)) return null;
        const digits = parts[0][1].replace(/两/g,'二').replace(/〇/g,'零');
        if (/^\d+$/.test(digits)) return Number(digits);
        let value = 0, unit = 0;
        for (const ch of digits) {
            if (ch === '十' || ch === '百') {
                value += (unit || 1) * (ch === '百' ? 100 : 10);
                unit = 0;
            } else unit = '零一二三四五六七八九'.indexOf(ch);
        }
        return value + unit;
    }

    function directoryContext(text) {
        const q = text.replace(/\s/g, '');
        const last = chat.messages.at(-1);
        if (last?.role === 'assistant' && last.directoryNext?.length &&
            /^(?:请)?(?:继续(?:总结|概括|读|下一批)?|下一批|接着讲)[吧。！!？?]*$/.test(q)) {
            return {scope:'selection:batch', ids:last.directoryNext};
        }
        const position = ordinal(q);
        const wantsResults = /(?:搜索|检索|查询)(?:的)?结果|(?:搜索?|查|检索)(?:出来|到)的|刚才搜的/.test(q)
            && !/联网|网上|网页|搜索引擎|如何搜索|怎么搜索|知识广场|算法|数据库查询|搜索结果页/.test(q);
        const panel = document.querySelector('.note-semantic-results');
        const search = wantsResults && (panel || document.querySelector('#note-query'))
            && /刚才|刚刚|当前|这[些次几]|帮我|总结|概括|笔记|第|讲|列出|有哪些|多少篇|几篇/.test(q);
        const prior = chat.messages.findLast(m => m.role === 'assistant' && (Array.isArray(m.directoryIds)
            || (Array.isArray(m.sources) && m.sources.some(s => notePath.test(s.path || '')))));
        const previous = !/当前页|当前目录|这个目录|这个分类|这里的|重新搜|全部笔记/.test(q)
            && (position !== null || /(?:刚才|上一轮|上次|上面|之前|你列出|你列的).{0,10}(?:篇|条|笔记|清单|列表)|^(?:这些笔记|这几篇|那几篇|它们分别|每篇分别)/.test(q));
        if ((search || (previous && prior?.directoryIds?.length)) &&
            !/创建|新建|删除|重命名|移到|移动到|写入|保存为|做成笔记|出题|考考我|联网查/.test(q)) {
            const ids = search ? (panel ? Array.from(panel.querySelectorAll('.note-semantic-hit'), el => el.dataset.noteId)
                    : App.noteSearchIds?.() ?? null) : prior.directoryIds;
            // Select before any filtering. A missing item must never shift the next result into its place.
            if (ids && position !== null && ids.length) {
                return {scope:'selection:ordinal', ids:position > 0 && position <= ids.length ? [ids[position - 1]] : []};
            }
            return {scope:search ? 'selection:search' : 'selection:previous',
                ids:ids && ids.length > 500 ? ids.slice(0, 501) : ids};
        }
        const shelf = document.querySelector('body.notes-index .with-tree[data-area]');
        if (!shelf) return null;
        const {chatView, chatCategory, chatRate, chatTag, area} = shelf.dataset;
        const scope = chatView ? 'view:' + chatView : chatCategory ? 'category:' + chatCategory : 'kind:' + area;
        return {scope, rate:chatRate || null, tag:chatTag || null};
    }

    /* ---------- 窗口拖动 / 缩放 ---------- */
    const narrow = window.matchMedia('(max-width: 560px)');

    const clampGeo = (g) => {
        const w = Math.min(g.w, window.innerWidth - 16);
        const h = Math.min(g.h, window.innerHeight - 16);
        const x = Math.min(Math.max(8, g.x), Math.max(8, window.innerWidth - w - 8));
        const y = Math.min(Math.max(8, g.y), Math.max(8, window.innerHeight - h - 8));
        return { x, y, w, h };
    };

    const geo = () => {
        const r = panel.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height };
    };

    // 手机输入法会同时缩小和平移可视区域。固定定位坐标仍相对布局视口。
    let keyboardRaised = false;
    function fitKeyboard() {
        if (panel.hidden || !narrow.matches) return;
        const view = window.visualViewport;
        const raised = view && view.scale === 1 && innerHeight - view.height > 72;
        keyboardRaised = raised;
        panel.style.top = raised ? (view.offsetTop + 6) + 'px' : '';
        panel.style.height = raised ? (view.height - 12) + 'px' : '';
        panel.style.bottom = raised ? 'auto' : '';
    }
    window.visualViewport?.addEventListener('resize', fitKeyboard);
    window.visualViewport?.addEventListener('scroll', fitKeyboard);

    const applyGeo = () => {
        if (narrow.matches) {
            panel.style.left = '';
            panel.style.top = '';
            panel.style.width = '';
            panel.style.height = '';
            panel.style.right = '';
            panel.style.bottom = '';
            fitKeyboard();
            return;
        }
        const g = loadJson(GEO);
        if (!g) {
            panel.style.left = '';
            panel.style.top = '';
            panel.style.width = '';
            panel.style.height = '';
            panel.style.right = '';
            panel.style.bottom = '';
            return;
        }
        const c = clampGeo(g);
        panel.style.left = c.x + 'px';
        panel.style.top = c.y + 'px';
        panel.style.width = c.w + 'px';
        panel.style.height = c.h + 'px';
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
    };

    const detach = () => {
        const r = panel.getBoundingClientRect();
        panel.style.left = r.left + 'px';
        panel.style.top = r.top + 'px';
        panel.style.width = r.width + 'px';
        panel.style.height = r.height + 'px';
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
        return r;
    };

    const startDrag = (e) => {
        if (narrow.matches || e.button !== 0 || e.target.closest('a, button, select, input')) return;
        e.preventDefault();
        const r = detach();
        const start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top };
        bar.setPointerCapture(e.pointerId);
        const move = (ev) => {
            const x = Math.min(Math.max(0, start.left + ev.clientX - start.x), window.innerWidth - 80);
            const y = Math.min(Math.max(0, start.top + ev.clientY - start.y), window.innerHeight - 40);
            panel.style.left = x + 'px';
            panel.style.top = y + 'px';
        };
        const up = () => {
            bar.removeEventListener('pointermove', move);
            bar.removeEventListener('pointerup', up);
            const g = geo();
            saveJson(GEO, { x: g.x, y: g.y, w: g.w, h: g.h });
        };
        bar.addEventListener('pointermove', move);
        bar.addEventListener('pointerup', up);
    };

    const startResize = (e, dir) => {
        if (narrow.matches || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const r = detach();
        const start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, w: r.width, h: r.height };
        const minW = 480;
        const minH = 320;
        e.target.setPointerCapture(e.pointerId);
        const move = (ev) => {
            const dx = ev.clientX - start.x;
            const dy = ev.clientY - start.y;
            let left = start.left;
            let top = start.top;
            let w = start.w;
            let h = start.h;
            if (dir.includes('e')) w = Math.max(minW, start.w + dx);
            if (dir.includes('s')) h = Math.max(minH, start.h + dy);
            if (dir.includes('w')) {
                w = Math.max(minW, start.w - dx);
                left = start.left + (start.w - w);
            }
            if (dir.includes('n')) {
                h = Math.max(minH, start.h - dy);
                top = start.top + (start.h - h);
            }
            left = Math.max(0, left);
            top = Math.max(0, top);
            w = Math.min(w, window.innerWidth - left);
            h = Math.min(h, window.innerHeight - top);
            panel.style.left = left + 'px';
            panel.style.top = top + 'px';
            panel.style.width = w + 'px';
            panel.style.height = h + 'px';
        };
        const up = () => {
            e.target.removeEventListener('pointermove', move);
            e.target.removeEventListener('pointerup', up);
            const g = geo();
            saveJson(GEO, { x: g.x, y: g.y, w: g.w, h: g.h });
        };
        e.target.addEventListener('pointermove', move);
        e.target.addEventListener('pointerup', up);
    };

    bar.addEventListener('pointerdown', startDrag);
    panel.querySelectorAll('.ai-handle').forEach((h) => {
        h.addEventListener('pointerdown', (e) => startResize(e, h.dataset.dir));
    });

    // 两个内部隔板各自调整一边，外框与移动端抽屉保持原样。
    const main = panel.querySelector('.ai-main');
    const transcript = panel.querySelector('.ai-transcript');
    const splitKey = () => 'agent-splits:' + user + (narrow.matches ? ':mobile' : ':desktop');
    let sizes = loadJson(splitKey()) || {};
    let naturalHeight = 0;
    const sideGrip = panel.querySelector('.ai-side-grip');
    const inputGrip = panel.querySelector('.ai-input-grip');
    const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
    function range(grip, min, max, value) {
        const size = clamp(Math.round(value), min, max);
        grip.setAttribute('aria-valuemin', min);
        grip.setAttribute('aria-valuemax', max);
        grip.setAttribute('aria-valuenow', size);
        return size;
    }
    function fitSplits() {
        if (panel.hidden || panel.classList.contains('need-key')) return;
        const width = main.parentElement.clientWidth;
        const maxSide = Math.max(138, width - (narrow.matches ? 54 : 318));
        const sideWidth = range(sideGrip, 138, maxSide, sizes.side || (narrow.matches ? 220 : 190));
        side.style.width = sideWidth + 'px';
        // 语音、附件或密钥面板展开时，优先给消息和操作按钮留位置。
        const room = input.offsetHeight + transcript.offsetHeight - Math.max(0, main.scrollHeight - main.clientHeight);
        const maxHeight = Math.max(42, Math.min(room - 88, Math.floor(main.clientHeight * .58)));
        input.style.height = range(inputGrip, 42, maxHeight, sizes.input || naturalHeight || 62) + 'px';
    }
    function bindGrip(grip, prop, target, horizontal) {
        const coordinate = e => horizontal ? e.clientX : -e.clientY;
        const measure = () => horizontal ? target.offsetWidth : target.offsetHeight;
        const resize = value => {
            sizes[prop] = clamp(value, Number(grip.getAttribute('aria-valuemin')), Number(grip.getAttribute('aria-valuemax')));
            fitSplits();
        };
        const save = () => saveJson(splitKey(), sizes);
        const reset = () => {
            delete sizes[prop];
            save();
            autoGrow();
        };
        grip.addEventListener('dblclick', reset);
        grip.addEventListener('keydown', e => {
            const less = horizontal ? 'ArrowLeft' : 'ArrowDown';
            const more = horizontal ? 'ArrowRight' : 'ArrowUp';
            if (e.key === 'Enter') { e.preventDefault(); reset(); return; }
            if (![less,more,'Home','End'].includes(e.key)) return;
            e.preventDefault();
            resize(e.key === 'Home' ? 0 : e.key === 'End' ? Infinity : measure() + (e.key === less ? -12 : 12));
            save();
        });
        grip.addEventListener('pointerdown', e => {
            if (e.button !== 0 || !e.isPrimary) return;
            e.preventDefault();
            const origin = coordinate(e), size = measure();
            grip.setPointerCapture(e.pointerId);
            const move = ev => {
                if (ev.pointerId === e.pointerId) resize(size + coordinate(ev) - origin);
            };
            grip.addEventListener('pointermove', move);
            grip.addEventListener('lostpointercapture', () => {
                grip.removeEventListener('pointermove', move);
                save();
            }, {once:true});
        });
    }
    bindGrip(sideGrip, 'side', side, true);
    bindGrip(inputGrip, 'input', input, false);
    if (window.ResizeObserver) {
        const resizeParts = new ResizeObserver(fitSplits);
        [main.parentElement, transcript, input, keyBox].forEach(el => resizeParts.observe(el));
    } else {
        window.addEventListener('resize', fitSplits);
    }

    /* ---------- 侧栏 / 会话列表 ---------- */
    const applySide = () => {
        if (narrow.matches) {
            panel.classList.toggle('side-open', sideOpen);
            panel.classList.remove('side-collapsed');
        } else {
            panel.classList.remove('side-open');
            panel.classList.toggle('side-collapsed', !sideOpen);
        }
    };

    const fmtTokens = (n) => {
        if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace('.0', '') + 'M';
        if (n >= 1000) return (n / 1000).toFixed(1).replace('.0', '') + 'k';
        return String(n);
    };

    const fmtCost = (model, usage) => {
        const m = MODELS[model] || MODELS['deepseek-flash'];
        let cost = (usage.billedPrompt ?? usage.prompt ?? 0) * m.inPrice
            + (usage.billedCompletion ?? usage.completion ?? 0) * m.outPrice;
        // These tokens are already in the totals. Adjust only the price difference.
        for (const [part, rate] of [[usage.flashReview, MODELS['deepseek-flash']],
                                    [usage.proReview, MODELS['deepseek-v4-pro']]]) {
            if (part) cost += (part.prompt || 0) * (rate.inPrice - m.inPrice)
                + (part.completion || 0) * (rate.outPrice - m.outPrice);
        }
        return '$' + (cost / 1_000_000).toFixed(4);
    };

    const renderUsage = () => {
        const u = chat.usage;
        const limit = u?.limit || 1_000_000;
        // 工具调用会重复携带历史消息。计费需要累加，窗口占用只取最后一次调用。
        const used = u?.total || (u?.prompt || 0) + (u?.completion || 0);
        const ratio = used / limit;
        const missing = !u && chat.messages.length > 0;
        const percent = ratio > 0 && ratio < .0001 ? '<0.01%' : Number((ratio * 100).toFixed(2)) + '%';
        const label = missing ? '上下文 暂无统计' :
            `上下文 ${fmtTokens(used)} / ${fmtTokens(limit)} · ${percent}`;
        const info = missing ? '这段对话暂无用量数据，收到模型统计后会更新。' :
            `最近一次模型调用占用 ${used.toLocaleString()} / ${limit.toLocaleString()} tokens（输入 ${(u?.prompt || 0).toLocaleString()}，输出 ${(u?.completion || 0).toLocaleString()}）。`;
        usageEl.querySelector('.ai-usage-label').textContent = label;
        usageEl.querySelector('.ai-price').textContent = u ? '≈' + fmtCost(u.model, u) : '';
        usageEl.title = info;
        panel.querySelector('.ai-usage-info').textContent = info;
        usageEl.style.setProperty('--used', Math.min(100, ratio * 100) + '%');
        usageEl.classList.toggle('warn', ratio >= 0.7);
        usageEl.classList.toggle('danger', ratio >= 0.9);
    };

    const sortedChats = () => chats.slice().sort((a, b) => {
        if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
        return (b.at || 0) - (a.at || 0);
    });

    const renderChatList = () => {
        const q = search.value.trim().toLowerCase();
        chatList.replaceChildren();
        sortedChats().forEach((c) => {
            const title = c.title || '新对话';
            if (q && !title.toLowerCase().includes(q)) return;
            const row = document.createElement('div');
            row.className = 'ai-chat-row' + (c.id === chat.id ? ' on' : '');
            const pick = document.createElement('button');
            pick.type = 'button';
            pick.className = 'ai-chat-pick';
            pick.textContent = title;
            pick.title = title;
            pick.addEventListener('click', async () => {
                if (c.id === chat.id) {
                    if (narrow.matches) {
                        sideOpen = false;
                        applySide();
                    }
                    return;
                }
                cancelRequest();
                chat = c;
                activeId = c.id;
                saveChats();
                await hydrate(chat);
                if (narrow.matches) {
                    sideOpen = false;
                    applySide();
                }
                renderAll();
                resumePhoto();
            });
            pick.addEventListener('dblclick', (e) => {
                e.preventDefault();
                e.stopPropagation();
                startRename(row, c);
            });

            const pin = document.createElement('button');
            pin.type = 'button';
            pin.className = 'ai-chat-pin' + (c.pinned ? ' on' : '');
            pin.setAttribute('aria-label', '置顶');
            pin.innerHTML = iconPin;
            pin.addEventListener('click', (e) => {
                e.stopPropagation();
                c.pinned = !c.pinned;
                saveChats();
                renderChatList();
            });

            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'ai-chat-del';
            del.setAttribute('aria-label', '删除对话');
            del.textContent = '×';
            del.addEventListener('click', async (e) => {
                e.stopPropagation();
                const name = c.title || '新对话';
                const ok = window.uiConfirm
                    ? await window.uiConfirm(`删除「${name}」？`, { ok: '删除' })
                    : true;
                if (!ok) return;
                stopPhoto(c);
                chats = chats.filter((x) => x.id !== c.id);
                if (!chats.length) chats.push(newChat());
                if (chat.id === c.id) {
                    cancelRequest();
                    chat = chats.find((x) => x.id !== c.id) || chats[0];
                    activeId = chat.id;
                }
                saveChats();
                remoteDelete(App.root + '/api/agent/conversations/' + encodeURIComponent(c.id)
                    + '?at=' + encodeURIComponent(Date.now())).catch(() => {});
                renderChatList();
                renderAll();
            });

            row.append(pick, pin, del);
            chatList.appendChild(row);
        });
    };

    const startRename = (row, c) => {
        const pick = row.querySelector('.ai-chat-pick');
        const edit = document.createElement('input');
        edit.className = 'ai-chat-rename';
        edit.value = c.title;
        row.replaceChild(edit, pick);
        edit.focus();
        edit.select();
        const commit = () => {
            const v = edit.value.trim();
            if (v) c.title = v.slice(0, 40);
            saveChats();
            renderChatList();
        };
        edit.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') renderChatList();
        });
        edit.addEventListener('blur', commit);
    };

    /* ---------- 消息渲染 ---------- */
    const greetText = () => (selectedReference
        ? '直接问「这个项目」或「这篇笔记」就行。我会先看选中的引用。'
        : '我是站内助手：可以解释笔记里的句子、整理成新笔记、搜以前的笔记。直接说就行。');

    const replySources = new WeakMap();
    function renderReply(el, value, final=true) {
        replySources.set(el, value);
        if (window.ChatMarkdown) return ChatMarkdown.render(el,value,final);
        const parts = document.createDocumentFragment();
        const prose = (tag, content) => {
            const part = document.createElement(tag);
            if (tag !== 'code') part.className = 'exam-text';
            part.textContent = content;
            parts.append(part);
        };
        let last = 0;
        for (const match of value.matchAll(/\x60\x60\x60[^\n\x60]*\n([\s\S]*?)\x60\x60\x60|\x60([^\n\x60]+)\x60|\*\*([^\n]+?)\*\*/g)) {
            if (match.index > last) prose('span', value.slice(last, match.index));
            prose(match[3] === undefined ? 'code' : 'strong', match[1] ?? match[2] ?? match[3]);
            last = match.index + match[0].length;
        }
        if (last < value.length) prose('span', value.slice(last));
        el.replaceChildren(parts);
        if (/[$\\]|\d\/\d/.test(value)) QuestionFields.typesetPreview(el);
    }

    const append = (cls, text, follow = true) => {
        const line = document.createElement('div');
        line.className = 'ai-row ' + cls;
        const el = document.createElement('div');
        el.className = 'ai-msg ' + cls;
        if (cls === 'assistant' && text) renderReply(el, text);
        else el.textContent = text;
        const sourceText = () => replySources.get(el) ?? el.textContent;
        const acts = document.createElement('div');
        acts.className = 'ai-acts';

        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'ai-act';
        copy.setAttribute('aria-label', '复制');
        copy.innerHTML = iconCopy;
        copy.addEventListener('click', () => {
            const fallback = () => {
                const ta = document.createElement('textarea');
                ta.value = sourceText();
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                try {
                    document.execCommand('copy');
                } catch (e) {}
                ta.remove();
            };
            if (window.isSecureContext && navigator.clipboard) {
                navigator.clipboard.writeText(sourceText()).catch(fallback);
            } else {
                fallback();
            }
            copy.innerHTML = iconCheck;
            copy.classList.add('done');
            setTimeout(() => {
                copy.innerHTML = iconCopy;
                copy.classList.remove('done');
            }, 1200);
        });

        const quoteBtn = document.createElement('button');
        quoteBtn.type = 'button';
        quoteBtn.className = 'ai-act';
        quoteBtn.setAttribute('aria-label', '引用');
        quoteBtn.innerHTML = iconQuote;
        quoteBtn.addEventListener('click', () => {
            quote = { text: sourceText().slice(0, 800) };
            renderQuote();
            input.focus();
        });

        acts.append(copy, quoteBtn);
        line.append(el, acts);
        msgs.appendChild(line);
        if (follow) msgs.scrollTop = msgs.scrollHeight;
        return el;
    };

    // Older local conversations may contain the entire search candidate set.
    function citedSources(message) {
        if (!Array.isArray(message.sources)) return [];
        const prose = String(message.content || '').replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g, ' ');
        const ids = new Set();
        for (const m of prose.matchAll(/\[([1-9]\d{0,5})\](?!\()/g)) {
            if (!m.index || !'!\\'.includes(prose[m.index - 1])) ids.add(m[1]);
        }
        return message.sources.filter(s => ids.has(String(s.id)) || (s.path && s.title &&
            (message.directoryIds ? prose.includes(s.title) : prose.includes('《' + s.title + '》'))));
    }

    function appendSources(bubble, sources) {
        if (!Array.isArray(sources) || !sources.length) return;
        const section = document.createElement('details');
        section.className = 'ai-web-sources';
        const summary = document.createElement('summary');
        summary.textContent = (sources.some(source => source.path) ? '参考来源' : '网页来源') + '（' + sources.length + '）';
        section.append(summary);
        for (const source of sources) {
            const note = notePath.test(source.path || '');
            if (!note && !/^https?:\/\//i.test(source.url || '')) continue;
            const link = document.createElement('a');
            link.href = note ? App.root + source.path : source.url;
            if (note && locator.test(source.anchor || '')) link.hash = 'ai-ref-' + source.anchor;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = '[' + source.id + '] ' + source.title;
            section.append(link);
        }
        section.open = sources.some(source => source.path && (bubble.textContent || '').includes('[' + source.id + ']'));
        bubble.after(section);
    }

    const greeting = () => {
        if (chat.messages.length) return;
        const el = document.createElement('div');
        el.className = 'ai-msg ai-greeting';
        el.textContent = greetText();
        msgs.appendChild(el);
    };

    const renderUserContent = (content, reference) => {
        if (reference?.title) {
            const label = document.createElement('div');
            label.className = 'ai-quote-msg ai-context-msg';
            label.textContent = '引用 · ' + reference.title;
            msgs.appendChild(label);
        }
        if (Array.isArray(content)) {
            const quotes = content.filter((b) => b.type === 'quote');
            if (quotes.length) {
                const q = document.createElement('div');
                q.className = 'ai-quote-msg';
                q.textContent = quotes.map((b) => b.text).join('\n');
                msgs.appendChild(q);
            }
        }
        const text = textOf(content);
        if (text) append('user', text);
        if (!Array.isArray(content)) return;
        const fs = content.filter((b) => b.type === 'file');
        if (fs.length) {
            const box = document.createElement('div');
            box.className = 'ai-msg user ai-files';
            fs.forEach((b) => {
                const chip = document.createElement('span');
                chip.className = 'ai-file-chip';
                const name = document.createElement('b');
                name.textContent = b.name;
                chip.appendChild(name);
                box.appendChild(chip);
            });
            msgs.appendChild(box);
        }
        const pics = content.filter((b) => b.type === 'image' && imageUrl(b));
        if (!pics.length) return;
        const box = document.createElement('div');
        box.className = 'ai-msg user ai-pics';
        pics.forEach((b) => {
            const img = document.createElement('img');
            img.src = imageUrl(b);
            img.alt = '';
            img.addEventListener('click', () => preview(imageUrl(b)));
            box.appendChild(img);
        });
        msgs.appendChild(box);
    };

    const renderProposal = (p) => {
        const ownerChat = chat;
        const {card, write, ignore, edit, category} = proposalControls(p, saveChats);
        const setDisabled = (disabled) => {
            write.disabled = edit.disabled = ignore.disabled = disabled;
            if (category) category.disabled = disabled;
        };
        write.addEventListener('click', async () => {
            setDisabled(true);
            try {
                const patch = !p.revised ? null : {title:p.title, body:p.studySheet ? null : p.body,
                    sheet:p.studySheet ? JSON.parse(p.studySheet) : null};
                const res = await post(App.root + '/api/agent/apply', {id:p.id, edit:patch, category:category?.value});
                const data = await res.json().catch(() => null);
                if (!res.ok || !data || !data.ok) {
                    append('error', (data && data.error) || '写入失败');
                    setDisabled(false);
                    return;
                }
                if (data.slug && data.url) document.dispatchEvent(new CustomEvent('note-saved', {detail:{slug:data.slug}}));
                card.replaceChildren();
                const link = document.createElement('a');
                link.href = data.url;
                link.textContent = '查看笔记 →';
                link.className = 'action-link';
                const saved = document.createElement('strong');
                saved.textContent = p.title || data.slug;
                card.classList.add('ai-saved-note');
                card.append(saved, link);
                if (data.categoryName) {
                    const filed = document.createElement('span');
                    filed.className = 'muted';
                    filed.textContent = '已保存到「' + data.categoryName + '」';
                    card.append(filed);
                }
                ownerChat.pending = ownerChat.pending.filter((x) => x.id !== p.id);
                saveChats();
            } catch (e) {
                append('error', '写入失败');
                setDisabled(false);
            }
        });
        ignore.addEventListener('click', () => {
            card.remove();
            ownerChat.pending = ownerChat.pending.filter((x) => x.id !== p.id);
            saveChats();
        });

        msgs.appendChild(card);
    };

    const renderRegen = () => {
        const last = chat.messages[chat.messages.length - 1];
        if (!last || sending) return;
        if (chat.photoTask) {
            const resume = document.createElement('button');
            resume.type = 'button';
            resume.className = 'btn-quiet ai-regen';
            resume.textContent = '继续识别';
            resume.onclick = resumePhoto;
            const stop = document.createElement('button');
            stop.type = 'button';
            stop.className = 'btn-quiet ai-regen';
            stop.textContent = '停止识别';
            stop.onclick = () => { stopPhoto(chat); renderRegen(); };
            msgs.append(resume, stop);
            return;
        }
        if (last.role !== 'assistant' && last.role !== 'user') return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ai-regen';
        btn.textContent = '重新生成';
        btn.addEventListener('click', regen);
        msgs.appendChild(btn);
    };

    const renderAll = () => {
        msgs.replaceChildren();
        quote = null;
        renderQuote();
        autoGrow();
        chat.messages.forEach((m) => {
            if (m.role === 'user') {
                renderUserContent(m.content, m.reference);
            } else if (m.role === 'assistant') {
                appendSources(append('assistant', m.content || ''), citedSources(m));
            }
        });
        chat.pending.forEach(renderProposal);
        greeting();
        renderRegen();
        renderUsage();
        renderChatList();
        renderAttach();
        msgs.scrollTop = msgs.scrollHeight;
        updateDown();
    };

    /* ---------- 附件 ---------- */
    const renderAttach = () => {
        attach.replaceChildren();
        const items = [];
        pendingImages.forEach((b) => items.push({ kind: 'image', block: b }));
        files.forEach((f) => items.push({ kind: 'file', file: f }));
        attach.hidden = !items.length;
        items.forEach((item) => {
            const box = document.createElement('div');
            box.className = 'ai-thumb' + (item.kind === 'file' ? ' ai-thumb-file' : '');
            if (item.kind === 'image') {
                const img = document.createElement('img');
                img.src = imageUrl(item.block);
                img.alt = '';
                img.addEventListener('click', () => preview(imageUrl(item.block)));
                box.appendChild(img);
            } else {
                const name = document.createElement('span');
                name.className = 'ai-file-name';
                name.textContent = item.file.name;
                box.appendChild(name);
            }
            const del = document.createElement('button');
            del.type = 'button';
            del.textContent = '×';
            del.setAttribute('aria-label', '移除');
            del.addEventListener('click', async () => {
                if (item.kind === 'image') {
                    pendingImages = pendingImages.filter((x) => x !== item.block);
                } else {
                    files = files.filter((x) => x !== item.file);
                }
                renderAttach();
            });
            box.appendChild(del);
            attach.appendChild(box);
        });
    };

    const renderQuote = () => {
        if (!quote) {
            quoteBar.hidden = true;
            quoteTextEl.textContent = '';
            return;
        }
        quoteBar.hidden = false;
        quoteTextEl.textContent = quote.text.length > 160 ? quote.text.slice(0, 160) + '…' : quote.text;
    };

    quoteBar.querySelector('.ai-quote-x').addEventListener('click', () => {
        quote = null;
        renderQuote();
    });

    const autoGrow = () => {
        if (!sizes.input) {
            input.style.height = 'auto';
            naturalHeight = Math.min(input.scrollHeight, 200);
        }
        fitSplits();
    };

    input.addEventListener('input', autoGrow);

    const shrinkImage = (file) => new Promise((resolve) => {
        const img = new Image();
        const src = URL.createObjectURL(file);
        img.onload = () => {
            // 保留整页试卷中上下标、根号与几何图标注的笔画。
            const max = 2304;
            const scale = Math.min(1, max / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const g = canvas.getContext('2d');
            g.fillStyle = '#fff';
            g.fillRect(0, 0, canvas.width, canvas.height);
            g.drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(src);
            resolve(canvas.toDataURL('image/jpeg', 0.89));
        };
        img.onerror = () => {
            URL.revokeObjectURL(src);
            resolve(null);
        };
        img.src = src;
    });

    let attachmentsReady = Promise.resolve();
    let preparing = 0;
    const queueFiles = (list) => {
        const target = chat;
        preparing++;
        if (!sending) {
            sendBtn.disabled = true;
            sendBtn.textContent = '读取中…';
        }
        attachmentsReady = attachmentsReady.then(async () => {
            if (list.filter(f => f.type.startsWith('image/')).length + pendingImages.length > 6) {
                throw new Error('一次最多发送 6 张照片，请分批选择。');
            }
            for (const file of list) {
                if (chat !== target) return;
                if (file.type.startsWith('image/')) {
                    const url = await shrinkImage(file);
                    if (!url) throw new Error('图片无法读取，请使用 JPG、PNG 或 WebP 照片。');
                    const block = await putImage(url);
                    if (chat !== target) return;
                    pendingImages.push(block);
                    renderAttach();
                } else {
                    await uploadFile(file);
                }
            }
        }).catch(e => append('error', e.message || '读取附件失败')).finally(() => {
            preparing--;
            if (!preparing) {
                sendBtn.disabled = false;
                if (!sending) sendBtn.textContent = '发送';
            }
        });
    };

    input.addEventListener('paste', (e) => {
        const items = e.clipboardData ? Array.from(e.clipboardData.items) : [];
        const list = items
            .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
            .map((i) => i.getAsFile())
            .filter(Boolean);
        if (!list.length) return;
        e.preventDefault();
        queueFiles(list);
    });

    const uploadFile = async (file) => {
        const body = new FormData();
        body.append('file', file);
        const send = () => fetch('/app/api/agent/extract', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'X-CSRF-TOKEN': App.csrf() },
            body,
        });
        let res = await send();
        if (res.status === 403) {
            await App.refreshCsrf();
            res = await send();
        }
        if (!res.ok) {
            const data = await res.json().catch(() => null);
            append('error', (data && data.error) || '读取文件失败');
            return;
        }
        const data = await res.json();
        files.push({ name: file.name, text: data.text || '' });
        renderAttach();
    };

    for (const button of panel.querySelectorAll('[data-picker]')) {
        const pickerInput = panel.querySelector('.ai-' + button.dataset.picker + '-input');
        button.addEventListener('click', () => pickerInput.click());
        pickerInput.addEventListener('change', () => {
            if (pickerInput.files.length) queueFiles(Array.from(pickerInput.files));
            pickerInput.value = '';
        });
    }

    /* ---------- 发送 / 停止 / 重试 ---------- */
    const voice = user !== 'guide-demo' && window.NoteVoice ? window.NoteVoice({
        panel, input, sendBtn, autoGrow, user,
        busy: () => sending || preparing || !!chat.photoTask,
        lastReply: () => {
            const last = chat.messages.at(-1);
            return last?.role === 'assistant' && typeof last.content === 'string' ? last.content : '';
        }
    }) : null;

    const post = async (url, body, headers) => {
        const call = () => fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: Object.assign(
                { 'content-type': 'application/json', 'X-CSRF-TOKEN': App.csrf() },
                headers || {},
            ),
            body: JSON.stringify(body),
        });
        let res = await call();
        if (res.status === 403) {
            await App.refreshCsrf();
            res = await call();
        }
        return res;
    };

    let remoteSyncing = false;
    let remoteSyncTimer;
    const remoteHeaders = () => ({
        'X-Agent-Account': encodeURIComponent(user),
        'X-CSRF-TOKEN': App.csrf(),
    });
    const remoteGet = async (url) => {
        const response = await fetch(url, {
            credentials: 'same-origin',
            headers: remoteHeaders(),
            cache: 'no-store',
        });
        if (!response.ok) throw new Error('会话同步暂不可用');
        return response.json();
    };
    const remoteDelete = async (url) => {
        const call = () => fetch(url, {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: remoteHeaders(),
        });
        let response = await call();
        if (response.status === 403) {
            await App.refreshCsrf();
            response = await call();
        }
        if (!response.ok) throw new Error('删除会话同步失败');
    };
    const serverMessage = (message) => {
        const metadata = message.metadata && typeof message.metadata === 'object' ? message.metadata : {};
        const local = {
            id: message.clientId,
            role: message.role,
            content: message.content || '',
        };
        if (metadata.reference) local.reference = metadata.reference;
        if (Array.isArray(metadata.sources)) local.sources = metadata.sources;
        if (Array.isArray(metadata.directoryNext)) local.directoryNext = metadata.directoryNext;
        if (Array.isArray(metadata.directoryIds)) local.directoryIds = metadata.directoryIds;
        return local;
    };
    const mergeServerConversation = (local, remote) => {
        const localById = new Map((local?.messages || []).filter(m => m?.id).map(m => [m.id, m]));
        const merged = [];
        for (const message of remote.messages || []) {
            const current = localById.get(message.clientId);
            merged.push(current || serverMessage(message));
            localById.delete(message.clientId);
        }
        // Messages are append-only. Keep local-only messages after the server
        // sequence so an offline send is not lost during a later pull.
        merged.push(...localById.values());
        const result = local || newChat();
        result.messages = merged.slice(-2000);
        const localAt = local?.at || 0;
        if (!local || (remote.at || 0) >= localAt) {
            result.title = remote.title || '';
            result.pinned = !!remote.pinned;
            result.at = Math.max(localAt, remote.at || 0, remote.updatedAt || 0);
        } else {
            result.at = Math.max(localAt, remote.updatedAt || 0);
        }
        return result;
    };
    const syncOneConversation = async (conversation) => {
        const response = await post(
            App.root + '/api/agent/conversations/' + encodeURIComponent(conversation.id) + '/sync',
            syncSnapshot(conversation),
            {'X-Agent-Account': encodeURIComponent(user)}
        );
        if (!response.ok) throw new Error('会话同步暂不可用');
        return response.json();
    };
    // A new browser creates a local empty chat so the panel can render before
    // the first message is sent. Do not upload that placeholder or let it hide
    // the real history pulled from another device.
    const hasLocalConversationData = (conversation) => {
        if (!conversation) return false;
        if (String(conversation.title || '').trim() || conversation.pinned || Number(conversation.at) > 0) {
            return true;
        }
        if (Array.isArray(conversation.highlights) && conversation.highlights.length) return true;
        return Array.isArray(conversation.messages)
            && conversation.messages.some(message => message
                && (message.role === 'user' || message.role === 'assistant'));
    };
    const hasRemoteConversationData = (conversation) => {
        if (!conversation || conversation.deleted) return false;
        return Number(conversation.messageCount) > 0
            || String(conversation.title || '').trim().length > 0
            || !!conversation.pinned;
    };
    const syncRemoteChats = async () => {
        if (remoteSyncing) return;
        remoteSyncing = true;
        try {
            const listing = await remoteGet(App.root + '/api/agent/conversations');
            const remoteMap = new Map((Array.isArray(listing) ? listing : [])
                .map(row => [row.clientId, row]));
            let changed = false;
            // A first visit on a new device starts with one empty local chat.
            // If the account already has history, discard only that untouched
            // placeholder before the merge. Real empty chats with a title or a
            // pin are retained.
            if ([...remoteMap.values()].some(hasRemoteConversationData)) {
                const withoutPlaceholder = chats.filter(conversation => hasLocalConversationData(conversation));
                if (withoutPlaceholder.length !== chats.length) {
                    chats = withoutPlaceholder;
                    changed = true;
                }
            }
            const localMap = new Map(chats.map(c => [c.id, c]));
            // Migrate existing local text history once, and send only local
            // conversations that contain newer messages or metadata.
            for (const local of [...chats]) {
                if (!hasLocalConversationData(local)) continue;
                const remote = remoteMap.get(local.id);
                if (remote?.deleted) {
                    chats = chats.filter(c => c.id !== local.id);
                    localMap.delete(local.id);
                    changed = true;
                    continue;
                }
                if (!remote || (local.at || 0) > (remote.at || 0)
                        || local.messages.length > (remote.messageCount || 0)) {
                    const saved = await syncOneConversation(local);
                    remoteMap.set(local.id, saved);
                }
            }
            for (const [id, remote] of remoteMap) {
                if (remote.deleted) continue;
                if (!hasRemoteConversationData(remote)) continue;
                let local = localMap.get(id);
                if (!local) {
                    const detail = await remoteGet(App.root + '/api/agent/conversations/' + encodeURIComponent(id));
                    local = mergeServerConversation(null, detail);
                    chats.push(local);
                    localMap.set(id, local);
                    changed = true;
                    continue;
                }
                if ((remote.messageCount || 0) > local.messages.length
                        || (remote.at || 0) > (local.at || 0)) {
                    const detail = await remoteGet(App.root + '/api/agent/conversations/' + encodeURIComponent(id));
                    mergeServerConversation(local, detail);
                    changed = true;
                }
            }
            if (!chats.length) {
                chats.push(newChat());
                changed = true;
            }
            const active = chats.find(c => c.id === activeId);
            if (active) chat = active;
            else {
                chat = chats[0];
                activeId = chat.id;
                changed = true;
            }
            if (changed) {
                saveJson(CHATS, chats);
                writeRaw(ACTIVE, chat.id);
                if (!panel.hidden) renderAll();
            }
        } catch (e) {
            // Local history remains available when the server or network is
            // unavailable. A later save/open retries the sync.
        } finally {
            remoteSyncing = false;
        }
    };
    scheduleRemoteSync = () => {
        if (remoteSyncing) return;
        clearTimeout(remoteSyncTimer);
        remoteSyncTimer = setTimeout(() => syncRemoteChats(), 700);
    };

    const thinking = () => {
        const el = document.createElement('div');
        el.className = 'ai-msg ai-thinking';
        el.innerHTML = '<span></span><span></span><span></span><b>正在等待回复…</b><small role="timer">0 秒</small>';
        msgs.appendChild(el);
        msgs.scrollTop = msgs.scrollHeight;
        return el;
    };

    const setSending = (v) => {
        sending = v;
        voice?.sending(v);
        sendBtn.textContent = v ? '停止' : '发送';
        sendBtn.classList.toggle('stopping', v);
        if (v) downBtn.hidden = true;
    };

    async function readReply(response, update) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        try {
            while (true) {
                const {value, done} = await reader.read();
                buffer += decoder.decode(value, {stream: !done});
                let newline;
                while ((newline = buffer.indexOf('\n')) !== -1) {
                    const frame = JSON.parse(buffer.slice(0, newline));
                    buffer = buffer.slice(newline + 1);
                    if (frame.type === 'done') return frame.value;
                    if (frame.type === 'error') throw new Error(frame.value);
                    update(frame.type, frame.value);
                }
                if (done) throw new Error('回复中断，请重新生成。');
            }
        } finally {
            reader.releaseLock();
        }
    }

    const runRequest = async (spoken = false) => {
        const target = chat;
        const my = ++reqId;
        setSending(true);
        msgs.querySelectorAll('.ai-regen').forEach((el) => el.remove());
        const think = thinking();
        const stage = think.querySelector('b'), timer = think.querySelector('small');
        const started = performance.now();
        const clock = setInterval(() => {
            if (think.isConnected) timer.textContent = Math.floor((performance.now() - started) / 1000) + ' 秒';
        }, 1000);
        let photoProgress;
        let bubble;
        let partial = '', lastRender = -Infinity;
        const update = (type, value) => {
            if (my !== reqId || chat !== target) return;
            const follow = msgs.scrollHeight - msgs.clientHeight - msgs.scrollTop < 64;
            if (type === 'status') {
                if (photoProgress) photoProgress.setStage(value);
                else stage.textContent = value;
                if (!think.isConnected) msgs.append(think);
            } else if (type === 'delta' && value) {
                if (!photoProgress) think.remove();
                bubble ??= append('assistant', '', false);
                partial += value;
                if (performance.now() - lastRender >= (partial.length > 12000 ? 250 : 75)) {
                    renderReply(bubble,partial,false);
                    lastRender = performance.now();
                }
            }
            if (follow) msgs.scrollTop = msgs.scrollHeight;
        };
        ctl = new AbortController();
        try {
            const signal = ctl.signal;
            await hydrate(target);
            if (my !== reqId || chat !== target) return;
            signal.throwIfAborted();
            const history = chatRequest(target);
            const messages = history.messages;
            const lastMessage = target.messages.at(-1);
            const latest = messages.at(-1).content;
            const photo = !!target.photoTask || Array.isArray(latest) && latest.some(part => part.type === 'image_url');
            const headers = {
                'content-type':'application/json', 'X-CSRF-TOKEN':App.csrf(), ...await AgentKey.headers()
            };
            const payload = {...history, assistantName:AssistantName.get(),
                contextSlug:(lastMessage.reference === undefined ? selectedReference : lastMessage.reference)?.slug ?? null,
                model:modelSel.value};
            // Regeneration uses the shelf at send time. An explicit note takes priority.
            if (!photo && !payload.contextSlug && lastMessage.directory) payload.directory = lastMessage.directory;
            const previous = target.messages.at(-2);
            if (!photo && !payload.contextSlug && previous?.role === 'assistant'
                    && Array.isArray(previous.sources) && !previous.directoryIds) {
                // Only the previous answer of this chat. No quotes, titles or foreign links.
                const refs = citedSources(previous).filter(s => notePath.test(s.path || ''));
                const order = s => String(previous.content).indexOf('[' + s.id + ']');
                const hints = refs.filter(s => order(s) >= 0).sort((a, b) => order(a) - order(b))
                    .slice(0, 6).map(s => notePath.exec(s.path)[1]);
                if (hints.length) payload.priorNotes = hints;
            }
            if (spoken) payload.voice = true;
            let data;
            if (photo) {
                const task = target.photoTask ??= {requestId:App.photoRequestId(), startedAt:Date.now(), contextSlug:payload.contextSlug};
                saveChats();
                payload.contextSlug = task.contextSlug;
                photoProgress = App.waitProgress(task.jobId ? '正在恢复识别进度…' : '正在提交图片…',
                    '题目较多或较复杂时会等久一点。可以点「停止」结束识别。', task.startedAt);
                clearInterval(clock);
                think.classList.replace('ai-thinking', 'ai-photo-wait');
                think.replaceChildren(photoProgress.element);
                msgs.scrollTop = msgs.scrollHeight;
                data = await App.photoJob({url:photoEndpoint, headers, payload, task, signal, save:saveChats,
                    stage:value => update('status', value), partial:value => {
                        if (value.length > partial.length) update('delta', value.slice(partial.length));
                    }});
            } else {
                stage.textContent = '正在等待模型回复…';
                const res = await fetch(App.root + '/api/agent/chat/stream', {
                    method:'POST', credentials:'same-origin',
                    headers: {
                        ...headers,
                        'Accept': 'application/x-ndjson',
                        'Cache-Control': 'no-cache',
                    },
                    body:JSON.stringify(payload), signal
                });
                if (res.ok) data = await readReply(res, update);
                else {
                    const error = await res.json().catch(() => ({}));
                    throw new Error(error.message || error.error || '请求失败');
                }
            }
            if (my !== reqId || chat !== target) return;
            if (!data || data.error) {
                throw new Error((data && data.error) || '请求失败');
            }
            if (photo) delete target.photoTask;
            const reply = (data && data.reply) || '';
            if (!reply.trim() && !data.proposals?.length) {
                throw new Error('本次没有收到回答，请点「重新生成」或换个说法。');
            }
            target.messages.push({ role: 'assistant', content: reply, sources: data.sources,
                directoryNext:data.directoryNext,
                directoryIds:lastMessage.directory?.scope === 'selection:ordinal' ? null : data.directoryIds });
            const follow = msgs.scrollHeight - msgs.clientHeight - msgs.scrollTop < 64;
            if (bubble) renderReply(bubble, reply);
            else if (reply) bubble = append('assistant', reply);
            if (bubble) appendSources(bubble, data.sources);
            if (follow) msgs.scrollTop = msgs.scrollHeight;
            if (spoken && reply && !signal.aborted) voice?.answer(reply);
            ((data && data.proposals) || []).forEach((p) => {
                if (!target.pending.some((x) => x.id === p.id)) target.pending.push(p);
                renderProposal(p);
            });
            if (data.engine !== 'local') target.usage = null;
            if (data.usage?.prompt_tokens != null) {
                target.usage = {
                    prompt: data.usage.prompt_tokens,
                    completion: data.usage.completion_tokens || 0,
                    billedPrompt: data.billedPrompt,
                    billedCompletion: data.billedCompletion,
                    proReview: data.proReview,
                    flashReview: data.flashReview,
                    total: data.usage.total_tokens,
                    limit: data.contextLimit || 1_000_000,
                    model: data.model,
                };
            }
            renderUsage();
            saveChats();
        } catch (e) {
            if (my === reqId && chat === target) {
                if (target.photoTask && e.paused) bubble?.remove();
                if (target.photoTask && !e.paused && e.name !== 'AbortError') {
                    delete target.photoTask;
                    saveChats();
                }
                if (bubble && partial) renderReply(bubble,partial);
                if (partial.trim() && !target.photoTask && e.name !== 'AbortError') {
                    target.messages.push({role:'assistant', content:partial});
                    saveChats();
                }
                if (e.name !== 'AbortError') append('error', e.message || '回复中断，请重新生成。');
            }
        } finally {
            clearInterval(clock);
            photoProgress?.stop();
            if (my === reqId) {
                think.remove();
                ctl = null;
                setSending(false);
                renderRegen();
                updateDown();
            }
        }
    };

    function resumePhoto() {
        if (chat.photoTask && !sending && hasKey()) runRequest();
    }

    window.addEventListener('online', () => { if (!panel.hidden) resumePhoto(); });

    const send = async () => {
        if (sending || preparing || voice?.recording()) return;
        if (chat.photoTask && hasKey()) { resumePhoto(); return; }
        if (!hasKey()) {
            renderKey();
            keyInput.focus();
            return;
        }
        const text = input.value.trim();
        if (/sk-[a-z0-9_.-]{14,}/i.test(text)) {
            append('error','消息可能包含密钥，未发送。请移除密钥，在顶部钥匙图标中配置。');
            return;
        }
        if (!text && !pendingImages.length && !files.length) return;
        const blocks = [];
        if (quote) blocks.push({ type: 'quote', text: quote.text });
        files.forEach((f) => blocks.push({ type: 'file', name: f.name, text: f.text }));
        if (text) blocks.push({ type: 'text', text });
        pendingImages.forEach((b) => blocks.push(b));
        const content = blocks.length === 1 && blocks[0].type === 'text' ? blocks[0].text : blocks;

        const spoken = voice?.consume() || false;
        input.value = '';
        quote = null;
        renderQuote();
        autoGrow();
        files = [];
        pendingImages = [];
        renderAttach();
        const greet = msgs.querySelector('.ai-greeting');
        if (greet) greet.remove();
        msgs.querySelectorAll('.ai-regen').forEach((el) => el.remove());
        const reference = selectedReference;
        chat.messages.push({ role: 'user', content, reference, directory:reference ? null : directoryContext(typeof content === 'string' ? content : '') });
        if (!chat.title) {
            chat.title = text ? text.slice(0, 24) : (blocks.find((b) => b.type === 'file') || {}).name || '图片';
        }
        renderUserContent(content, reference);
        saveChats();
        await runRequest(spoken);
    };

    const regen = async () => {
        if (sending) return;
        while (chat.messages.length && chat.messages[chat.messages.length - 1].role !== 'user') {
            chat.messages.pop();
        }
        if (!chat.messages.length) return;
        renderAll();
        await runRequest();
    };

    sendBtn.addEventListener('click', () => {
        if (sending && ctl) {
            stopPhoto(chat);
            ctl.abort();
            return;
        }
        send();
    });

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            if (!sending) send();
        }
    });

    /* ---------- 模型 ---------- */
    Object.entries(MODELS).forEach(([id, model]) => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = model.label;
        modelSel.appendChild(opt);
    });

    const applyModel = (m) => {
        modelSel.value = MODELS[m] ? m : 'deepseek-flash';
        hintEl.textContent = MODELS[modelSel.value].hint;
        writeRaw(MODEL_KEY, modelSel.value);
    };

    modelSel.addEventListener('change', () => applyModel(modelSel.value));

    /* ---------- key / 上下文 / 开关 ---------- */
    const hasKey = () => AgentKey.available();
    const keySave = keyBox.querySelector('.ai-keysave');
    let keyBusy = false;
    const keyControls = () => {
        keySave.disabled = keyBusy || !AgentKey.state?.enabled;
        keyInput.disabled = keySave.disabled;
        keyClear.disabled = keyBusy;
        keyBox.querySelector('.ai-key-dismiss').disabled = keyBusy;
    };

    const showKeyStatus = (message = '') => {
        keyStatus.hidden = !message;
        keyStatus.textContent = message;
    };

    const renderKey = () => {
        const ok = hasKey();
        const bound = AgentKey.state?.bound;
        keyBox.hidden = ok && !keyOpen;
        freeHelp.hidden = ok;
        keyTip.textContent = bound
            ? '已绑定当前账号。更换或解绑会对本站所有登录该账号的设备生效。'
            : AgentKey.legacy()
                ? '当前 Key 仅保存在本机。留空点击「绑定到账号」即可加密保存，其他设备登录后也能使用。'
                : 'Key 将加密保存在本站。同一账号在电脑和手机上都能使用。';
        if (!AgentKey.state?.enabled) keyTip.textContent = '账号绑定暂不可用，请稍后重试。';
        keySave.textContent = bound ? '更换 Key' : '绑定到账号';
        keyInput.placeholder = bound ? '输入新 Key 以替换' : AgentKey.legacy() ? '留空使用本机 Key' : '粘贴 DeepSeek API Key';
        keyClear.textContent = bound ? '解绑账号 Key' : '清除本机 Key';
        keyClear.hidden = !ok;
        keyBox.querySelector('.ai-key-dismiss').hidden = !ok;
        keyControls();
        panel.classList.toggle('need-key', !ok);
        if (!ok) {
            panel.style.height = 'auto';
        } else {
            panel.style.height = '';
            applyGeo();
        }
    };

    const renderCtx = () => {
        const active = !!selectedReference;
        ctxChoose.hidden = user === 'guide-demo';
        ctxEl.hidden = ctxChoose.hidden || (!active && !currentPage);
        ctxEl.classList.toggle('is-active', active);
        ctxLabel.hidden = ctxTitle.hidden = ctxRemove.hidden = !active;
        ctxTitle.textContent = ctxTitle.title = selectedReference?.title || '';
        const label = active ? '更换引用' : '选择引用';
        ctxChoose.querySelector('span').textContent = label;
        ctxChoose.setAttribute('aria-label', label);
        ctxRestore.hidden = active || !currentPage;
    };

    const selectReference = (reference) => {
        selectedReference = reference;
        renderCtx();
        const greeting = msgs.querySelector('.ai-greeting');
        if (greeting) greeting.textContent = greetText();
    };

    const referenceOption = (reference, label) => {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'picker-option';
        option.setAttribute('aria-pressed', String(selectedReference?.slug === reference.slug));
        const mark = document.createElement('span');
        mark.className = 'picker-mark';
        mark.setAttribute('aria-hidden', 'true');
        const title = document.createElement('span');
        title.className = 'picker-title';
        title.textContent = reference.title;
        const category = document.createElement('span');
        category.className = 'picker-count';
        category.textContent = label;
        option.append(mark, title, category);
        option.addEventListener('click', () => {
            selectReference(reference);
            referencePicker.close();
        });
        return option;
    };

    let referenceTimer;
    let referenceRequest;
    const searchReferences = (delay = 0) => {
        clearTimeout(referenceTimer);
        referenceRequest?.abort();
        const request = new AbortController();
        referenceRequest = request;
        const term = referenceQuery.value.trim();
        referenceResults.replaceChildren();
        if (currentPage) referenceResults.append(referenceOption(currentPage, '当前页'));
        referenceStatus.hidden = false;
        referenceStatus.textContent = '正在查找…';
        referenceTimer = setTimeout(async () => {
            try {
                const params = new URLSearchParams({q: term});
                const response = await fetch(App.root + '/api/agent/references?' + params, {signal: request.signal});
                if (!response.ok) throw new Error('引用列表加载失败');
                const entries = (await response.json()).filter(row => row.slug !== currentPage?.slug);
                if (request.signal.aborted) return;
                referenceResults.append(...entries.map(row => referenceOption(row, row.label)));
                referenceStatus.hidden = entries.length > 0;
                referenceStatus.textContent = term ? '没有找到其他匹配项' : '暂无其他可引用的笔记或项目';
            } catch {
                if (!request.signal.aborted) referenceStatus.textContent = '暂时无法加载引用，请稍后重试';
            }
        }, delay);
    };

    ctxChoose.addEventListener('click', () => {
        referenceQuery.value = '';
        referencePicker.showModal();
        referenceQuery.focus();
        searchReferences();
    });
    ctxRemove.addEventListener('click', () => {
        selectReference(null);
        ctxChoose.focus();
    });
    ctxRestore.addEventListener('click', () => {
        selectReference(currentPage);
        ctxChoose.focus();
    });
    referenceQuery.addEventListener('input', () => searchReferences(160));
    referencePicker.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            referencePicker.close();
        }
    });
    referencePicker.addEventListener('close', () => {
        if (referencePicker.open) return;
        clearTimeout(referenceTimer);
        referenceRequest?.abort();
        if (!panel.hidden) ctxChoose.focus();
    });
    referencePicker.addEventListener('click', (event) => {
        if (event.target !== referencePicker) return;
        const {left, right, top, bottom} = referencePicker.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right ||
            event.clientY < top || event.clientY > bottom) referencePicker.close();
    });

    const updateDown = () => {
        const gap = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight;
        downBtn.hidden = gap < 120 || sending;
    };

    msgs.addEventListener('scroll', updateDown);
    downBtn.addEventListener('click', () => {
        msgs.scrollTo({ top: msgs.scrollHeight, behavior: 'smooth' });
    });

    // 优先交给系统关闭请求，输入法先收起，面板关闭不留下额外历史记录。
    let chatWatcher;
    let backEntry = false;
    function watchBack() {
        if (!narrow.matches || panel.hidden || chatWatcher || backEntry) return;
        if (window.CloseWatcher) {
            chatWatcher = new CloseWatcher();
            chatWatcher.addEventListener('close', () => {
                chatWatcher = null;
                // 部分安卓输入法收起和系统关闭请求同帧到达，resize 还没派发。
                if (narrow.matches && keyboardRaised) {
                    if (panel.contains(document.activeElement)) document.activeElement.blur();
                    fitKeyboard();
                    watchBack();
                    return;
                }
                close();
            });
        } else {
            history.pushState({ ...history.state, assistantPanel: true }, '');
            backEntry = true;
        }
    }
    window.addEventListener('popstate', () => {
        if (!backEntry) return;
        backEntry = false;
        close();
    });

    const open = async () => {
        if (!await AssistantName.open()) return;
        renderName();
        await refreshKey();
        await syncRemoteChats();
        panel.hidden = false;
        watchBack();
        fab.setAttribute('aria-expanded', 'true');
        renderLook();
        applyGeo();
        applySide();
        renderKey();
        await hydrate(chat);
        if (panel.hidden) return;
        if (!sending) renderAll();
        resumePhoto();
        if (!hasKey()) {
            keyInput.focus();
        } else if (!input.value) {
            if (lastPick && Date.now() - lastPickAt < 15000) {
                input.value = lastPick.split('\n').map((l) => '> ' + l).join('\n') + '\n\n';
                lastPick = '';
            }
            input.focus();
        }
        msgs.scrollTop = msgs.scrollHeight;
    };

    const close = () => {
        chatWatcher?.destroy();
        chatWatcher = null;
        if (backEntry) {
            backEntry = false;
            if (history.state?.assistantPanel) history.back();
        }
        voice?.reset();
        keyInput.value = '';
        keyOpen = false;
        showBubbles(false);
        if (referencePicker.open) referencePicker.close();
        panel.hidden = true;
        fab.setAttribute('aria-expanded', 'false');
    };

    async function refreshKey() {
        if (keyBusy) return;
        try {
            await AgentKey.refresh();
            showKeyStatus();
        } catch (e) {
            showKeyStatus(e.message);
        }
        renderKey();
    }
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && !panel.hidden && !keyInput.value && !keyOpen) refreshKey();
    });

    async function changeKey(clear) {
        if (keyBusy || !AgentKey.state) return;
        const value = keyInput.value.trim();
        if (!clear && !value && !AgentKey.legacy()) {
            showKeyStatus('请先输入 Key。');
            keyInput.focus();
            return;
        }
        keyBusy = true;
        keyControls();
        try {
            if (AgentKey.state.bound) {
                const action = clear ? '解绑' : '更换';
                if (!await window.uiConfirm(action + '后，所有设备都将停止使用原 Key。确认' + action + '？', {ok:action})) return;
            }
            if (clear) await AgentKey.clear();
            else await AgentKey.bind(value);
            keyInput.value = '';
            keyOpen = false;
            showKeyStatus();
            if (hasKey()) {
                resumePhoto();
                input.focus();
            }
        } catch (e) {
            try { await AgentKey.refresh(); } catch { /* 保留原始错误提示 */ }
            keyOpen = true;
            showKeyStatus(e.message);
        } finally {
            keyBusy = false;
            renderKey();
            if (!hasKey()) keyInput.focus();
        }
    }
    keyBox.querySelector('.ai-key-dismiss').addEventListener('click', () => {
        keyOpen = false;
        keyInput.value = '';
        showKeyStatus();
        renderKey();
        input.focus();
    });
    keySave.addEventListener('click', () => changeKey(false));
    keyClear.addEventListener('click', () => changeKey(true));
    panel.querySelector('.ai-key').addEventListener('click', async (e) => {
        e.stopPropagation();
        if (keyBusy) return;
        keyOpen = keyBox.hidden;
        keyInput.value = '';
        await refreshKey();
        if (!keyBox.hidden) keyInput.focus();
    });

    panel.querySelector('.ai-side-toggle').addEventListener('click', (e) => {
        e.stopPropagation();
        sideOpen = !sideOpen;
        applySide();
    });

    panel.querySelector('.ai-new').addEventListener('click', () => {
        if (!chat.messages.length) return;
        cancelRequest();
        chat = newChat();
        chats.push(chat);
        activeId = chat.id;
        saveChats();
        if (narrow.matches) {
            sideOpen = false;
            applySide();
        }
        renderAll();
        input.focus();
    });

    search.addEventListener('input', renderChatList);
    closeBtn.addEventListener('click', close);

    applyModel(readRaw(MODEL_KEY) || 'deepseek-flash');
    renderCtx();
    applySide();
    // 打开面板时 open() 会载入本机会话和图片，阅读笔记时无需提前渲染聊天记录。
    narrow.addEventListener('change', () => {
        watchBack();
        sideOpen = !narrow.matches;
        sizes = loadJson(splitKey()) || {};
        applySide();
        autoGrow();
        applyGeo();
    });
    window.addEventListener('resize', () => {
        if (!panel.hidden && !narrow.matches) {
            const c = clampGeo(geo());
            panel.style.left = c.x + 'px';
            panel.style.top = c.y + 'px';
            panel.style.width = c.w + 'px';
            panel.style.height = c.h + 'px';
        }
    });

    if (window.Float) {
        window.Float.attach(fab, 'assistant', open, addLookSettings);
    }
    document.addEventListener('float-change', e => {
        if (e.detail.id !== 'assistant') return;
        if (e.detail.hidden && !panel.hidden) close();
        renderLook();
    });
    renderLook();
    fab.addEventListener('click', () => {
        if (panel.hidden) open();
        else close();
    });
    const entry = new URL(location.href);
    if (entry.searchParams.get('assistant') === 'open') {
        entry.searchParams.delete('assistant');
        history.replaceState(history.state, '', entry);
        open();
    }
})();
