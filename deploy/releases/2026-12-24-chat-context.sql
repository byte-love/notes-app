begin;
do $$ begin
    if current_database() <> 'notes_test' or exists (
        select 1 from changelog_entry where released_on=date '2026-12-24'
        and (version <> '1.14.2' or title <> '长对话保留早期重点'
            or (sort_order=1 and content not like '长对话保留近期原文%'))
    ) then
        raise exception '请核对测试站和当日更新记录';
    end if;
end $$;
insert into changelog_entry (released_on,version,title,section,content,sort_order)
select date '2026-12-24','1.14.2','长对话保留早期重点','修复与优化',
       '长对话保留近期原文，并参考本次对话早期提到的学习目标和偏好。新对话独立开始。',1
where not exists (select 1 from changelog_entry where released_on=date '2026-12-24' and sort_order=1);
commit;
