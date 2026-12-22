begin;
do $$ begin
    if current_database() <> 'notes_test' or exists (
        select 1 from changelog_entry where released_on=date '2026-12-22'
        and (version <> '1.14.1' or title <> '默认打开全部笔记'
            or (sort_order=1 and content not like '登录后和点击「我的笔记」默认打开全部笔记%'))
    ) then
        raise exception '请核对测试站和当日更新记录';
    end if;
end $$;
insert into changelog_entry (released_on,version,title,section,content,sort_order)
select date '2026-12-22','1.14.1','默认打开全部笔记','修复与优化',
       '登录后和点击「我的笔记」默认打开全部笔记，快捷访问不再显示闪念，原分类和笔记保留。',1
where not exists (select 1 from changelog_entry where released_on=date '2026-12-22' and sort_order=1);
commit;
