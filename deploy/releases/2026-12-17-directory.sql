begin;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.13.2', '笔记助手跨设备使用', '新增功能',
       '助手可以按当前目录、分类和筛选条件列出笔记，逐篇概括内容并附原文链接。', 7
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-17' and version = '1.13.2' and sort_order = 7
);
commit;
