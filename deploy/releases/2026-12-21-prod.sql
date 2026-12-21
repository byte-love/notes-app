-- 1.14.0 正式站。仅登记本次实际发布的功能，保留以往记录。
do $$
begin
    if current_database() <> 'notes' or not exists (
        select 1 from flyway_schema_history where version = '48' and success
    ) then raise exception '请先核对正式库和活动统计迁移'; end if;
    if exists (select 1 from changelog_entry where released_on = date '2026-12-21'
               or version = '1.14.0') then raise exception '当日或同版本已有更新记录'; end if;
end $$;
insert into changelog_entry (released_on, version, title, section, content, sort_order)
select date '2026-12-21','1.14.0','笔记问答与移动端体验',section,content,ord
from (values
    ('新增功能','可用手机浏览器的菜单把 byte-love 添加到主屏幕，联网后从桌面打开「我的笔记」。',1),
    ('新增功能','助手新增泡泡、小满、糯米、啵叽、海盐和小橘六款音色，可在语音设置中试听和选择。默认音色仍为四月。',2),
    ('新增功能','助手可按上次列出的顺序定位笔记，也能分批概括目录或当前搜索结果。回复“继续”可接着读。',3),
    ('新增功能','增加仅站点所有者可见的运营数据面板，汇总登录、访问和功能使用情况。统计不保存笔记原文、聊天内容、录音或浏览路径。',4),
    ('修复与优化','回答笔记问题时，助手会对照引用原句检查适用条件和数字。对比多篇笔记时会分别查找相关段落。',5),
    ('修复与优化','部分高风险技术简答会用 Flash 复核，可能增加模型用量和等待时间。',6),
    ('修复与优化','手机阅读目录从底部展开，选中章节后自动收起。聊天窗口适配软键盘和系统返回键，滚动时助手会避让卡片按钮。',7),
    ('修复与优化','学习计时覆盖新版笔记目录和分类页。切到后台暂停计时，同一账号重叠的学习时段只计一次。',8)
) as t(section,content,ord);
