begin;
do $$ begin
    if current_database() <> 'notes_test' or not exists (
        select 1 from changelog_entry where released_on=date '2026-12-21'
        and version='1.14.0' and title='学习计时与活跃统计'
    ) then
        raise exception '请先核对测试站和当日更新记录';
    end if;
    if exists (select 1 from changelog_entry where released_on=date '2026-12-21'
               and sort_order=5 and content not like '手机阅读目录从底部展开%') then
        raise exception '当日序号已占用';
    end if;
end $$;
insert into changelog_entry (released_on,version,title,section,content,sort_order)
select date '2026-12-21','1.14.0','学习计时与活跃统计','修复与优化',
       '手机阅读目录从底部展开，选章节后自动收起。聊天窗口适配软键盘，支持用系统返回键关闭。助手拖动后靠边停放，滚动时避让笔记删除按钮。',5
where not exists (select 1 from changelog_entry where released_on=date '2026-12-21' and sort_order=5);
commit;
