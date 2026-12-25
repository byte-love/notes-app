begin;
do $$ begin
    if current_database() <> 'notes_test' or exists (
        select 1 from changelog_entry where released_on=date '2026-12-25'
        and (version <> '1.14.3' or title <> '项目问答与资料核验'
            or (sort_order=1 and content not like '助手可查本站架构和近期更新%'))
    ) then
        raise exception '请核对测试站和当日更新记录';
    end if;
end $$;
insert into changelog_entry (released_on,version,title,section,content,sort_order)
select date '2026-12-25','1.14.3','项目问答与资料核验','修复与优化',
       '助手可查本站架构和近期更新，回答项目问题时区分历史记录和当前实现，合并重复的核验提示。',1
where not exists (select 1 from changelog_entry where released_on=date '2026-12-25' and sort_order=1);
insert into changelog_entry(released_on,version,title,section,content,sort_order)
select date '2026-12-25','1.14.3','项目问答与资料核验','修复与优化',
       '询问多个项目时，助手会分别核对所问框架的职责，区分主管分流、专家处理和工具执行，并修复核验后残留的连接标点。',2
where not exists (select 1 from changelog_entry where released_on=date '2026-12-25' and sort_order=2);
insert into changelog_entry(released_on,version,title,section,content,sort_order)
select date '2026-12-25','1.14.3','项目问答与资料核验','新增功能',
       '大肥鱼可以分工处理资料整理、复习规划、出题和检查等组合任务，简单提问仍走原流程。',3
where not exists (select 1 from changelog_entry where released_on=date '2026-12-25' and sort_order=3);
insert into changelog_entry(released_on,version,title,section,content,sort_order)
select date '2026-12-25','1.14.3','项目问答与资料核验','修复与优化',
       '助手会在核验引用后检查复习计划和答题缺项。参考来源只保留回答引用的资料，排查下载页打不开时不再自动搜索私人笔记。',4
where not exists (select 1 from changelog_entry where released_on=date '2026-12-25' and sort_order=4);
insert into glossary_term(term,sense,tip)
select 'Handoff','','智能体交接。当前智能体将会话控制权和必要上下文交给另一个智能体，由接手方继续处理。仅按意图选择处理流程，或仅调用工具，都不能证明发生了交接。'
where not exists(select 1 from glossary_term where lower(trim(term))='handoff' and sense='');
commit;
