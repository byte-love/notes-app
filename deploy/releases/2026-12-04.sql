-- 同步本次发布的公开版本说明；个人笔记、账号与复习数据不参与同步。

begin;

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-01','1.7.1','笔记列表与阅读排版','体验与排版','笔记列表采用工作台布局，按标题、更新时间、标签和星级分列；桌面阅读页展示目录、正文与评论，窄屏导航支持横向浏览。','10'
where not exists (select 1 from changelog_entry where released_on='2026-12-01' and version='1.7.1' and title='笔记列表与阅读排版' and content='笔记列表采用工作台布局，按标题、更新时间、标签和星级分列；桌面阅读页展示目录、正文与评论，窄屏导航支持横向浏览。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-02','1.8.0','蓝白笔记书架','体验与排版','试卷笔记支持分题解析和知识图谱，可从知识点跳到对应试题。','15'
where not exists (select 1 from changelog_entry where released_on='2026-12-02' and version='1.8.0' and title='蓝白笔记书架' and content='试卷笔记支持分题解析和知识图谱，可从知识点跳到对应试题。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-02','1.8.0','蓝白笔记书架','新增功能','发送数学试卷照片后可自动生成逐题解析和知识图谱，确认后保存为私有笔记。','16'
where not exists (select 1 from changelog_entry where released_on='2026-12-02' and version='1.8.0' and title='蓝白笔记书架' and content='发送数学试卷照片后可自动生成逐题解析和知识图谱，确认后保存为私有笔记。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','新增功能','[新手引导] 游客可先阅读一道面试题，注册后保存为私密笔记，再完成首次自测。','10'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[新手引导] 游客可先阅读一道面试题，注册后保存为私密笔记，再完成首次自测。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[首次自测] 分开显示答题状态、你的答案、参考答案和解析，改善窄屏换行。','11'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[首次自测] 分开显示答题状态、你的答案、参考答案和解析，改善窄屏换行。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','新增功能','[用户指南] 新增 AI 对话与收录、技术广场、知识考核三项互动练习。按步骤高亮可用操作，查看笔记和试卷后可返回继续。','12'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[用户指南] 新增 AI 对话与收录、技术广场、知识考核三项互动练习。按步骤高亮可用操作，查看笔记和试卷后可返回继续。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[AI 对话] 鲸鱼娘边生成边显示回答，可随时停止。引导演示在回答展开后显示收录选项。','13'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[AI 对话] 鲸鱼娘边生成边显示回答，可随时停止。引导演示在回答展开后显示收录选项。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[访客体验] 首页先选身份，学生、程序员及其他访客均可免注册练习 AI 对话、技术广场和知识考核。','14'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[访客体验] 首页先选身份，学生、程序员及其他访客均可免注册练习 AI 对话、技术广场和知识考核。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[我的笔记] 新访客从空书架开始，个人列表只显示自己创建或主动加入的笔记。','15'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[我的笔记] 新访客从空书架开始，个人列表只显示自己创建或主动加入的笔记。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[我的笔记] 空书架可体验 AI 收录或手动写笔记。已收录的识卷笔记支持逐题修正，修改同步到原文。','16'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[我的笔记] 空书架可体验 AI 收录或手动写笔记。已收录的识卷笔记支持逐题修正，修改同步到原文。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[鲸鱼娘] 解析可先修改再收录；访客可从鲸鱼娘登录或注册并连接 API Key。手写笔记的注册按钮提高了文字对比度。','17'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[鲸鱼娘] 解析可先修改再收录；访客可从鲸鱼娘登录或注册并连接 API Key。手写笔记的注册按钮提高了文字对比度。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[鲸鱼娘] 第一次打开助手时，可以先给她起名。登录后会沿用这个名字，聊天时也可以点击名字修改。','18'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[鲸鱼娘] 第一次打开助手时，可以先给她起名。登录后会沿用这个名字，聊天时也可以点击名字修改。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[笔记助手] 首次点击助手时，先打个招呼，再选择你喜欢的称呼。','19'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[笔记助手] 首次点击助手时，先打个招呼，再选择你喜欢的称呼。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[笔记助手] 取名弹窗统一了按钮尺寸，窄屏下可逐行点选。','20'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[笔记助手] 取名弹窗统一了按钮尺寸，窄屏下可逐行点选。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[界面] 更新助手登录提示、注册登录页、内容管理及更新日志管理界面，手机端可用卡片浏览管理列表。','21'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[界面] 更新助手登录提示、注册登录页、内容管理及更新日志管理界面，手机端可用卡片浏览管理列表。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[界面] 用户指南等站内页面的浏览器标签使用鲸鱼娘头像。','22'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[界面] 用户指南等站内页面的浏览器标签使用鲸鱼娘头像。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-03','1.9.0','技术面试新手引导','体验与排版','[界面] 更新日志突出当前版本并按月归档，指南目录按用途分组，手机上可展开跳转。','23'
where not exists (select 1 from changelog_entry where released_on='2026-12-03' and version='1.9.0' and title='技术面试新手引导' and content='[界面] 更新日志突出当前版本并按月归档，指南目录按用途分组，手机上可展开跳转。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','AI 对话与收录、技术广场、知识考核均可从指南的案例卡直接进入练习。','1'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='AI 对话与收录、技术广场、知识考核均可从指南的案例卡直接进入练习。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','技术广场的分组可预览公开条目，浏览分组与加入空间有独立入口。','2'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='技术广场的分组可预览公开条目，浏览分组与加入空间有独立入口。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','技术广场的分组列表增加正文摘录，可逐篇阅读、加入并继续浏览。','3'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='技术广场的分组列表增加正文摘录，可逐篇阅读、加入并继续浏览。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','用户指南按自定义分类、写作、复习与分享更新，空笔记页可开始 AI 练习或手动写作。','4'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='用户指南按自定义分类、写作、复习与分享更新，空笔记页可开始 AI 练习或手动写作。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','访客也能打开知识考核体验示例，并在设置中调整主题和阅读字号。','5'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='访客也能打开知识考核体验示例，并在设置中调整主题和阅读字号。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','访客可拖动笔记助手，轻点打开；番茄钟默认关闭，开启后显示专注倒计时。','6'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='访客可拖动笔记助手，轻点打开；番茄钟默认关闭，开启后显示专注倒计时。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','技术广场分组改为短摘录阅读卡，笔记列表和项目笔记也收短了摘要。','7'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='技术广场分组改为短摘录阅读卡，笔记列表和项目笔记也收短了摘要。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','欢迎页和练习导航更新操作按钮，手机聊天区的滚动箭头与草稿操作各有独立位置。','8'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='欢迎页和练习导航更新操作按钮，手机聊天区的滚动箭头与草稿操作各有独立位置。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','文字解题案例接入题目阅读器，支持查看修改后的题干、解题步骤与分式答案。','9'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='文字解题案例接入题目阅读器，支持查看修改后的题干、解题步骤与分式答案。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','普通聊天可把文字题整理成分步解答草稿，核对后写入个人笔记并用题目阅读器打开。','10'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='普通聊天可把文字题整理成分步解答草稿，核对后写入个人笔记并用题目阅读器打开。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','练习首页使用真实空书架组件；解析编辑器按字段排版，单题直接进入编辑。','11'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='练习首页使用真实空书架组件；解析编辑器按字段排版，单题直接进入编辑。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','体验与排版','解题草稿和已收录题目支持直接点选分子、分母修改，混排文字与数学公式可一起保存。','12'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='解题草稿和已收录题目支持直接点选分子、分母修改，混排文字与数学公式可一起保存。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','笔记与复习','知识考核支持从自己的笔记开始 AI 复习，按题型作答，提交后核对参考答案或分析易错选项。','13'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='知识考核支持从自己的笔记开始 AI 复习，按题型作答，提交后核对参考答案或分析易错选项。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','笔记与复习','从广场加入的笔记自动归入对应分类。手机指南目录默认展开，指南操作入口和日志展开图标调整。','14'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='从广场加入的笔记自动归入对应分类。手机指南目录默认展开，指南操作入口和日志展开图标调整。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select '2026-12-04','1.10.0','AI 笔记复习与互动指南','笔记与复习','考核可搜索笔记标题，手机从底部选择；笔记篇数移到目录和筛选工具右侧。','15'
where not exists (select 1 from changelog_entry where released_on='2026-12-04' and version='1.10.0' and title='AI 笔记复习与互动指南' and content='考核可搜索笔记标题，手机从底部选择；笔记篇数移到目录和筛选工具右侧。');

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select released_on,version,title,'账号与安全','设置里可验证当前密码解绑邮箱，密码重置后会直接进入登录页。',32
from changelog_entry
where released_on=date '2026-12-04' and not exists (select 1 from changelog_entry where released_on='2026-12-04' and content='设置里可验证当前密码解绑邮箱，密码重置后会直接进入登录页。')
order by id limit 1;

insert into changelog_entry(released_on,version,title,section,content,sort_order)
select date '2026-12-04','1.10.0','AI 笔记复习与互动指南','账号与安全','可在设置里绑定或解绑邮箱。忘记用户名或密码时，可通过已绑定邮箱找回，重置后直接进入登录页。',33
where not exists (select 1 from changelog_entry where released_on=date '2026-12-04' and content='可在设置里绑定或解绑邮箱。忘记用户名或密码时，可通过已绑定邮箱找回，重置后直接进入登录页。');

commit;
