begin;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.13.2', '笔记助手跨设备使用', '修复与优化',
       '助手能按上次列出的顺序定位笔记，也能按搜索结果逐篇概括。目录里没找到匹配内容时会简短提示，扩大搜索前会先询问。', 8
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-17' and version = '1.13.2' and sort_order = 8
);
commit;
