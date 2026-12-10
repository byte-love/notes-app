begin;

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-10', '1.11.2', '试卷题目同步', '修复与优化',
       '修改试卷题目后，阅读、自主练习和 AI 批改共用修改结果。旧版试卷笔记仍可打开和练习。', 1
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-10'
      and content = '修改试卷题目后，阅读、自主练习和 AI 批改共用修改结果。旧版试卷笔记仍可打开和练习。'
);

commit;
