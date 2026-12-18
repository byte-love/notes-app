begin;
do $$ begin
    if current_database() <> 'notes_test' then
        raise exception '此脚本仅适用于测试站';
    end if;
    if not exists (select 1 from changelog_entry where released_on = date '2026-12-18'
                   and version = '1.13.3' and title = '笔记助手事实核验')
       or exists (select 1 from changelog_entry where released_on = date '2026-12-18'
                  and (version is distinct from '1.13.3' or title is distinct from '笔记助手事实核验')) then
        raise exception '请先核对当天版本';
    end if;
    if exists (select 1 from changelog_entry where released_on = date '2026-12-18'
               and sort_order = 11 and content not like '笔记助手核对引用原文中的适用条件%') then
        raise exception '更新日志位置已占用';
    end if;
end $$;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-18', '1.13.3', '笔记助手事实核验', '修复与优化',
       '笔记助手核对引用原文中的适用条件、数值和单位。发现回答与依据矛盾时，保留有依据的内容，并提示无法确认的部分。', 11
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-18' and version = '1.13.3' and sort_order = 11
);
commit;
