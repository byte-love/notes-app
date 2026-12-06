begin;

with entries(section, content, sort_order) as (
    values
        ('新增功能', '拍摄多科试卷可生成私有学习笔记，保留原卷照片，并标出缺页或字迹模糊的题目。', 1),
        ('新增功能', '手写作答可逐处对照原图，直接修改公式。同一标签页刷新后可继续核对，批改失败可直接重试。', 2),
        ('新增功能', '选择题缺选项时可单独补拍，已有选项会保留，补入内容经核对后保存。', 3),
        ('体验与排版', '试卷先展示题干和选项，答案与解题思路可分别展开。手写校对支持逐处核对，公式编辑保留操作留白。', 4),
        ('修复与优化', '图片识别会显示状态和已用时间，网络中断后可以继续原来的识图任务。', 5),
        ('修复与优化', '试卷阅读页与全站使用同一个浏览器标签图标。', 6)
)
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-06', '1.11.0', '试卷收录与手写批改', section, content, sort_order
from entries
where not exists (
    select 1 from changelog_entry c
    where c.released_on = date '2026-12-06' and c.version = '1.11.0' and c.content = entries.content
);

commit;
