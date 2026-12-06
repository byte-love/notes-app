begin;

update changelog_entry
set content = '手机端提供拍照和相册入口，选图后可预览再发送。电脑端用文件夹按钮选择图片或文档。'
where released_on = date '2026-12-05'
  and content = '手机可从笔记助手直接拍照或从相册选图，确认照片后再发送。文件入口换成文件夹图标。';

with existing_release as (
    select version, title
    from changelog_entry
    where released_on = date '2026-12-05'
    order by id
    limit 1
), release as (
    select version, title from existing_release
    union all
    select '1.10.1', '笔记助手拍照与附件'
    where not exists (select 1 from existing_release)
), new_entries(section, content, position) as (
    values
        ('新增功能', '手机端提供拍照和相册入口，选图后可预览再发送。电脑端用文件夹按钮选择图片或文档。', 1),
        ('修复与优化', '明确提示 API Key 的保存范围，分开保存和清除操作。空白保存时保留已配置的 Key。', 2)
)
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-05', release.version, release.title, new_entries.section, new_entries.content,
       coalesce((select max(sort_order) from changelog_entry where released_on = date '2026-12-05'), 0)
       + new_entries.position
from release cross join new_entries
where not exists (
    select 1
    from changelog_entry
    where released_on = date '2026-12-05' and changelog_entry.content = new_entries.content
);

commit;
