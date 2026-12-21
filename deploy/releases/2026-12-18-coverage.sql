begin;
do $$ begin
    if current_database() <> 'notes_test' then
        raise exception '此脚本仅适用于测试站';
    end if;
    if exists (select 1 from changelog_entry where released_on = date '2026-12-18'
               and (version <> '1.13.3' or title <> '笔记助手事实核验')) then
        raise exception '请先核对当天版本';
    end if;
    if exists (select 1 from changelog_entry where released_on = date '2026-12-18'
               and sort_order = 9 and content not like '补充笔记助手的公开技术资料%') then
        raise exception '更新日志位置已占用';
    end if;
end $$;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-18', '1.13.3', '笔记助手事实核验', '修复与优化',
       '补充笔记助手的公开技术资料，说明线程池复用、网络连接、事务隔离、锁释放与消息确认等机制的关键步骤和适用条件。', 9
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-18' and version = '1.13.3' and sort_order = 9
);
commit;
