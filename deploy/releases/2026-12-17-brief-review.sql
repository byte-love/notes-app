begin;
do $$ begin
    if current_database() <> 'notes_test' then
        raise exception '此脚本仅适用于测试站';
    end if;
end $$;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.13.2', '笔记助手跨设备使用', '修复与优化',
       '助手回答简短知识问题时，会保留原文中的比较条件，并减少缺少依据的补充说明。', 10
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-17' and version = '1.13.2' and sort_order = 10
);
commit;
