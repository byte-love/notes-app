begin;

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-14', '1.12.0', '考考我 · 连续追问与复盘', e.section, e.content, e.sort_order
from (values
    (0, '新增功能', '[考考我] 打开自己的项目、笔记或试卷，选择想练的主题，助手会根据回答连续追问，共三轮。'),
    (1, '新增功能', '[本次复盘] 对照原回答和笔记原文，区分讲清楚的内容、遗漏和认知误区。材料不足时标为待核实。'),
    (2, '体验与排版', '[阅读] 项目步骤用序号、小标题和细线分隔，结果和项目说明改成清单。「考考我」的笔记依据和来源链接改用灰色文字和箭头。 项目与普通笔记的「编辑笔记」统一为带铅笔图标的按钮，和「考考我」等高对齐。'),
    (3, '体验与排版', '[外观] 默认蓝白配色回归，替换雾青。链接与展开文字保持中性墨色。书架可对比蓝白、墨白、杏陶、藤紫、松绿，选中「使用此配色」后保存到当前浏览器。'),
    (4, '新增功能', '[学习中心] 「知识考核」更名为「学习中心」。有原题时可自主练习或交给 AI 批改，普通笔记和项目也能用「考考我」连续追问。阅读页仍可直接开始。'),
    (5, '新增功能', '[练习范围] 自主练习和 AI 批改增加八股、算法题和项目问答。按分类或目录查找，支持搜索正文。「考考我」可从整个分类或目录选取最多 8 篇笔记，连续追问并标注依据。')
) as e(sort_order, section, content)
where not exists (
    select 1 from changelog_entry c
    where c.released_on = date '2026-12-14' and c.version = '1.12.0' and c.sort_order = e.sort_order
);

commit;
