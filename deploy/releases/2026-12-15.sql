begin;

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-15', '1.13.0', '笔记矛盾与过时检测', e.section, e.content, e.sort_order
from (values
    (0, '新增功能', '[检查更新] 阅读笔记或项目时，可以查找相关资料并选择对照范围。逐条核对差异、查看两边原文，按需复制修改建议。不会自动改写笔记。'),
    (1, '版本说明', '[题库变更回顾] 12 月 10 日的单一题库改造已于 12 月 14 日发布。新版试卷只保存一份结构化题目，编辑、阅读、自主练习和 AI 批改共用这份数据。迁移后已移除原来的题面哈希字段，不再依靠标题和正文的 SHA-256 比对来判断题面是否失效。旧版文字试卷仍可按原格式解析。依据为代码提交 3cb9b6c 和 V40 迁移。'),
    (2, '新增功能', '[保存后核对] 在网站写完或修改笔记，保存后自动找出内容相近的旧笔记。可以先看摘录，也可以一键交给 AI 对照双方原文。查找不消耗模型额度，不会自动改写。'),
    (3, '体验与排版', '笔记卡片上的标签按名称配色，同名标签颜色一致。')
) as e(sort_order,section,content)
where not exists (
    select 1 from changelog_entry c
    where c.released_on=date '2026-12-15' and c.version='1.13.0' and c.sort_order=e.sort_order
);
update changelog_entry
set content = '笔记卡片上的标签按名称配色，同名标签颜色一致。笔记卡片不再显示来源标签，移除顶部「全部分类」入口。待核对为 0 时隐藏入口。领域导航和常用标签可分别收起，浏览器会记住你的选择。'
where released_on = date '2026-12-15' and version = '1.13.0' and sort_order = 3
  and content in ('笔记卡片上的标签按名称配色，同名标签颜色一致。',
                  '笔记卡片上的标签按名称配色，同名标签颜色一致。笔记卡片不再显示来源标签，移除顶部「全部分类」入口。待核对为 0 时隐藏入口。',
                  '笔记卡片上的标签按名称配色，同名标签颜色一致。来源篇数并入全部分类，待核对为 0 时隐藏入口。');
commit;
