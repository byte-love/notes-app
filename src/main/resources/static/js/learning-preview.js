(() => {
    const domains = [
        { id: "", title: "全部" },
        { id: "education", title: "学科教育" },
        { id: "tech", title: "计算机与技术" },
        { id: "law", title: "法律" },
        { id: "skills", title: "职业技能" }
    ];
    const catalog = [
        { title: "数学 · 期中模拟卷 A", domain: "education", subject: "数学", format: "试卷", tags: ["初中", "一次函数", "分数运算"],
            summary: "3 道题，涵盖斜率、函数值和分数通分。", excerpt: "已知 y = 2x + 1，求这个一次函数的斜率。" },
        { title: "数学 · 期中模拟卷 B", domain: "education", subject: "数学", format: "试卷", tags: ["初中", "一次函数"],
            summary: "2 道题，涵盖负斜率与一元一次方程。", excerpt: "直线 y = −3x + 4 的斜率是多少？" },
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
    function initCatalog() {
        const search = $("discover-search");
        const dialog = $("catalog-detail");
        const picker = $("domain-picker");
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
        strip.append(...buttons);
        const markOverflowSelection = window.arrangePlazaDomains(picker);

        function markSelection() {
            buttons.forEach((button, index) => button.setAttribute("aria-pressed", domains[index].id === domain));
            markOverflowSelection();
        }

        function showMaterial(item) {
            $("catalog-path").textContent = pathOf(item);
            $("catalog-title").textContent = item.title;
            $("catalog-description").textContent = item.summary;
            $("catalog-excerpt").textContent = item.excerpt;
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
        render();
    }

    initCatalog();
})();
