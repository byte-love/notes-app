begin;

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '体验与排版',
       '对话模型菜单显示 DeepSeek V4.1 Flash（1214）和 V4 Pro（0813）。已选 Flash 的用户自动使用官方新版，原来的模型偏好保持不变。', 0
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 0
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '笔记助手的文字对话接入 LangChain 和 LangGraph，沿用原来的模型选择、笔记引用和草稿确认。新服务暂时无法连接时，由原有服务接手。', 1
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 1
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '笔记知识库支持后台分段和增量索引，现有搜索与助手入口保持不变。', 2
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 2
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '笔记知识库支持合并语义、正文关键词、标题和标签的检索结果，现有搜索和助手保持原样。', 3
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 3
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '笔记知识库支持对候选片段重新排序，减少重复内容，保留原文和来源。', 4
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 4
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '笔记知识库支持将问题改写为检索词，与原问题一起查找和合并相关片段。', 5
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 5
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '新增功能',
       '笔记助手回答知识问题时会检索自己的笔记，可从参考来源打开引用的原文。', 6
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 6
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '恢复旧笔记配图显示，支持检索图中文字，改进问题改写和引用核对。', 7
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 7
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '换行、调整排版或改少量错字时照常保存，不弹相关笔记。连续编辑大段正文时最多提醒一次。', 8
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 8
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '新增功能',
       '单篇笔记可导出为 PDF 或 Markdown。含图片的 Markdown 会连同配图打包，解压即可离线阅读。', 9
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 9
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '新增功能',
       '可自选多篇或按分类批量导出 PDF、Markdown，也可把全部有效笔记、配图和个人标记备份成 ZIP，支持密码保护。', 10
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 10
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '批量导出与备份移到「我的笔记」页头。笔记详情的收藏、检查更新和编辑笔记统一从「更多操作」打开。', 11
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 11
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '新增功能',
       '助手支持语音提问和本机中文朗读。启用语音识别后，说完可先核对文字再发送，随时取消录音或停止朗读。', 12
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 12
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '修复助手反复查找笔记后偶尔没有回答的问题。资料不足时说明缺口，仍未收到正文时提示重试。', 13
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 13
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '选择引用移到选择文件右侧。语音面板可试听和选择三种云端音色，保留本机朗读。', 14
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 14
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '语音面板新增萌小姬、少女阿月、邻家妹妹、萌宝、茉兔和十三，保留四月与晨煦。八款音色可用同一句话反复试听，不消耗云端朗读额度。', 15
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 15
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '修复与优化',
       '精简朗读音色，保留少女阿月、邻家妹妹、茉兔、四月和晨煦。音色菜单跟随网站主题，选中项带对勾，焦点框不再超出按钮边界。', 16
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 16
);

insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-16', '1.13.1', '笔记助手模型选择', '体验与排版',
       '助手默认使用四月朗读，保留已选音色。每个账号的云端朗读额度提高到每天 10000 字。', 17
where not exists (
    select 1 from changelog_entry
    where released_on = date '2026-12-16' and version = '1.13.1' and sort_order = 17
);

commit;
