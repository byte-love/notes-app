begin;

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-11', '1.11.3', '试卷阅读体验', '修复与优化',
       '在试卷阅读页打开大肥鱼时，输入框上方会显示当前试卷的引用。', 1
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-11'
      and content = '在试卷阅读页打开大肥鱼时，输入框上方会显示当前试卷的引用。'
);

commit;
