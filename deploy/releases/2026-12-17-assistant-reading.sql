begin;
do $$ begin
    if current_database() <> 'notes_test' then
        raise exception '此脚本仅适用于测试站';
    end if;
end $$;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.13.2', '笔记助手跨设备使用', '修复与优化',
       '助手可分批概括目录，回复“继续”可接着读。已识别的图片文字也能用于回答。部分技术问题会参考官方文档要点，按需复核容易出错的说法。', 9
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-17' and version = '1.13.2' and sort_order = 9
);
commit;
