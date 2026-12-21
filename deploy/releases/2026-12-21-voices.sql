begin;
do $$ begin
    if current_database() <> 'notes_test' or not exists (
        select 1 from changelog_entry where released_on=date '2026-12-21'
        and version='1.14.0' and title='学习计时与活跃统计'
    ) then
        raise exception '请先核对测试站和当日更新记录';
    end if;
    if exists (select 1 from changelog_entry where released_on=date '2026-12-21'
               and sort_order=6 and content not like '语音设置新增大肥鱼专属音色%') then
        raise exception '当日序号已占用';
    end if;
end $$;
insert into changelog_entry (released_on,version,title,section,content,sort_order)
select date '2026-12-21','1.14.0','学习计时与活跃统计','新增功能',
       '语音设置新增大肥鱼专属音色，可试听泡泡、小满、糯米、啵叽、海盐和小橘，也可以用它们朗读回答。原有音色保留，默认仍为四月。',6
where not exists (select 1 from changelog_entry where released_on=date '2026-12-21' and sort_order=6);
commit;
