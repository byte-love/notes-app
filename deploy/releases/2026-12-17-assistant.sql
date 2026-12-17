begin;
-- 将测试站预览条目并入当天的版本。保留现有条目的 ID 和当天较早的发布记录。
update changelog_entry
set version='1.13.2', title='笔记助手跨设备使用', sort_order=sort_order+3
where released_on=date '2026-12-17' and version='1.14.0'
  and title='助手使用指导与回答排版' and sort_order in (0,1);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.13.2', '笔记助手跨设备使用', v.section, v.content, v.ord
from (values
    ('新增功能', '可以直接询问怎样更换密钥、开启朗读、分享或收藏笔记。尚未绑定密钥时可展开「查询站内用法」。助手根据问题选择站内帮助、查笔记、整理、练习、联网或通用回答。', 3),
    ('体验与排版', '助手回答支持标题、列表、引用、表格和代码高亮，可单独复制代码。旧会话打开时也会应用新排版。', 4),
    ('修复与优化', '知识问答会区分通用问题和指定笔记，修复部分引用无法点击的问题。大肥鱼动图加载失败时会自动切换到备用头像。', 5)
) v(section,content,ord)
where not exists (
    select 1 from changelog_entry where released_on=date '2026-12-17'
        and version='1.13.2' and sort_order=v.ord
);
commit;
