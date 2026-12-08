(() => {
    const papers = [
        { id: "a", title: "期中模拟卷 A" },
        { id: "b", title: "期中模拟卷 B" }
    ];
    const topics = [
        { id: "linear", title: "一次函数" },
        { id: "fractions", title: "分数运算" },
        { id: "equations", title: "一元一次方程" }
    ];
    const questions = [
        { id: "a-1", paper: "a", number: 1, topic: "linear", title: "读出斜率",
            stem: "已知 y = 2x + 1，求这个一次函数的斜率。",
            values: ["2"], explanation: "斜率是 2。一次函数 y = kx + b 中，x 的系数 k 就是斜率。" },
        { id: "a-2", paper: "a", number: 2, topic: "linear", title: "求函数值",
            stem: "已知 y = 2x + 1，求 x = 3 时 y 的值。",
            values: ["7"], explanation: "y = 7。把 x = 3 代入原式，得到 2 × 3 + 1 = 7。" },
        { id: "a-3", paper: "a", number: 3, topic: "fractions", title: "异分母分数相加",
            stem: "计算 ½ + ⅓，把结果写成最简分数。",
            values: ["5/6", "⅚"], explanation: "答案是 5/6。先把两个分数通分成 3/6 和 2/6，再将分子相加。" },
        { id: "b-1", paper: "b", number: 1, topic: "linear", title: "辨认负斜率",
            stem: "直线 y = −3x + 4 的斜率是多少？",
            values: ["-3"], explanation: "斜率是 −3。保留 x 的系数前面的负号。" },
        { id: "b-2", paper: "b", number: 2, suggestedTopic: "equations", title: "解一元一次方程",
            stem: "解方程 3x − 2 = 10，填写 x 的值。",
            values: ["4"], explanation: "x = 4。等式两边先加 2，得到 3x = 12，再同时除以 3。" }
    ];
    const domains = [
        { id: "", title: "全部" },
        { id: "education", title: "学科教育" },
        { id: "tech", title: "计算机与技术" },
        { id: "law", title: "法律" },
        { id: "skills", title: "职业技能" }
    ];
    const catalog = [
        { title: "数学 · 期中模拟卷 A", domain: "education", subject: "数学", format: "试卷", tags: ["初中", "一次函数", "分数运算"],
            summary: "3 道题，涵盖斜率、函数值和分数通分。", excerpt: questions[0].stem, paper: "a" },
        { title: "数学 · 期中模拟卷 B", domain: "education", subject: "数学", format: "试卷", tags: ["初中", "一次函数"],
            summary: "2 道题，涵盖负斜率与一元一次方程。", excerpt: questions[3].stem, paper: "b" },
        { title: "语文 · 记叙文阅读练习", domain: "education", subject: "语文", format: "练习", tags: ["初中", "阅读理解"],
            summary: "根据人物的动作和对话，推断人物的感受。", excerpt: "读完开头与结尾后，找一处前后呼应的细节，解释它如何体现人物的变化。" },
        { title: "英语 · 校园活动阅读卷", domain: "education", subject: "英语", format: "试卷", tags: ["初中", "阅读理解"],
            summary: "围绕一则校园开放日通知，练习定位时间和活动安排。", excerpt: "The school library opens at 9 a.m. Families can join a reading workshop after the tour." },
        { title: "Java 基础面试题", domain: "tech", subject: "后端开发", format: "面试题", tags: ["Java", "多线程"],
            summary: "按数据结构和并发整理的后端面试题。", excerpt: "如果某个对象被多线程共享，哪些操作需要考虑线程安全？" },
        { title: "数据库索引学习笔记", domain: "tech", subject: "数据库", format: "笔记", tags: ["MySQL", "索引"],
            summary: "用一条查询练习读执行计划，理解联合索引。", excerpt: "先比较带索引和无索引时扫描的行数，再看具体的访问类型。" },
        { title: "劳动合同案例解读", domain: "law", subject: "劳动法", format: "案例", tags: ["劳动合同", "案例研读"],
            summary: "用虚构案例练习整理合同条款和时间线。", excerpt: "先列出签约时间、争议条款与双方陈述，再标出资料中需要核实的事实。" },
        { title: "产品设计 · 访谈提纲", domain: "skills", subject: "产品设计", format: "模板", tags: ["用户研究"],
            summary: "用于整理访谈目标、开放式问题与观察记录。", excerpt: "请回想你最近一次做这件事的过程。你从哪里开始？哪一步花的时间最多？" }
    ];

    const $ = (id) => document.getElementById(id);
    const params = new URLSearchParams(location.search);
    const preview = document.querySelector(".learning-preview");
    const showingCatalog = preview.dataset.page === "explore";
    const byTopic = params.get("mode") === "topic";
    const storageKey = "byte-love-learning-preview-v1";
    function practiceUrl({ topicMode = false, collection, question } = {}) {
        const query = new URLSearchParams();
        if (topicMode) query.set("mode", "topic");
        if (collection) query.set(topicMode ? "topic" : "paper", collection);
        if (question) query.set("q", question);
        const suffix = query.toString();
        return preview.dataset.practiceUrl + (suffix ? "?" + suffix : "");
    }

    function readProgress() {
        try {
            const saved = JSON.parse(localStorage.getItem(storageKey));
            if (saved?.questions && typeof saved.questions === "object") return saved;
        } catch {
            // The current practice still works when storage is unavailable.
        }
        return { questions: {}, confirmed: false };
    }

    function initPractice() {
        const progress = readProgress();
        const persist = () => {
            try {
                localStorage.setItem(storageKey, JSON.stringify(progress));
            } catch {
                // Keep the answer available on the current page.
            }
        };
        const belongsTo = (question, id) => byTopic
            ? (question.topic || (progress.confirmed ? question.suggestedTopic : null)) === id
            : question.paper === id;
        const collections = byTopic ? topics : papers;
        const requestedId = params.get(byTopic ? "topic" : "paper");
        const collection = collections.find((item) => item.id === requestedId
            && questions.some((question) => belongsTo(question, item.id))) || collections[0];
        let currentQuestion;
        const input = $("sample-answer");

        $("paper-tab").setAttribute("aria-current", byTopic ? "false" : "page");
        $("topic-tab").setAttribute("aria-current", byTopic ? "page" : "false");
        $("source-heading").textContent = byTopic ? "选择知识点" : "选择试卷";
        $("source-description").textContent = byTopic ? "汇集不同试卷里的同类原题。" : "按原卷的题号顺序练习。";

        function render() {
            const matching = questions.filter((question) => belongsTo(question, collection.id));
            currentQuestion = matching.find((question) => question.id === params.get("q")) || matching[0];
            const record = progress.questions[currentQuestion.id] || {};
            const done = matching.filter((question) => progress.questions[question.id]?.solved).length;
            $("exercise-progress").textContent = `已答对 ${done} / ${matching.length} 题`;
            $("practice-progress").max = matching.length;
            $("practice-progress").value = done;
            const paper = papers.find((item) => item.id === currentQuestion.paper);
            $("question-source").textContent = `${paper.title} · 第 ${currentQuestion.number} 题`;
            $("exercise-title").textContent = currentQuestion.title;
            $("question-stem").textContent = currentQuestion.stem;
            $("answer-explanation").textContent = currentQuestion.explanation;
            input.value = record.draft || "";

            $("source-list").replaceChildren(...collections.filter((item) =>
                questions.some((question) => belongsTo(question, item.id))).map((item) => {
                const link = document.createElement("a");
                link.className = "source-option";
                link.href = practiceUrl({ topicMode: byTopic, collection: item.id });
                if (item.id === collection.id) link.setAttribute("aria-current", "page");
                const count = document.createElement("span");
                count.textContent = `${questions.filter((question) => belongsTo(question, item.id)).length} 题`;
                link.append(item.title, count);
                return link;
            }));
            $("question-nav").replaceChildren(...matching.map((question, index) => {
                const link = document.createElement("a");
                link.href = practiceUrl({ topicMode: byTopic, collection: collection.id, question: question.id });
                link.textContent = index + 1;
                const correct = Boolean(progress.questions[question.id]?.solved);
                link.dataset.correct = correct;
                link.setAttribute("aria-label", `第 ${index + 1} 题${correct ? "，已答对" : ""}`);
                if (question === currentQuestion) link.setAttribute("aria-current", "page");
                return link;
            }));
            const next = matching[matching.indexOf(currentQuestion) + 1];
            $("next-question").hidden = !next;
            if (next) $("next-question").href = practiceUrl({ topicMode: byTopic, collection: collection.id, question: next.id });
            const matchingTopic = currentQuestion.topic || (progress.confirmed ? currentQuestion.suggestedTopic : null);
            $("paper-tab").href = practiceUrl({ collection: paper.id, question: currentQuestion.id });
            $("topic-tab").href = matchingTopic
                ? practiceUrl({ topicMode: true, collection: matchingTopic, question: currentQuestion.id })
                : practiceUrl({ topicMode: true });
            $("confirm-topic").hidden = progress.confirmed;
            $("suggestion-status").textContent = progress.confirmed ? "已加入「一元一次方程」。可以按知识点练习。" : "样品中的归类建议";
            const feedback = $("answer-result");
            feedback.dataset.correct = record.correct === true;
            feedback.textContent = record.correct === true ? "答对了。两个入口共用这道题的作答记录。"
                : record.correct === false ? "答案还不对，可以修改后再核对。" : "";
        }

        input.addEventListener("input", () => {
            const record = progress.questions[currentQuestion.id] || {};
            progress.questions[currentQuestion.id] = { ...record, draft: input.value, correct: null };
            $("answer-result").textContent = "";
            persist();
        });
        $("answer-form").addEventListener("submit", (event) => {
            event.preventDefault();
            const normalized = input.value.trim()
                .replace(/⅚/g, "5/6")
                .normalize("NFKC").replace(/[−–]/g, "-").replace(/\s+/g, "");
            if (!normalized) {
                $("answer-result").textContent = "请先填写答案。";
                return;
            }
            const correct = currentQuestion.values.includes(normalized);
            const solved = progress.questions[currentQuestion.id]?.solved || correct;
            progress.questions[currentQuestion.id] = { draft: input.value, correct, solved };
            persist();
            render();
        });
        $("confirm-topic").addEventListener("click", () => {
            progress.confirmed = true;
            persist();
            render();
            $("topic-suggestion").querySelector("summary").focus();
        });
        render();
    }

    function initCatalog() {
        const search = $("discover-search");
        const dialog = $("catalog-detail");
        const picker = $("domain-picker");
        const bar = $("domains");
        const strip = $("domain-strip");
        const overflow = $("domain-overflow");
        const menu = $("domain-menu");
        const more = overflow.querySelector("summary");
        const pathOf = (item) => `${domains.find((domain) => domain.id === item.domain).title} / ${item.subject} · ${item.format}`;
        let domain = "";
        const buttons = domains.map((entry) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = entry.title;
            button.addEventListener("click", () => {
                domain = entry.id;
                if (menu.contains(button)) {
                    overflow.open = false;
                    more.focus();
                }
                render();
            });
            return button;
        });
        function markSelection() {
            buttons.forEach((button, index) => button.setAttribute("aria-pressed", domains[index].id === domain));
            overflow.dataset.selected = Boolean(menu.querySelector('[aria-pressed="true"]'));
        }

        function layOutDomains() {
            const focused = document.activeElement;
            const restoreFocus = picker.contains(focused);
            strip.append(...buttons);
            overflow.hidden = false;

            const style = getComputedStyle(bar);
            const inset = ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"]
                .reduce((sum, property) => sum + parseFloat(style[property]), 0);
            const gap = parseFloat(getComputedStyle(strip).columnGap);
            const available = picker.getBoundingClientRect().width - inset;
            const widths = buttons.map((button) => button.getBoundingClientRect().width);
            const fullWidth = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
            if (fullWidth > available) {
                let remaining = available - overflow.getBoundingClientRect().width - parseFloat(style.columnGap);
                let displayed = 0;
                while (displayed < widths.length && remaining >= widths[displayed]) {
                    remaining -= widths[displayed] + gap;
                    displayed += 1;
                }
                menu.replaceChildren(...buttons.slice(displayed));
            } else {
                overflow.open = false;
                overflow.hidden = true;
            }
            markSelection();
            if (!restoreFocus) return;
            if (focused === more && overflow.hidden) {
                buttons.find((button) => button.getAttribute("aria-pressed") === "true").focus();
            } else if (menu.contains(focused) && !overflow.open) {
                more.focus();
            } else {
                focused.focus();
            }
        }

        function showMaterial(item) {
            $("catalog-path").textContent = pathOf(item);
            $("catalog-title").textContent = item.title;
            $("catalog-description").textContent = item.summary;
            $("catalog-excerpt").textContent = item.excerpt;
            $("catalog-practice").hidden = !item.paper;
            if (item.paper) $("catalog-practice").href = practiceUrl({ collection: item.paper });
            dialog.showModal();
        }

        function render() {
            const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
            const shown = catalog.filter((item) => {
                const text = [item.title, pathOf(item), item.summary, ...item.tags].join(" ").toLowerCase();
                return (!domain || item.domain === domain) && terms.every((term) => text.includes(term));
            });
            $("result-heading").textContent = domain ? domains.find((entry) => entry.id === domain).title : "全部资料";
            $("result-count").textContent = `${shown.length} 份资料`;
            $("empty-catalog").hidden = shown.length !== 0;
            markSelection();
            $("catalog").replaceChildren(...shown.map((item) => {
                const card = $("catalog-card").content.firstElementChild.cloneNode(true);
                card.dataset.domain = item.domain;
                card.querySelector(".card-path").textContent = pathOf(item);
                card.querySelector("h3").textContent = item.title;
                card.querySelector(".card-description").textContent = item.summary;
                card.querySelector(".card-tags").textContent = item.tags.join(" · ");
                const open = card.querySelector("button");
                open.setAttribute("aria-label", `查看${item.title}`);
                open.addEventListener("click", () => showMaterial(item));
                return card;
            }));
        }

        search.addEventListener("input", render);
        document.addEventListener("click", (event) => {
            if (!overflow.contains(event.target)) overflow.open = false;
        });
        overflow.addEventListener("keydown", (event) => {
            if (event.key !== "Escape" || !overflow.open) return;
            event.preventDefault();
            overflow.open = false;
            more.focus();
        });
        layOutDomains();
        new ResizeObserver(layOutDomains).observe(picker);
        render();
    }

    if (showingCatalog) initCatalog();
    else initPractice();
})();
