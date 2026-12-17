begin;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.13.2', '笔记助手跨设备使用', '新增功能',
       '在笔记助手的钥匙图标里绑定 DeepSeek API Key，手机和电脑登录同一账号即可使用。旧版本机 Key 可一键迁移，更换或解绑会同步到其他设备。', 0
where not exists (
    select 1 from changelog_entry where released_on = date '2026-12-17' and version = '1.13.2' and sort_order = 0
);
commit;
