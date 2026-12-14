\set ON_ERROR_STOP on
begin;

do $$
begin
    if current_database() <> 'notes_test' then
        raise exception 'This fixture may run only in notes_test';
    end if;
end $$;

insert into app_user (username, password_hash, display_name, role, enabled)
values ('plaza-sample-fixtures', '!', '知识广场原创示例', 'USER', false)
on conflict (username) do nothing;

do $$
begin
    if not exists (
        select 1 from app_user where username = 'plaza-sample-fixtures'
          and not enabled and password_hash = '!' and role = 'USER'
    ) then
        raise exception 'The fixture account name is already in use';
    end if;
end $$;

insert into plaza_topic (content_id, area, subject, material_type)
select id, 'technology', '网络与 Web', '笔记'
from content_item
where kind = 'NOTE' and title = 'Session 与 Token 鉴权对比'
  and recommended and visibility = 'PUBLIC' and deleted_at is null
on conflict (content_id) do nothing;

with fixture(slug, area, subject, material_type, position, title, summary, body) as (values
    ('plaza-test-math-linear', 'education', '数学', '试卷', 1,
     '初中数学 · 一次函数小测', '3 道题，练习读斜率、求交点和用函数比较费用。',
     $body$
## 题目

1. 已知 $y=2x-3$，写出斜率，并求 $x=4$ 时的函数值。
2. 求直线 $y=2x-3$ 与 $y=x+1$ 的交点。
3. 社区图书室两个借阅方案分别为 A 每月 12 元、每本另付 1 元，B 每月 4 元、每本另付 3 元。借几本时两种费用相同？借 6 本时选哪个？

## 参考答案

1. 斜率为 2。代入 $x=4$ 得 $y=5$。
2. 联立得 $2x-3=x+1$，解得 $x=4$、$y=5$，所以交点是 $(4,5)$。
3. 设借 $x$ 本，则 $12+x=4+3x$，解得 $x=4$。借 6 本时 A 收 18 元，B 收 22 元，选 A。
     $body$),
    ('plaza-test-math-fractions', 'education', '数学', '错题整理', 2,
     '小学数学 · 彩带分数错题', '用两道应用题区分「剩下多少米」和「剩下全长的几分之几」。',
     $body$
## 题目

1. 一条彩带长 5/6 米，剪掉 1/2 米，剩多少米？
2. 一条彩带长 5/6 米，剪掉全长的 1/2，剩多少米？

## 参考答案

1. 剪掉的是一段固定长度，计算 $\frac{5}{6}-\frac{1}{2}=\frac{1}{3}$ 米。
2. 剩下原长的一半，计算 $\frac{5}{6}\times\frac{1}{2}=\frac{5}{12}$ 米。

检查题目是否给「1/2」带了单位，再决定用减法还是乘法。
     $body$),
    ('plaza-test-chinese-reading', 'education', '语文', '阅读练习', 3,
     '语文阅读 · 车站的那盏灯', '一篇原创短文，练习从前后呼应和动作描写理解人物。',
     $body$
## 阅读材料

末班车进站时，站台只亮着一盏灯。林姨站在灯下，把手里的旧伞撑开。小树本以为她在等车，走近才发现伞下是一叠环卫工还没来得及收走的纸箱。

雨小了，车也开走了。小树转身去搬最上面那只纸箱，林姨把伞往他头顶挪了挪。第二天，他经过站台，灯还没亮，纸箱却已经码到了屋檐下面。

## 练习与参考答案

1. 小树对林姨的理解发生了什么变化？**答**：起初以为她在等车，后来发现她是在护住纸箱，并主动帮忙。
2. 「把伞往他头顶挪了挪」这处描写表现了什么？**答**：林姨留意到小树在雨中帮忙，用一个小动作照顾他。
     $body$),
    ('plaza-test-chinese-writing', 'education', '语文', '写作练习', 4,
     '语文写作 · 把动作写具体', '用一个生活片段练习把抽象感受写成看得见的细节。',
     $body$
## 任务

以「我有点紧张」为起点，写 80 至 120 字的上台前片段。写进两个动作和一句现场听见的话。

## 示范开头

前一组念到最后一个名字，我把讲稿沿着原来的折痕又压了一遍。旁边同学说：「到你了。」我站起来，椅脚在地上擦了一声，才发现手里的纸一直没松开。

## 自查

- 读者能否看出人物正在等什么？
- 两个动作是否分别体现不同的反应？
- 去掉「紧张」二字后，读者还能读出情绪吗？
     $body$),
    ('plaza-test-english-reading', 'education', '英语', '阅读试卷', 5,
     '英语阅读 · 图书馆开放日', '从英文活动通知中提取时间、材料和报名方式。',
     $body$
## Read the notice

The library will hold an open day this Saturday. Doors open at 9:00 a.m. The reading workshop starts at 10:30 in Room 2. Bring a pencil and a notebook. To join the workshop, sign up at the library desk before Friday afternoon. The book exchange in the hall does not require registration.

## Questions

1. When does the reading workshop start?
2. What should visitors bring to the workshop?
3. Which activity can visitors join without signing up?

## Answers

1. At 10:30 a.m.
2. A pencil and a notebook.
3. The book exchange.
     $body$),
    ('plaza-test-english-language', 'education', '英语', '语法练习', 6,
     '英语语法 · 一般过去时微练习', '用一封周末邮件练习区分一般过去时和一般现在时。',
     $body$
## Fill in the blanks

Last Sunday, Maya ___ (visit) a science museum. She ___ (take) a photo of a model train. Maya usually ___ (write) about her trips in English, so she added the photo to her notebook that evening.

## Answers and explanations

1. **visited** — “Last Sunday” places the event in the past.
2. **took** — The photo was taken during that visit. The past form of “take” is “took”.
3. **writes** — “Usually” describes a habit. With “Maya” as the subject, add “-s”.
     $body$),
    ('plaza-test-law-work', 'law', '劳动法', '案例研读', 7,
     '劳动合同案例 · 整理加班记录', '虚构练习。用排班、考勤和聊天记录整理事实时间线。',
     $body$
## 虚构情境

小周发现五月第三周的考勤记录与主管发来的排班表不一致。排班表把周三标成常规班次，考勤显示他晚上 9 点离开，工作群晚上 8 点还有文件交接消息。

## 研读任务

1. 用日期、时间、记录来源三列做时间线。
2. 分别写出每份记录能直接说明的事实。
3. 标出记录缺失的部分，并列出一项可用于交叉核对的原始材料。

## 参考思路

考勤可以记录离开时间，群消息可以记录一次交接。两者都应保留各自的时间和出处。把「排班内容」「实际出入」和「工作交接」分列，可避免把推断误写成已经确认的事实。
     $body$),
    ('plaza-test-law-contract', 'law', '合同案例', '案例研读', 8,
     '租赁合同案例 · 交接清单', '虚构练习。对照合同附件、交接照片和补充聊天记录。',
     $body$
## 虚构情境

两位租赁当事人的交接清单都写着「客厅墙面完好」。交接当天照片中，墙角有一小处污渍。三天后，一方在聊天中提到「可以擦掉」，双方对照片所指位置的理解不同。

## 研读任务

把签字清单、原始照片和聊天记录各列一行。注明记录时间、写明的事项和仍需当事人确认的问题。

## 参考思路

保留照片文件名、拍摄位置和记录日期。核对聊天中「可以擦掉」指哪一处污渍，再单独列出双方已经达成共识的事实。
     $body$),
    ('plaza-test-skills-interview', 'skills', '产品设计', '访谈模板', 9,
     '产品设计 · 用户访谈提纲', '用最近一次真实经历来追问操作流程、卡点和替代方法。',
     $body$
## 开场

请回想最近一次用手机整理学习资料的经历。你当时在哪里，想完成什么？

## 追问

1. 你先打开了哪个页面？接下来做了哪两步？
2. 有哪一步要停下来想一会儿？当时你看到了什么？
3. 后来用了别的方法吗？请描述实际操作。

## 记录方式

把受访者的原话和观察到的动作分开记。每次只追问一个实际发生的例子，留出时间让对方回忆。
     $body$),
    ('plaza-test-tech-frontend', 'technology', '前端', '实战笔记', 10,
     '前端 · 搜索结果如何避免被旧请求覆盖', '用搜索「Java」和「JavaScript」的操作顺序理解异步响应竞态。',
     $body$
## 场景

用户先搜「Java」，随后改搜「JavaScript」。如果第一次请求更慢，返回后覆盖第二次搜索的结果，输入框和列表就会对不上。

## 处理

为每次提交分配递增的请求序号。响应回来时，先和当前最新序号比较，只渲染匹配的结果。切换关键词时也可以取消上一条请求，减少无用的处理。

## 验收

让第一次请求延迟较长。确认页面最终显示「JavaScript」的结果，并检查清空关键词后旧结果不会重新出现。
     $body$),
    ('plaza-test-tech-testing', 'technology', '测试', '验收清单', 11,
     '测试 · 文件上传回归清单', '从正常文件、错误提示到取消重试，覆盖上传的关键状态。',
     $body$
## 检查场景

1. 上传一张有效图片，确认进度结束后显示预览。
2. 上传不支持的类型，确认错误提示说明可选格式，已经填写的表单继续保留。
3. 模拟慢网，取消上传后重新选择文件，确认旧进度不会覆盖新一次上传。

每条记录选择的文件、操作步骤、预期结果与实际结果，方便定位失败发生在哪个阶段。
     $body$),
    ('plaza-test-tech-miniapp', 'technology', '小程序', '实战笔记', 12,
     '小程序 · 列表离线与重试状态', '以课程资料列表为例，设计加载、空列表和网络失败反馈。',
     $body$
## 页面状态

首次进入时显示几条骨架占位。成功加载后展示资料；接口返回空列表时提示「暂无资料」；网络失败时显示重试入口。

如果本机已有上次缓存，先展示缓存，同时标明当前联网状态。用户点重试后保留原列表，等新数据返回再更新。

## 验收

依次测试首次打开、结果为空、离线但有缓存、恢复网络后重试四种情况。
     $body$)
), missing_groups as (
    select distinct fixture.area, fixture.subject
    from fixture
    where not exists (
        select 1 from plaza_topic p join content_item i on i.id = p.content_id
        where p.area = fixture.area and p.subject = fixture.subject
          and i.recommended and i.visibility = 'PUBLIC' and i.deleted_at is null
    )
), inserted as (
    insert into content_item (owner_id, kind, slug, title, summary, body, visibility, recommended, sort_order)
    select u.id, 'NOTE', f.slug, f.title, '原创示例 · ' || f.summary,
           '> 测试站原创示例' || chr(10) || chr(10) || trim(f.body), 'PUBLIC', true, f.position
    from fixture f join missing_groups m using (area, subject)
    cross join app_user u
    where u.username = 'plaza-sample-fixtures'
    on conflict (owner_id, slug) do nothing
    returning id, slug
)
insert into plaza_topic (content_id, area, subject, material_type)
select inserted.id, fixture.area, fixture.subject, fixture.material_type
from inserted join fixture using (slug);

commit;
