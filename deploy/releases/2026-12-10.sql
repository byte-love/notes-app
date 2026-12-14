begin;

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-10', '1.11.2', '试卷题目同步', '修复与优化',
       '修改试卷题目后，阅读、自主练习和 AI 批改共用修改结果。旧版试卷笔记仍可打开和练习。', 1
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-10'
      and content = '修改试卷题目后，阅读、自主练习和 AI 批改共用修改结果。旧版试卷笔记仍可打开和练习。'
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-10', '1.11.2', '试卷题目同步', '体验与排版',
       '项目页直接按现有目录分组展示，实习项目和个人项目各自成组。', 2
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-10'
      and content = '项目页直接按现有目录分组展示，实习项目和个人项目各自成组。'
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-10', '1.11.2', '试卷题目同步', '体验与排版',
       '在笔记或项目详情打开大肥鱼时，输入框上方默认引用当前页。需要补充资料时，先查关联笔记，再查我的笔记。', 3
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-10'
      and content = '在笔记或项目详情打开大肥鱼时，输入框上方默认引用当前页。需要补充资料时，先查关联笔记，再查我的笔记。'
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-10', '1.11.2', '试卷题目同步', '体验与排版',
       '大肥鱼支持按标题搜索并更换引用的笔记或项目。每条消息保留发送时选中的引用。', 4
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-10'
      and content = '大肥鱼支持按标题搜索并更换引用的笔记或项目。每条消息保留发送时选中的引用。'
);

commit;
