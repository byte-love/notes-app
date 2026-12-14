-- 正式站启用知识广场，不展示仅供测试的练习样品。
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-08', '1.11.1', '知识广场分类', '体验与排版',
       '知识广场可按领域和二级分类浏览公开资料。计算机与技术新增前端、后端、测试、运维、AI 和小程序等入口。笔记助手收录试卷或解题时显示建议主题，保存前可以调整个人分类。', 0
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-08' and version = '1.11.1' and sort_order = 0
);
