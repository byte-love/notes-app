begin;
do $$ begin
    if current_database() <> 'notes_test' or not exists (
        select 1 from changelog_entry where released_on=date '2026-12-21'
        and version='1.14.0' and title='学习计时与活跃统计'
    ) then
        raise exception '请先核对测试站和当日更新记录';
    end if;
    if exists (select 1 from changelog_entry where released_on=date '2026-12-21'
               and sort_order in (3,4) and not (
                 (sort_order=3 and content like '在支持安装的手机浏览器中%') or
                 (sort_order=4 and content like '对比多篇指定笔记时%'))) then
        raise exception '当日序号已占用';
    end if;
end $$;
insert into changelog_entry (released_on,version,title,section,content,sort_order)
select date '2026-12-21','1.14.0','学习计时与活跃统计',section,content,ord
from (values
    ('新增功能','在支持安装的手机浏览器中，可通过菜单将 byte-love 添加到主屏幕，联网后从桌面打开「我的笔记」。',3),
    ('修复与优化','对比多篇指定笔记时，助手会在各篇原文里分别核对所问术语，减少遗漏相关原句的情况。',4)
) as t(section,content,ord) where not exists (
    select 1 from changelog_entry where released_on=date '2026-12-21' and sort_order=ord);
commit;
