begin;
do $$ begin
    if current_database() <> 'notes_test' then
        raise exception '此脚本仅适用于测试站';
    end if;
    if exists (select 1 from changelog_entry where released_on = date '2026-12-21'
               and (version is distinct from '1.14.0' or title is distinct from '学习计时与活跃统计')) then
        raise exception '请先核对版本';
    end if;
end $$;
insert into changelog_entry (released_on,version,title,section,content,sort_order)
select date '2026-12-21','1.14.0','学习计时与活跃统计',section,content,ord
from (values
    ('修复与优化','学习计时覆盖新版笔记目录和分类页。切到后台暂停计时，同一账号重叠的学习时段只计一次。',1),
    ('新增功能','新增账号活跃度与功能使用统计，仅站点所有者可查看。统计不保存笔记原文、聊天内容、录音或浏览路径。',2)
) as t(section,content,ord) where not exists (
    select 1 from changelog_entry where released_on=date '2026-12-21' and sort_order=ord);
commit;
