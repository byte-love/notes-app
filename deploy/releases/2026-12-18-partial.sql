begin;
do $$ begin
    if current_database() <> 'notes_test' then
        raise exception '此脚本仅适用于测试站';
    end if;
    if exists (select 1 from changelog_entry where released_on = date '2026-12-18'
               and (version <> '1.13.3' or title <> '笔记助手事实核验')) then
        raise exception '请先核对当天版本';
    end if;
end $$;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-18', '1.13.3', '笔记助手事实核验', '修复与优化',
       '助手会检查技术回答中可能遗漏的条件。部分修改未通过时保留已通过的修改，只重试未通过的部分。', 1
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-18' and version = '1.13.3' and sort_order = 1
);
commit;
