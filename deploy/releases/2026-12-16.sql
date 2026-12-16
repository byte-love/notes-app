begin;

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '体验与排版',
       '对话模型菜单显示 DeepSeek V4.1 Flash（1214）和 V4 Pro（0813）。已选 Flash 的用户自动使用官方新版，原来的模型偏好保持不变。', 0
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 0
);

commit;
