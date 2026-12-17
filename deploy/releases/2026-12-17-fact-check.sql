begin;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.13.2', '笔记助手跨设备使用', '修复与优化',
       '助手会在显示简短知识回答前复核事实与适用条件。核验会增加一次模型调用和等待时间，核验失败时保留原回答。', 6
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-17' and version = '1.13.2' and sort_order = 6
);
commit;
