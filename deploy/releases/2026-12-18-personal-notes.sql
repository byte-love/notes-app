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
               and sort_order = 10 and content not like '笔记助手按指定篇目查找原文%') then
        raise exception '更新日志位置已占用';
    end if;
end $$;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-18', '1.13.3', '笔记助手事实核验', '修复与优化',
       '笔记助手按指定篇目查找原文，支持跨篇比较和按引用顺序追问，区分笔记记录与推测。打开参考来源时可定位到能唯一匹配的正文段落。', 10
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-18' and version = '1.13.3' and sort_order = 10
);
commit;
