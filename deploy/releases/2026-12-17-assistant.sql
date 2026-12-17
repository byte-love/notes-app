begin;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.14.0', '助手使用指导与回答排版', '新增功能',
       '可以直接询问怎样更换密钥、开启朗读、分享或收藏笔记。尚未绑定密钥时可展开「查询站内用法」。助手根据问题选择站内帮助、查笔记、整理、练习、联网或通用回答。', 0
where not exists (select 1 from changelog_entry where version='1.14.0' and sort_order=0);
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.14.0', '助手使用指导与回答排版', '体验与排版',
       '助手回答支持标题、列表、引用、表格和代码高亮，可单独复制代码。旧会话打开时也会应用新排版。', 1
where not exists (select 1 from changelog_entry where version='1.14.0' and sort_order=1);
commit;
