begin;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.13.2', '笔记助手跨设备使用', '新增功能',
       '在笔记助手的钥匙图标里绑定 DeepSeek API Key，手机和电脑登录同一账号即可使用。旧版本机 Key 可一键迁移，更换或解绑会同步到其他设备。', 0
where not exists (
    select 1 from changelog_entry where released_on = date '2026-12-17' and version = '1.13.2' and sort_order = 0
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.13.2', '笔记助手跨设备使用', '体验与排版',
       '拖动分隔线调整会话栏宽度和输入区高度，双击恢复默认。密钥设置可单独关闭。等待回复时显示秒数，模型旁显示本次上下文占用。', 1
where not exists (
    select 1 from changelog_entry where released_on = date '2026-12-17' and version = '1.13.2' and sort_order = 1
);
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-17', '1.13.2', '笔记助手跨设备使用', '体验与排版',
       '按住麦克风说话，松开后文字会填入输入框，确认后手动发送。自动朗读默认关闭，音色、试听和朗读开关移至助手顶部的语音设置。', 2
where not exists (
    select 1 from changelog_entry where released_on = date '2026-12-17' and version = '1.13.2' and sort_order = 2
);
commit;
