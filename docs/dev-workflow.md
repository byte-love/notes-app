# 开发与部署手册

这个站有两个环境，**所有改动先上测试环境，验收通过再上正式**。

## 界面约定

编辑、保存、练习等功能入口要在默认状态就能一眼看出可操作。用贴合动作的图标、明确的点击区域和克制的底色或描边区分主次，同组按钮对齐，提供悬停、按下及键盘焦点反馈。禁止仅靠换字色、加粗或悬停效果表达功能。正文链接保留轻量的跳转提示。 项目和普通笔记复用 `fragments/layout :: editNote`。

页面入口、列表、练习详情和展开状态都要有清楚的分组、边界、间距与操作反馈。栏目标题沿用统一的页首间距。全站共享底色、正文色和边框，栏目选用各自的低饱和点缀色，用在图标、选中态或重点卡片上。默认蓝白配色保留浅蓝背景、蓝色图标与主按钮。带底色的选中导航可以用蓝色，纯文字链接、折叠和注解用中性墨色。主题用 `--ui-accent` 控制界面强调，文字用 `--accent`。点击提示用箭头、细下划线和焦点反馈。长段落靠主题标题、序号和细线分层，避免逐段套框或只加大间距。样式调整后运行 `node deploy/test-reading-colors.mjs` 并在实际页面检查。验收时沿入口点进详情，在桌面和手机宽度检查内容换行、按钮位置及真实题目的公式排版。练习页还要实际提交作答、打开参考答案和核对反馈区域，检查这些状态新增的控件与配色。

## 跨电脑接续开发

每轮把代码与简短进度推送到对应分支。测试站使用 `dev`，正式发布使用 `main`。在本分支的 [交接记录](HANDOFF.md) 顶部写明本轮改动、已部署环境、实际验收结果和待办。需要等待收码等人工步骤时先推送进度，验收后再补结果。记录中省略账号凭证、验证码和私人联系方式。

用户已持续授权测试站常规发布及验收（2026-12-07）。发布时可临时加载现有 SSH 身份，备份测试环境、部署并核验，结束后移除临时身份。正式站发布仍以用户明确指令为准。


换电脑时先检查工作区是否有本地改动，在项目目录切到目标分支并执行 `git pull --ff-only`，再读交接记录的最新一节。

## 笔记语义搜索

2026-12-16 的 RAG 2.1 索引、2.2 混合检索、2.3 重排和 2.4 查询改写与多路召回在测试站独立运行，参见[知识库运维与验收](../agent/knowledge/README.md)。下述配置属于原有搜索入口。部署后台检索模块时保持这些配置不变。

配置 OpenAI 兼容的 Embedding 地址并在目标 PostgreSQL 数据库启用 pgvector 后，「我的笔记」显示「语义搜索」。站内助手的 `search_notes` 同时使用这套检索，命中时返回原文片段和可打开的引用。未配置 Embedding 时，助手继续走现有关键词检索。

| 设置 | 含义 |
| --- | --- |
| `NOTES_EMBEDDINGS_URL` | 完整的 Embedding 接口地址，例如 `http://127.0.0.1:17990/v1/embeddings` |
| `NOTES_EMBEDDINGS_MODEL` | 与服务端一致的模型名，默认为 `BAAI/bge-small-zh-v1.5` |
| `NOTES_EMBEDDINGS_DIMENSIONS` | 向量维度，默认为 512 |
| `NOTES_EMBEDDINGS_KEY` | 如供应商需要，从服务环境读取密钥 |

先让空库完成 Flyway 初始化，再按实例的 PostgreSQL 版本安装 pgvector 并在目标库运行 `CREATE EXTENSION IF NOT EXISTS vector`。切换模型后会按新模型逐批重建索引。笔记按段落和标题切片，搜索每次补索引最近的八篇。查询优先验证账号归属、软删除状态和原笔记更新时间，再合并关键词和向量排名。向量查询为精确检索，首版未建立 ANN 索引。正式和测试数据库共用服务，部署前核对扩展可用性。

## 环境一览

| | 正式 | 测试 |
|---|---|---|
| 站点 | **https://byte-love.cn/**（80 自动跳 https） | http://47.104.210.93:8180/ |
| 笔记服务 | 同上 `/app/` 路径 | 同上 `/app/` 路径 |
| 应用进程 | `notes-app` :8081 | `notes-app-dev` :8082 |
| 数据库 | `notes` | `notes_test` |
| 代码目录 | `/opt/apps/notes-app` | `/opt/apps/notes-app-test` |
| 分支 | `main` | `dev` |

> 老的 IP 入口 `http://47.104.210.93:8080/` **已于 2026-11-04 关闭**（nginx `sites-enabled/00-test` 已摘掉，
> 配置备份在 `sites-available/00-test.closed-*`）。它原来藏着 `upstream notes_prod` 的定义，
> 挪进了 `02-domain` 开头。依赖它的两个脚本也改掉了：`/root/import-note.sh` 改成直连
> `http://127.0.0.1:8081/app`（可用 `IMPORT_BASE` 覆盖），`/opt/deploy/site.sh prod` 的健康检查
> 改成打 `https://byte-love.cn/`。要恢复旧入口：`ln -s ../sites-available/00-test sites-enabled/` + reload。

> 2026-10-30 起 `/` **不再展示静态作品集**，nginx 里加了 `location = /` 直接 302 到 `/app/`
> （`/index.html`、`/en/` 同理）。静态文件还留在 `/srv/sites/lab` 和 `lab-dev`，要恢复就把
> `sites-available/00-test`、`01-dev` 里那 4 行 `location = ...` 删掉再 reload。

测试库是正式库的副本，随便改、随便删，搞坏了用下面的「恢复数据库」重来。

## 账号

SSH：`ssh dev@47.104.210.93`（密钥登录，私钥单独给）

权限边界：

- **能**：拉代码、改代码、部署测试/正式、重启服务、查库、备份、恢复
- **不能**：改 nginx 配置、动 systemd 单元、读别人的私钥（这些需要 root）

查库（不用装客户端，也不给 docker 权限）：

```bash
sudo /opt/deploy/psql.sh "select slug, title from content_item where kind='BAGU' limit 5" test
sudo /opt/deploy/psql.sh "select count(*) from content_item" prod   # 第二个参数省略默认 test
```

## 邮箱和手机号找回

登录用户从「设置 → 账号找回」或个人账号页绑定联系方式。登录页的「忘记用户名或密码？」使用已验证的联系方式找回用户名，也可以同时重设密码。已有账号可随时自行绑定。

服务端使用阿里云邮件推送（杭州区域）和国内短信。为应用的限定权限 RAM 身份设置环境变量 `NOTES_VERIFY_ACCESS_KEY_ID`、`NOTES_VERIFY_ACCESS_KEY_SECRET`，再按需要启用以下渠道：

| 渠道 | 单独需要的环境变量 | 发送端准备 |
|---|---|---|
| 邮箱 | `NOTES_VERIFY_EMAIL_FROM` | 在邮件推送服务验证发信域名并创建发信地址，允许该身份执行 `dm:SingleSendMail` |
| 中国大陆手机号 | `NOTES_VERIFY_SMS_SIGN`、`NOTES_VERIFY_SMS_TEMPLATE` | 配置审核通过的短信签名及含 `code` 变量的验证码模板，允许执行 `dysms:SendSms` |

通过部署环境传入凭据并重启服务。未配置的渠道在网页上显示「尚未开通」。配置后分别用实际测试邮箱和手机完成收码验收。验证码有效期十分钟，同一地址一分钟内只能请求一次。当前单实例在内存中校验一次性挑战，服务重启后需要重新获取。

### 测试站首次开通验证码

1. 在阿里云控制台搜索「邮件推送」，开通后切到「华东 1（杭州）」。在「发信域名」添加自有域名的子域，例如 `mail.byte-love.cn`。打开该条「域名配置」，到域名的 DNS 服务商逐条添加页面给出的记录和值。回到邮件推送点「验证」。验证通过后，在「发信地址」点「新建发信地址」，关联该子域，填写前缀（例如 `verify`），类型选「触发邮件」。记下完整发信地址。[阿里云邮箱配置](https://help.aliyun.com/zh/direct-mail/getting-started/simplified-procedure-of-configuring-email-delivery)
2. 在控制台搜索「短信服务」，开通后进「国内消息 → 资质管理 → 新增资质」。国内签名报备需要企业资质，个人认证账号可使用符合要求的企业授权。仅有个人自用资质时，可以先开通邮箱。到「签名管理」申请签名，再到「模板管理」创建「验证码」模板。内容可提交「您的验证码为 ${code}，10分钟内有效，请勿向他人泄露。」变量名须为 `code`。审核通过、签名可发送后，记录签名文字和以 `SMS_` 开头的模板 CODE。[短信申请步骤](https://help.aliyun.com/zh/sms/getting-started/get-started-with-sms/) · [资质要求](https://help.aliyun.com/zh/sms/user-guide/sms-qualification-quick-guide-for-beginners)
3. 在「访问控制 RAM → 身份管理 → 用户」创建一个专供测试站调用 API 的用户。在「权限管理 → 权限策略 → 创建权限策略 → 脚本编辑」保存下方策略，再在用户的「权限管理」中授予该策略。使用该用户的 AccessKey，由本人私下保存 ID 和 Secret。[创建 RAM 用户](https://help.aliyun.com/zh/ram/user-guide/create-a-ram-user) · [自定义权限策略](https://help.aliyun.com/zh/ram/create-a-custom-policy)

```json
{
  "Version": "1",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["dm:SingleSendMail", "dysms:SendSms"],
      "Resource": "*"
    }
  ]
}
```

4. 在测试服务器管理员终端为 `notes-app-dev` 准备仅 root 可读的配置文件。以下命令保留已有文件内容。

```bash
sudo install -d -m 0700 /etc/notes-app-dev
sudo touch /etc/notes-app-dev/verification.env
sudo chmod 0600 /etc/notes-app-dev/verification.env
sudoedit /etc/notes-app-dev/verification.env
```

每行填写一个实际值。先配邮箱时可以暂时省略两行短信参数。示例均为占位符。

```ini
NOTES_VERIFY_ACCESS_KEY_ID=填写测试站RAM用户的ID
NOTES_VERIFY_ACCESS_KEY_SECRET=填写对应的Secret
NOTES_VERIFY_EMAIL_FROM=填写杭州区域的完整发信地址
NOTES_VERIFY_SMS_SIGN=填写审核通过的签名文字
NOTES_VERIFY_SMS_TEMPLATE=填写SMS_开头的模板CODE
```

5. 运行 `sudo systemctl edit notes-app-dev`，在可编辑区域添加以下内容，保留已有配置。保存后执行 `sudo systemctl daemon-reload`、`sudo systemctl restart notes-app-dev`，用 `systemctl is-active notes-app-dev` 查看状态。

```ini
[Service]
EnvironmentFile=/etc/notes-app-dev/verification.env
```

6. 用专门的测试账号打开「设置 → 账号找回」，分别选择邮箱、手机号，填写本人可收信的真实地址和中国大陆手机号，输入当前密码获取验证码。每个渠道都要用收到的验证码确认绑定，再从新的未登录窗口打开「忘记用户名或密码？」。分别用邮箱和手机号收取新的验证码找回用户名，核对是否为该测试账号。如需验密码重置，只操作该专用测试账号，使用新密码登录核验。每次收码和验证操作在同一浏览器会话完成。测试站可经项目 SSH 隧道访问 `http://127.0.0.1:8180/app/recover`。

## 日常开发

```bash
git clone https://github.com/byte-love/notes-app.git
cd notes-app && git checkout dev

# 改代码
git add -A && git commit -m "feat: 描述你改了什么"
git push origin dev

# 上测试环境：先把包投到共享目录（不需要 root）
tar czf notes-src-dev.tar.gz --exclude=notes-app/target --exclude=notes-app/.git notes-app
scp notes-src-dev.tar.gz dev@47.104.210.93:/srv/deploy/

ssh dev@47.104.210.93
sudo /opt/deploy/app.sh dev      # 改后端/模板/CSS
# 改作品集：把 dist.tar.gz 传成 /srv/deploy/dist-dev.tar.gz，再 sudo /opt/deploy/site.sh dev
```

**包必须放在脚本自己会去找的位置。** 脚本按环境名读 `/srv/deploy/` 下的包：

| 命令 | 优先读 | 没有才回落到 |
|---|---|---|
| `app.sh dev` | `/srv/deploy/notes-src-dev.tar.gz` | `/root/notes-src.tar.gz` |
| `app.sh prod` | `/srv/deploy/notes-src-prod.tar.gz` | `/root/notes-src.tar.gz` |
| `site.sh dev` | `/srv/deploy/dist-dev.tar.gz` | `/root/dist-dev.tar.gz` |
| `site.sh prod` | `/srv/deploy/dist-prod.tar.gz` | `/root/dist.tar.gz` |

`/srv/deploy` 是 `root:dev`、组可写，两个人都能往里面放包。脚本开头会打印
`用的包: <路径> (修改时间 …, 属主 …)`，部署完看一眼就知道发的是谁传的那份。

**`notes-src-prod.tar.gz` 不会自己更新。** 它和 dev 那份是两个独立文件，`git push`、
发测试环境、merge 到 main 都不碰它，只有有人手动 scp 才变。所以发正式前必须从要发的那个
commit 重新打一份，否则 `app.sh prod` 编译出来的还是上一次的代码（2026-11-11 差点把三天前
的包装回线上）：

```bash
git checkout main && git archive --format=tar.gz --prefix=notes-app/ -o notes-src-prod.tar.gz HEAD
ssh root@47.104.210.93 "cp -p /srv/deploy/notes-src-prod.tar.gz /srv/deploy/notes-src-prod.tar.gz.bak-$(date +%Y%m%d-%H%M%S)"
scp notes-src-prod.tar.gz root@47.104.210.93:/srv/deploy/
```

`--prefix=notes-app/` 不能省：`app.sh` 解压后按 `notes-app/` 找源码，前缀不对会直接报
「源码包结构不对」退出（不会动线上）。`app.sh` 只备份旧 jar，源码包要自己 `cp -p` 留一份。

`sudo` 白名单是**精确匹配**的：`sudo /opt/deploy/app.sh dev` 能过，
在后面多加一个参数（比如自己指定源码包路径 `... dev /tmp/x.tar.gz`）就不匹配了，
会提示 `sudo: a password is required`。

**两个人都能发正式。** 所以发之前先确认那份包是对的——覆盖上去就是线上，
出问题用 `/srv/backup/pg/` 的小时备份回滚数据库，jar 用 `notes-app.jar.bak` 换回来。

部署脚本会自动：解压源码 → Maven 编译 → 备份旧 jar（`.bak`）→ 停服 → 换包 → 启动 → 等健康检查 → 报告状态码。编译失败会直接退出，**不会把服务搞停**。

### 本地编译 + 只传 jar（2026-11-20 起）

服务器只有 1.7G 内存，在上面跑 Maven 会吃到 swap。现在可以在本机编译、只传 53MB 的 jar：

```powershell
cd notes-app
.\build.ps1              # mvn package -> scp 到 /root/notes-app.jar -> 删本地 target
.\build.ps1 -KeepTarget  # 保留 target 排查
```

```bash
ssh root@47.104.210.93 "bash /opt/deploy/app.sh dev --jar /root/notes-app.jar"
ssh root@47.104.210.93 "bash /opt/deploy/app.sh prod --jar /root/notes-app.jar"
```

`--jar` 模式跳过解压和编译，其余（备份 `.bak`、停服、换包、健康检查、预热）与源码模式一致。
本机需要 JDK 21（`build.ps1` 里写死 `D:\User\study\Java\jdk\jdk-21`）；上传 53MB 大约 2 分钟，比服务器编译省内存但慢。
注意 `dev` 账号的 sudo 白名单是精确匹配 `sudo /opt/deploy/app.sh dev`，**带 `--jar` 会匹配不上**，协作者用 root 或让 root 执行。
源码模式仍然保留（`app.sh dev` 不带参数），两条路选一条即可。

验收 OK 之后再上正式：

```bash
# 合并到 main
git checkout main && git merge dev && git push origin main

# 部署正式
sudo /opt/deploy/app.sh prod
sudo /opt/deploy/site.sh prod
```

## 写一篇「项目」（PROJECT）

项目详情页（`/app/projects/<slug>`）渲染的是「结构化字段」，正文只在没有结构化字段时兜底显示，
所以写一篇新项目是**两段式**，缺一段页面就是空壳：

1. **建条目**——照常走导入脚本（第 8 个参数是 `PROJECT`）：

   ```bash
   scp 正文.md root@47.104.210.93:/root/note.md
   ssh root@47.104.210.93 "bash /root/import-note.sh /root/note.md <slug> '<标题>' '<摘要>' PUBLIC proj-personal <排序> PROJECT"
   ```

   `PUBLIC` 会被管理员建的内容自动带上 `recommended`，于是进技术广场；父节点填 `proj-personal`
   （个人项目）或 `proj-internship`（实习项目），排序接在同组最后。
   脚本只负责 `content_item`，**不写结构化字段**。

2. **灌结构化字段**——`project_meta.doc`（jsonb，`ProjectView` 读它）：

   ```sql
   INSERT INTO project_meta (item_id, doc)
   SELECT id, $doc${ …JSON… }$doc$::jsonb FROM content_item
   WHERE slug='<slug>' AND kind='PROJECT' AND deleted_at IS NULL
   ON CONFLICT (item_id) DO UPDATE SET doc = excluded.doc;
   ```

   字段（都可以中英双语，写成 `{"zh":…,"en":…}` 或直接写字符串）：
    `title / subtitle / role / period / stack[] / problem / action[] / notes.zh{"0":…} / result[] / repo / diagram / shots[] / docs[]`。
   `notes.zh` 的键是 `action` 的下标，对应每个节点右侧的「注解」；
   正文里的反引号代码由 `ProjectView.inline()` 安全转成 `<code>`，`result` 里的 `→` 会单独上色。

   **「说明」区（2026-11-17）**：项目页在「结果」和「截图」之间按 `docs` 里的 slug 列成单列文档目录
   （`PublicController.detail()` 的项目分支走 `ProjectMetaService.docsOf`，再过 `filtered` 过滤可见性）。
   这些说明条目**不挂在项目下面**，而是收在笔记的目录里（例：「上海经禾经验笔记 → 学科智能体 …」），所以：
   - 给项目加说明 = 建 NOTE 条目 + 把 slug 写进 `doc.docs`；没配 `docs` 的老项目仍回退到「parent_id 是项目」；
   - **挪动或删除说明条目之前先搜一下 `project_meta.doc` 里有没有它的 slug**，否则项目页会静默少一条说明。

   **改 `doc` 之前先从库里取当前值**（`select doc::text from project_meta where item_id=…`），
   别拿上一次导出的 JSON 当底 —— 下标和步骤数会跟库里对不上，写回去就是回退（真发生过，见「踩过的坑」）。

作品集首页的项目卡片走 `/app/api/projects`（数据在库里），`portfolio-site/src/data/projects.ts`
只是首屏渲染的兜底。

## 改数据库

先备份，再动手：

```bash
sudo /srv/backup/backup-pg.sh          # 手动打一份（每小时也会自动跑）
sudo /opt/deploy/psql.sh "update ..." prod
```

**两个库的写权限不一样**（2026-11-03 踩到）：`psql.sh` 用的是 `notes_dev`，它在 `notes_test` 里是属主、
读写都行；到了正式库 `notes` 只被 `grant` 过 DML，写 `changelog_entry` 会报
`ERROR: permission denied for table changelog_entry`。正式库的超级用户是 **`notes`**（容器
`POSTGRES_USER=notes`，没有 `postgres` 这个角色），所以往正式库灌 SQL 要这样：

```bash
scp 某.sql root@47.104.210.93:/root/
ssh root@47.104.210.93 'docker exec -i notes-pg psql -U notes -d notes -f - < /root/某.sql'
```

测试库同一条命令把 `-U notes` 换成 `-U notes_dev`、库名换成 `notes_test`。

自动备份策略：每小时一份留 24 小时，每天 3 点那份留 14 天，位置 `/srv/backup/pg/`，日志 `/var/log/backup-pg.log`。

**正文配图备份**：V36 之后新上传的图片及上传者关系存于数据库。旧图片沿用原文件名与磁盘目录，备份时需要同时保存数据库和旧媒体目录。

## 量一下再改（性能改动怎么验收）

先量，再改，改完再量一遍同一个指标。**「感觉快了」不算数**，这台机器上同一页面的耗时会在
30~190ms 之间飘（cron 备份、另一个环境也在跑、JVM 刚起来还没 JIT），先后两次单独打点比不出东西。

三层工具，按需要挑：

| 工具 | 量什么 | 用法 |
|---|---|---|
| `deploy/measure.sh` | 服务端逐页耗时（登录态，排除网络） | `bash /opt/deploy/measure.sh dev 15` |
| `deploy/ab-bench.sh` | 改动前 / 改动后**交替**打点 + 数据库块访问 | `bash /opt/deploy/ab-bench.sh <改动前的 jar> 40` |
| `deploy/perf-probe.py` | 真实浏览器里的首屏、每批「加载更多」、DOM 节点数、长任务 | `NOTES_USER=… NOTES_PASS=… python deploy/perf-probe.py http://47.104.210.93:8180/app /app/bagu` |
| `deploy/test-list-pages.py` | 核对游客书架首批数量、新旧分页游标的全部标题、链接与顺序 | `python deploy/test-list-pages.py http://47.104.210.93:8180/app/bagu`，也可传入带筛选条件的完整地址 |
| `deploy/snap.sh` + `deploy/snap-diff.py` | 「页面应该一模一样」的回归：抓快照、归一化后逐页 diff | 见本节最后一段 |
| `deploy/shot.py` | 拍页面截图（首屏 + 整页）人眼验排版，改样式后必用 | `NOTES_USER=… NOTES_PASS=… python deploy/shot.py http://47.104.210.93:8180/app /projects/notes-app` |

**点击响应要在浏览器里量。** 固定浏览器、登录状态和操作路径，首次访问与预热后分开记录。翻页观察旧页何时给出点击反馈，再测点击到新页首次内容绘制（FCP）的耗时。搜索和展开目录则记录输入或点击到目标元素出现的耗时。各版本重复采样，注明次数、中位数，以及两版是分别测量还是交替测量。最近一轮的操作路径与实测数据见[开发交接单](HANDOFF.md)。

**服务端改动用交替 A/B 核对收益。** 把改动前的代码单独打一个包，在 8099 上再起一个实例（同一个库、
同一个 context path），两个实例都预热 60 轮，然后一轮里交替打「前 / 后」，比较同一批请求。
`ab-bench.sh` 会自己起这个临时实例、打完自己停掉。

基准（2026-11-05，`ContentCard` 那次改动前后，测试环境，40 轮 p50）：
`/bagu` 41.6→32.5ms、`/notes` 44.6→33.3ms、广场分组页 36.0→24.6ms、正文页 41.3→31.0ms、
管理页 42.2→16.4ms；20 次 `/bagu` 的数据库块访问 5056→1757。

**别被冷启动骗了**：JVM 刚起来的头几十个请求是解释执行的，能慢 3~5 倍。
`app.sh` 里那段预热就是为这个；自己临时起实例打点时，先空跑 60 轮再采样。

**改动渲染结果的回归测试——逐页 HTML 比对**：改这类「只换数据来源、页面应该一模一样」的代码时，
先用 `bash deploy/snap.sh <base-url> <目录>` 把 28 个页面（登录态 + 游客态）抓成快照，改完再抓一遍，
`python3 deploy/snap-diff.py <改之前> <改之后>` 必须报「0 个有差异」。它会先消掉两类无语义差异：
`;jsessionid=…` 和开始标签里属性的顺序（`Map.of` 填充的顺序每次启动都可能变）。
这次就是这么验的：只剩 `/app/admin` 的表格行顺序变了——`sortOrder` 和标题都相同的副本之间本来就没有
确定的顺序，顺手给这条查询补了 `id asc` 兜底。

## 出事怎么办

**应用起不来**：部署脚本换包前会把旧 jar 备份成 `notes-app.jar.bak`，直接换回去：

```bash
# 测试环境
sudo systemctl stop notes-app-dev
sudo cp /opt/apps/notes-app-test/notes-app.jar.bak /opt/apps/notes-app-test/notes-app.jar
sudo systemctl start notes-app-dev
```

**数据被改坏了**：

```bash
# 看有哪些备份
ls -lt /srv/backup/pg/*.sql.gz | head

# 恢复（会自动把当前状态再备份一份，防手滑）
sudo /opt/deploy/restore-db.sh /srv/backup/pg/notes-20261028-1705-hourly.sql.gz prod
```

**测试库想拿最新数据**：

```bash
sudo /opt/deploy/sync-db.sh    # 正式库整库覆盖到测试库
```

`restore-db.sh` 和 `sync-db.sh` 都会先停服、导入、再启动，中间大约 40 秒服务不可用，别在别人正在看的时候跑。

## 多用户与权限

从 V5 开始，每个用户有自己的项目/笔记/八股/算法空间。

- `content_item.owner_id` 指向创建者；`slug` 只在本人范围内唯一（`uq_content_owner_slug`）
- `recommended = true` 的内容才会出现在「技术广场」里、对别人可见。**新建/编辑时选了 `PUBLIC` 就自动是 `true`**
  （站内表单和 AI/MCP 两条路径同一套规则，普通账号一样生效）；管理员建的 `MEMBER` 也默认 `true`，老用法
  「把链接发给别人」不受影响。**「加入我的空间」的副本永远 `false`**——不然广场上会同时出现好几份同名分组
- `visibility` 只在「别人看推荐内容」时起作用：`PUBLIC` 谁都能看、`MEMBER` 要登录、`PRIVATE` 只有本人。
  **技术广场（`/explore`）只收 `PUBLIC + recommended`**：卡片（`RecommendService.cards`）和分组页
  （`RecommendService.group`）都按这个卡，`MEMBER` / `PRIVATE` 的分组进来是 404——那两种只走「作者把链接发出来」
- 桌面主菜单在左侧（我的笔记 / 技术广场 / 登录后可见的知识考核 / 用户指南 / 更新日志），沿用既有路由：闪念 = `NOTE`、地址仍是 `/notes`；
  五类内容共用 `list.html`；页面那排「我的笔记」页签是用户自己的分类（`fragments/layout :: mineTabs`，
  游客才显示固定的闪念 / 项目 / 八股 / 算法 / 面试五个），分类本身见下面「笔记分类」一节
- 收藏夹是 `content_star(user_id, item_id)`，不是内容上的一个布尔值——标记属于「谁标的」
- 书签是 `content_bookmark(user_id, item_id, anchor)`：`anchor` 为空是整篇，非空是正文里某个标题
  （标题 id 由标题文字生成，见 `MarkdownRenderer.slugOf`；以前用 h1/h2 序位号，插标题会错位）
- 「上次看到」是 `reading_position(user_id, kind, item_id, progress)`：每个分区只记一条，打开详情页自动写；
  `progress` 是 0~1 的滚动比例，离开页面时由 `sendBeacon` 上报，下次打开按比例滚回去（短于一屏时为 0，不跳）
- 列表页（笔记/八股/算法/项目）**分批加载**：书架首批 16 张，接近底部以 `?unit=card&from=N&fragment=true`
  每批补最多 40 张；旧页的 `from` 仍按组编号解释。左侧树超过 60 个节点时只渲染顶层 + 当前路径，展开时调
  `/api/tree/{kind}?parent=<slug>`（分类页再加 `&category=<分类 slug>`）补子节点
- 开发版用 `UiAssetConfig` 给模板引用的 CSS、JS 生成带内容指纹的路径，例如
  `/app/ui/css/app-<指纹>.css`。浏览器可复用一年；文件变化后地址自动更新。
  仅打包进应用的 CSS、JS 使用这条规则。页面、搜索和目录仍按当前会话从服务端取。
  旧页面的 `/app/css/`、`/app/js/` 地址继续由 nginx 做缓存校验。
- 站内翻页时，`base.js` 高亮点中的链接并显示顶部进度线，浏览器后退时清除提示。
  书架搜索由 `list.js` 先显示当前卡片中匹配的标题，卡片尚未载全时再补查其余标题。请求失败可重新输入重试。
  `layout.js` 在鼠标短暂停留于目录入口或键盘聚焦时预取本页目录。开启省流量模式时跳过预取，直接展开也能加载。
- **正式站走 HTTP/2（2026-11-05）**：`sites-available/02-domain` 里 `listen 443 ssl http2;`，
  一页 7~11 个请求在同一连接上并行，不再按 RTT 排队。改完 `nginx -t` 通过再
  `systemctl reload nginx`（配置备份在 `/root/nginx-backup/`），验证：
  `curl -sk --http2 -o /dev/null -w '%{http_version}' https://byte-love.cn/app/bagu` 应该打 `2`。
  测试站 8180 是明文端口，浏览器不会对 h2c 协商，所以没开
- **分区配色**（2026-11-04）：按内容 kind 分色（和分类页签无关），闪念 170 松绿 / 项目 155 灰绿 / 八股 34 琥珀 / 算法 272 紫；
  面试（2026-11 新增）还没有自己的色相，沿用根上的默认 170（和闪念同色，待补）。
  容器上写 `data-area="note|project|bagu|algo|interview"`（`list.html`/`detail.html` 的 `.with-tree`、`explore.html` 的每个
  `<section>`、`explore-group.html`/`project.html` 的 `<main>`），里面用
  `hsl(var(--kh) var(--k-sat) var(--k-l-fg))` 现算；`--k-sat` / `--k-l-*` 是跟主题走的旋钮，在 `:root`、
  `@media dark`、`html[data-theme=light|dark|sepia]` 各写一份。
  ⚠ 别写成 `--kfg: hsl(var(--kh) …)` 再到处 `var(--kfg)`：自定义属性里的 `var()` 在声明它的元素上就替换完了，
  继承下去不会跟着 `--kh` 变，所有分区会全用一个颜色。钩子也别用 `data-kind`（树的行、评论锚点、高亮都在用）
- **正文提示块按提词分色**（2026-11-04）：`> ` 引用块由 `MarkdownRenderer.calloutTone` 看**第一段开头 12 个字**，
  给 `data-tone`：`warn` 注意/警告/切记/务必/别忘/踩坑/风险/小心（红）、`answer` 回答/答案/结论/总结（绿）、
  `example` 示例/举例/例子/代码/用法/使用方式（蓝），其余不给属性、走默认暖米。色相在 `app.css` 的
  `.markdown blockquote` 里按 `--ct` 现算，`--ct-bg-*` / `--ct-bar-*` / `--ct-fg-*` 是主题旋钮。
  只看开头是为了别把正文里顺带提一句「回答」的整段染绿
- **标签气泡的配色按词固定**：`GlobalModelAdvice.TagTone.of(词)` 把词哈希到 `t0~t7` 八个色调，模板写成
  `data-tone="${tagTone.of(t)}"`（`detail.html` 的 `.doc-tag`、`fragments/list.html` 的 `.item-tag`），
  色值在 `app.css` 里按 `--tc` 色相算（浅色纸感、深色压暗，五套主题各一份：浅色 / 深色 / 护眼 / 雾青 / 暖霞）。同一个词在哪个页面都是同一个颜色
- **正文末尾的「下一篇」**：按 `(sortOrder, id)` 在**同一个父级分类**里往后取一条（`PublicController.nextNoteOf`）；
  补充笔记不参与、锁着的条目不指过去；没有了就在页面上显示「已经是这个分类的最后一篇」。
  项目页（`project.html`）没有这个导航
- **项目阅读页**（2026-12-14）沿用标题、架构图、技术栈、背景、节点、结果和说明的顺序。
  `ProjectView.sectionText()` 在术语标注前提取中文冒号前的简短主题，标题与正文分别转义。没有短标题时保留全文。原文、编辑及出题材料保持不变。
  节点的序号和主题与右侧「注解」共用一行，正文和注解入口都可打开说明，术语单独触发浮窗。
  结果项共用一个浅色清单，说明按完整标题和摘要排成单列，窄屏不截字。
  正文里的反引号代码由 `ProjectView.inline()` 渲染成 `<code>`（**只认反引号，其余字符一律转义**，
  所以模板里能放心用 `th:utext`；别在模板里自己拼 HTML）
- **旧版正文页的三处外观**（2026-11-04 的历史记录。当前开发版采用单栏阅读，评论位于文末；以下为当时的 `app.css`）：① 正文整块垫一层比页面底色更浅的底
  （`--doc-bg`，浅色 `#fffefb` / 护眼 `#fbf6ec` / 深色 `#191b1a`，左右用 `margin: 0 -1.4rem` 撑出去，
  正文文字仍和标题左对齐）；② 右栏评论区左边一条 2px 竖线（`.cmt-pane` 的 `border-left`，
  高度固定一屏，所以线从上到下一贯到底）；③「下一篇」是固定 260×52 的小卡片，靠正文右边缘，
  标题再长也只走省略号，不跟着内容变宽
  **旧版曾要求改 css/js 同时升 `?v=`**，否则强缓存让浏览器永远跑老代码（2026-10-30 踩过：评论改了 4 版用户一直看不到）。
  **2026-11-05 找到真正的根因**：有缓存层（浏览器扩展、运营商缓存、旧 WebView）**按路径缓存、忽略 query string**，
  于是 `?v=` 升到第几版都没用——用户手里一直是第一次抓到的那份 css，只有 HTML（`no-store`）是新的。
  现在的兜底是 nginx 里给 `/app/(css|js)/` 单独一段 location，把 `Cache-Control` 换成 `no-cache`：
  浏览器每次都必须回源校验（有 `Last-Modified`，正常回 **304**，不重下内容，所以不拖慢首屏）。
  静态图片不走这段，仍然长期缓存。**别把这段拿掉**，否则「改了样式这边看不到」会复发；
  判断方法：页面里 `<link>` 是 v=N，但 `document.styleSheets[0].cssRules.length` 对不上、或某个新类名查不到
  ——就是拿到旧 css 了
- **前端公共小工具 `static/js/base.js`（2026-11-05）**：`window.App.csrf()` 现读 `<meta name="_csrf">`、
  `App.post(url, data, init?)` 发带 `_csrf` 的 urlencoded POST、`App.esc()` 转义 `& < >`。
  它挂在 `layout.html` 的 **head** 里第一个加载——放 foot 就晚了，页面自己的脚本已经在用。
  **别再在各个 js 里各写一份**：以前 7 个文件各有一份 CSRF 读取 / POST 拼装 / 转义，
  其中 `tree-admin.js` 和 `detail.js` 还在**加载时**把 token 存成常量，会话换新后那份就作废（403 的老坑）
- **正文渲染：一次解析 + LRU 缓存（2026-11-05）**：`MarkdownRenderer.render()` 一次解析同时产出
  `html` 和 `toc`（以前 `toHtml()` + `toc()` 各解析一遍长文）；结果按
  `术语表版本 + 正文长度 + CRC32` 缓存 160 条，`GlossaryService.version` 每次 `reload()` 自增，
  改了术语浮窗缓存自动失效。动渲染逻辑时注意：缓存命中路径上不能有副作用
- **删除线只认 `~~`（2026-11-09）**：`MarkdownRenderer` 里 `StrikethroughExtension.builder().requireTwoTildes(true)`。
  commonmark 的默认值是 `false`，也就是**单个 `~` 也算定界符** —— 正文里写「3~5 轮」「10%~20%」这种区间时，
  两个不相干的 `~` 会被配成一对，中间整段被 `<del>` 划掉（真出过，一整屏都带横线）
- **正文大标题可折叠（2026-11-09）**：`detail.js` 给每个 `h2[id]` 前面插一个 `.head-fold` 按钮，
  点一下把它到下一个 `h1/h2` 之间的兄弟节点加 `.sec-hidden` 收起，只留标题；折叠状态按笔记存在
  `localStorage` 的 `fold:<slug>`，从目录或 `#锚点` 跳进收起的一节会先展开，打印时全部展开。
  **按钮必须是 `<button>`** —— `doc-edit.js` 把正文折回 Markdown 时会跳过 button，
  换成 span 或伪元素会被写进正文源码
- **小标题级别是相对整篇的（2026-11-17）**：`MarkdownRenderer.normalizeHeadingLevels()` 在整篇
  一个 `##` 都没有时，把 `###` 及以下整体提一级。这类笔记的 `###` 本来就是文章分区，不提级就没有
  `h2` 的底边分隔线，和用 `##` 写的笔记并排看会显得平；同时有 `##` 和 `###` 的笔记不动，
  两级层级照旧（用户原话：「三级和二级同时出现岂不是会很混乱」）。提级发生在 AST 上，
  所以 TOC、锚点 id、折叠按钮都跟着走
- **列表页标签只查一次**：`TagService.load(ids)` 返回 `TagsAndCounts`（每个条目的标签 + 每个标签的条数），
  `listing()` 里卡片标签和筛选条共用一份；`of()` / `counts()` 留成薄封装给别处用
- **列表 / 目录 / 广场不读正文（`ContentCard`，2026-11-05）**：这些页面只显示标题、摘要、星级、标签，
  正文是表里最大的列（每篇几 KB 到几十 KB），一次要摆几百张卡片时白读一遍没有意义。
  `domain/ContentCard` 是同一张表的轻量视图（字段一样、少一个 `body`），
  `ContentItemRepository` 里几条 `findCards*` 都走同一个 `CARD_COLUMNS`
  （`select new cn.bytelove.notes.domain.ContentCard(…)`，JPQL 构造表达式，启动即校验），
  `NoteTreeService` / `SubGroupService` / `VisibilityService` 和模板都按它工作——
  取值器仍是 JavaBean 风格，模板里 `i.title` / `n.item.slug` 一行都不用改。
  **要正文的地方还是查 `ContentItem`**：正文页本身、编辑页、复制到我的空间、重新打标签。
  卡片附件上那个体积（「9.1 KB」）改成 `octet_length(body)` 一次查一批（`bodySizes`）——
  别为了拿长度把整篇正文读进内存，也别用 JPQL 的 `length()`（它数字符，中文会小三分之二）。
  实测见「量一下再改」那一节
- 评论是 `content_comment(item_id, user_id, parent_id, quote, body, anchor_kind, block_index, prefix, suffix, entry_kind)`：
  锚点两种粒度——`text`（选中文字，存原文 + 前后各 20 字）和 `block`（整段 / 代码块，存正文顶层块序号）；
  楼中楼用 `parent_id`，渲染最多两层。**评论按「最初来源条目」归并**：复制出来的副本沿 `copied_from_id`
  往上找根节点，所有人看同一串评论（否则每份副本各聊各的）
- **评论和注释是同一张表的两条线，靠 `entry_kind` 区分**（V22 加的列）：
  - `COMMENT`：文章评论区，整篇评 / 选中文字评 / 楼中楼，进 `#comments`
  - `ANNOTATION`：正文里**短虚下划线**（`.ann-mark`，`1px dotted`）。**2026-11-18 起一处的文字只留一条注释**：
    鼠标停在下划线上先浮出内容（`.ann-tip`，和术语解释同一套 `.gl-tip` 样式，**不显示作者和时间**，只给正文）；
    点一下打开 `.ann-pop` 改这一条——输入框预填原内容，按钮是「删除 / 取消 / 保存修改」，没有「发表」；
    只有新选中一段没注释过的文字、点工具条「注释」时才是空输入框 +「发表」
    - 改内容走 `POST /comment/{slug}/{id}/edit`（`CommentService.update`，作者本人或管理员，带 `item_id` 校验，
      防止拿别人的 id 改到别的文章里去）；上限同 `MAX_ANNOTATION`
    - 数据渲染在 `#annotations`（hidden）里当数据源，表单 `.ann-form` 带 `entryKind=ANNOTATION`
  - 选中文字后工具条给三个按钮「评论」「注释」「高亮」，走 `comments.js` 里各自的 handler；评论 / 注释两种标记互不嵌套
    （`markText` 的 walker 同时跳过 `.cmt-mark` 和 `.ann-mark`）
  - 服务端 `addComment` 收 `entryKind`：注释必须带 `quote`（没有落点画不出下划线，直接忽略）
  - 两条线共用 10 秒一条的限流、脏话挡板。**字数上限按 kind 分开**（2026-11-02 收口）：
    评论 500 字（`MAX_COMMENT`，前端输入框也是 `maxlength=500`）、注释 2000 字（`MAX_ANNOTATION`，
    前端也是 2000）；服务端按 `entryKind` 选上限后 `substring` 截断，所以绕过输入框直接 POST 也写不进长评论。
    实测：700 字的评论落库是 500，700 字的注释原样 700
  - **写什么进哪条线**：评论只写「对这一段有疑问 / 一点小见解」这种短的；长解释、补充、贴代码走注释。
    2026-10-30 已经把当时所有 `COMMENT` 行改成了 `ANNOTATION`
    （`update content_comment set entry_kind='ANNOTATION' where entry_kind='COMMENT'`），因为那些内容全是长解释
- **重点高亮（V24）**：`content_highlight(item_id, user_id, quote, anchor_kind, block_index, prefix, suffix, color)`，
  锚点和评论同一套（原文 + 前后各二十字 + 块序号），颜色五种（yellow/green/blue/pink/purple）。
  **只给标的本人看**：查询一律带 `user_id`，别人打开同一篇看不到。同一段再标一次是换色（服务端按
  锚点去重，不会叠两层）。正文里的底纹用 **CSS Custom Highlight API** 画（`CSS.highlights` + `::highlight(hl-*)`），
  不往 DOM 里塞 span——评论 / 注释已经在正文里套 span 了，再套一层容易把它们的选区结构弄坏。
  ⚠ **`::highlight()` 伪元素不认 `var()`**（自定义属性不会带进高亮伪元素，写了就是空值、页面上一点底纹都没有，
  2026-11-02 踩过）：颜色由 `comments.js` 从 `:root` 读出 `--hl-*` / `--accent-soft` 写成实体值的 `<style>`，
  切主题时重写。点击已标文字浮出换色 / 删除的小面板（点位置靠 `caretRangeFromPoint` + `Range.compareBoundaryPoints` 判定）
- **正文自动围代码块的判据**（`MarkdownRenderer.fenceBareCode`，2026-11-02 全站体检后收紧）：
  去掉列表符号后不含中文、长度 ≤200、含 `; { } ( ) =` 之一，或以 `//` `#` `--` `/*` `@` 开头；**连续 ≥3 行**才围。
  另外三条别再改回去：① Markdown 的图片 / 链接 / 表格行**不是代码**（以前 Redis、MySQL 两篇里成组的截图被围成
  代码块，页面上是 `![](...)` 字面量）；② JSON 的键值行、单独一行括号**算代码**，且要先于「含中文就不算」判断
  （`"id": 202,   // 活动ID` 这种行尾中文注释是正常写法）；③ 行尾注释（`code; // 说明`）先摘掉再判中文和长度。
  只围 2 行会把「1kb = 1024byte。」这种并列的两条换算误收进去，所以阈值是 3
- **代码块的高亮和保存**（2026-11-04）：`code.js` 给每个 `pre > code` 加语言条 / 行号 / 复制按钮，
  并把**每一行包成 `<span class="line">`**；token 分七类（`.tok-k` 关键字 / `.tok-t` 类型 / `.tok-f` 函数名 /
  `.tok-s` 字符串 / `.tok-n` 数字 / `.tok-c` 注释 / `.tok-a` 注解），颜色是主题块里的
  `--code-kw|type|func|str|num|cmt|ann` 七组值（浅色 / 护眼 / 深色各一套）。
  **高亮时把原文挂在元素上**：`pre.dataset.raw`（原始代码）+ `pre.dataset.lang`（语言），
  保存序列化时 `codeText()` 优先读它——显示 DOM 怎么改都不影响落库的数据。
  ⚠ 行是 `<span>`，换行只在 CSS 里：**绝对不要退回 `textContent`**，那会把整段代码粘成一行；
  只有拿不到 `dataset.raw`（没走过高亮的块）才按 `.line` 逐行拼，再不行才按 `<br>` / 块级元素兜底。
  `.code-head`（语言条 + 复制按钮）是界面不是正文，序列化时要跳过。
  自测：`deploy/test-body-save.py <base> <path>`（`NOTES_USER` / `NOTES_PASS` 走环境变量）——
  拦掉写库请求、敲一个字触发自动保存，比对页面与保存内容里每块代码的行数；第二遍会先拆掉
  `.line` 的 class，专门验证序列化没有依赖显示结构
- **往正文里粘贴**（`doc-edit.js` 的 paste）：剪贴板带 `table / pre / ul / ol / h1-6 / blockquote / img`
  就先把 HTML 洗一遍再 `insertHTML`（只留结构标签，丢掉来源页的底色、宽度、外层 div、脚本、按钮），
  页面当场就是表格 / 代码块的样子，保存时 `toMarkdown` 再按结构序列化；没有结构才退回纯文本。
  以前一律只取 `text/plain`：从 AI 对话粘表格会挤成一整行，粘代码只会是普通段落

- 术语浮窗是另一套（tooltip）：`.markdown .gl[data-tip]` + `detail.js` 的 `.gl-tip`，鼠标悬停显示、灰色长虚线，
  跟注释的松绿点线不是一回事。**解释存在 `glossary_term` 表**（V25，第一次启动用 `resources/glossary.json`
  播种，表非空就不动），所以能在页面上直接改：
  - 管理员点正文里带解释的词 → `.gl-edit` 浮出「术语 / 语境关键词 / 解释」+ 保存·删除·新增；接口在
    `GlossaryEditController`（`POST /glossary`、`POST /glossary/{id}`、`POST /glossary/{id}/delete`，非管理员 403），
    入口靠 `layout.html` 里的 `<meta name="glossary-endpoint">`（只有 `glossaryAdmin` 才渲染）
  - **语境关键词（`sense`）**：同一个词可以有多个义项，只有关键词出现在**这一段的正文**里才命中那一条；
    一个词只有语境义项、又一条都没命中时宁可不标。这是为了「标签」这种词 —— Redis 段落里是 hash tag，
    模型段落里才是 label，以前一套解释套全站，在 Redis 的 Hash 结构里弹出来的是模型的 label（2026-11-02 用户指出）
  - 改/删/新增完页面会 `location.reload()` 一次（术语可能改名、新增的词要重新包标记）
  - **用 psql 直写 `glossary_term` 不生效**：`reload()` 只在 `GlossaryService` 的 add / update / delete 里调
    （页面上的编辑走的就是这条），没有定时刷新；直写 SQL 之后要么 `systemctl restart notes-app`
    （测试环境是 `notes-app-dev`），要么**以管理员身份在术语接口上保存任意一条**（`POST /app/glossary`，
    add 会 upsert 并整表 `reload()`，不用重启）—— 2026-11-11 加「意图定义」、2026-11-17 批量补术语时都踩过

- **名词着色（2026-11-16）**：正文里的词按词上色，不落库、不改数据，全在渲染 + CSS 里做：
  - `MarkdownRenderer` 里两类节点：`TermNode`（配了解释的词，输出 `<span class="gl tN" data-tip …>`）、
    `EnNode`（没配解释的英文词，输出 `<span class="en tN">`）。档位 `t0–t5` 由 `toneOf(word)` 算，
    **同一个词永远同一档**；代码块、行内代码、标题、链接文字都不上色（链接本来吃强调色）
  - 颜色不写死：`app.css` 的 `--t-h-0..5` 给六个色相，`--tone-s / --tone-l-fg / --tone-l-bg` 给明度，
    每套主题各一份。**显式主题块里必须重新钉住这三个明度**：不然系统是深色时，`@media (prefers-color-scheme: dark)`
    里那套浅色明度会漏到「浅色 / 护眼」主题上，术语会变成淡色（第一版就踩了）
  - 阅读设置里「名词着色 开/关」（`localStorage.terms = 'off'` → `html[data-terms='off']`）只去掉颜色，
    虚线保留，悬停照旧能看解释
  - 词表在 `EN_STOPWORDS`：the / and / of 这类虚词和单字母不上色，否则满屏花

- **「⋯」功能菜单（2026-11-16）**：`static/js/act-menu.js` + `app.css` 里的 `.act-menu-wrap / .act-menu / .act-item`。
  正文页顶部和 `#doc-acts` 菜单都有收藏入口，菜单还提供加书签和插入笔记卡片。编辑页把插入图片 / 整理排版 / 还原收进 `#md-acts`。
  用法：`<button data-act-menu="菜单id">⋯</button>` + `<div class="act-menu" id="菜单id" hidden>`。
  `rate.js` 会同步两个收藏按钮。收藏和评分先显示本次选择，同一操作的写入按顺序确认，连续点击以最后的选择为准。返回 204 表示保存成功，最终写入失败时恢复到上次确认的状态，并提示重试。
  脚本显式提交 `starred=true|false` 到 `POST /star/{slug}`，重复提交同一个值时收藏状态一致。普通收藏表单和书签表单仍支持提交后跳转。
- **编辑器粘贴与整理排版（2026-11-16）**：`static/js/editor-paste.js`（挂在 `admin/form.html` 的 `#md-source` 上）
  1. **粘贴富文本**：剪贴板里有 `text/html` 时用 `DOMParser` 转 Markdown（h1–h6、ul/ol 嵌套、pre 代码块、strong/em/code/a/img、br 转硬换行），
     没有 HTML 的纯文本保持原来的行为。**不要只取 `text/plain`**：网页复制过来的换行会变空格、列表符号和编号全丢，
     2026-11-16 在八股 `bagu-mysql-025-detail` 上踩过（三条 `1.` 粘连成一大段）
  2. **整理排版**：只做结构还原——补列表符号、把「编号标题 + 第一句」粘成一行的拆开、编号重排（1 1 1 → 1 2 3）、
     短标题行升成 `## n. 标题`、`总结/小结` 转 `## 总结` + 列表。**不改文字**，且按钮旁有「还原」能退回
  3. 测试方式：`node --check` 查语法；tidy 用 node 直接跑（把绑定段落切掉再 eval）；粘贴转换用无头 Chrome 打
     `print-to-pdf` 再用 `pymupdf` 提取文本核对（`--dump-dom` 在这个环境里出不了内容）
- **设置页**：`/settings`（`SettingsController` + `settings.html`）分为「外观与背景」「阅读与目录」「浮动按钮」「番茄钟」「笔记分类」。页面单独加载 `css/settings.css` 和 `js/settings.js`。导航入口在 `layout.html` 的 `header-tools` 中，head 脚本在首屏前恢复主题、纹理和阅读偏好。笔记分类保存在数据库，显示偏好沿用原有 localStorage 键。
- **长段落轨道（2026-11-16）**：`MarkdownRenderer` 的 AttributeProvider 给**顶层** `Paragraph` 打 `md-long`（`textOf(node).length() >= 180`），CSS 用 `border-left: 2px` + 负外边距把轨道放进留白、正文位置不变。只认顶层段落：引用块、列表项、表格本来就有框，不重复加；180 字以下不受影响（`LONG_PARAGRAPH_CHARS`）

- **正文对齐与缩进（2026-11-16）**：`.markdown p` 用 `text-align: justify` + `text-justify: inter-ideograph`（中文按字对齐，右边缘不参差）；`.markdown > p` 首行缩进 2em，只给顶层段落，列表/表格/引用里不加。开关是 `html[data-indent='off']`，对应阅读设置里的「首行缩进」（localStorage `indent`，默认开）
- **正文排版（2026-11-16）**：`.markdown` 行距 1.9（中文长文），`p` 段间距 1.7rem（比一行高，段落才不糊成一块），`ul/ol` 1.25rem。改这几个数要连同「长段落轨道」一起看——段距大于行距才有分块感

- **主题与背景（2026-11-16）**：现在是五套主题（`light` / `dark` / `sepia` / `mist` 雾青 / `dusk` 暖霞），
  全部是 `html[data-theme='…']` 上的 token 块，切主题 = 换一组 CSS 变量，不改任何组件
  - 背景纹理三档：`html[data-bg='paper' | 'grid' | 'aurora']`，全部用 `background-image` 的渐变生成，
    **不加载任何图片**；浓度由 `--tex`（0–100，滑杆）控制，`--tex-k` 是给深色底压一档的系数
  - 渐变（`aurora`）只取当前主题的 `--accent` / `--accent-2`，**不要跨色相**：第一版用了六个术语色相，
    在暖色主题里会出现冷紫光晕，很难看
  - 正文卡片（`.doc` / `.panel`）自带 `--doc-bg`，是**不透明**的：纹理只在页面四周留白处露出，
    这是可读性的底线（参考 scrim 那套做法：背景图/纹理不能压过正文对比度）
  - 设置全在 `localStorage`：`theme` / `bg` / `bg-strength` / `terms`；`layout.html` 的 head 里那段内联脚本
    负责首屏前就贴上属性，避免闪一下

- **星级（V26）**：`content_item.rating`（0 = 没评，1–3）。改星级由 `RatingService` 的 SQL 直写，
  **不碰 `updated_at`** —— 列表是按 `updated_at` 倒序排的，标个星就把这条顶到最前，翻着翻着顺序就乱。
  列表卡片右侧和正文标题下面都能点：点第 n 颗 = n 星，再点当前那颗 = 清回 0；列表里鼠标停在哪张卡上按
  `1` `2` `3` 打星、`0` 清空（`rate.js`，左侧目录里同一篇的星跟着刷新）。`POST /rate/{slug}` 只允许改
  自己名下的条目，别人的内容 403。筛选：`?rate=star|3|2|1|0`（收藏 / 三星 / 两星以上 / 一星以上 / 没评），
  **只筛卡片，左侧目录整棵不动**。初始值来自《复习重点》原文档题目后面的 ☆☆☆，按标题回填
  （一次性 SQL 存在 `_publish/rating-backfill-2026-11-02.sql`）。

- **自动标签（V27）**：`content_tag(item_id, tag, score)`，词表在 `resources/tags.json`（20 个标签，
  写成 `{标签: [关键词…]}`）。打分规则：标题命中 3 分、正文命中 1 分（同一个词在正文里最多算 3 次），
  够 3 分才挂，最多 5 个；**英文缩写按左边界匹配**（`(?<![a-z0-9])`），否则 `ES` 会命中 `false`、
  `AI` 会命中 `wait`。触发点：后台新建/保存、导入脚本（走同一张表单）、`POST /admin/retag`。
  **改完 `tags.json` 必须重新部署 + 调一次 `POST /admin/retag`**（带登录会话、CSRF 一起提交，
  重算的是当前登录账号名下的所有条目），否则存量 `content_tag` 还是旧词表算出来的。
  这个接口**不出现在页面上**（2026-11-03 把管理页那个「重新打标」按钮拿掉了：日常保存会自动重算当条，
  用户根本用不到），要刷的时候用 curl 打接口，或者按 `TagService.compute` 的规则直接写 `content_tag`。
  筛选：`?tag=Redis`，可以跟 `rate` 叠着用；标签条数按「当前星级筛选后」的集合算。

- **正文编辑器**：正文页标题下面那排有「编辑」（只对自己内容显示），链接带 `back=<文章路径>`。
  编辑页左写右预览（`admin-editor.js`）：预览打 `POST /admin/preview`，用的是**服务端同一个
  `MarkdownRenderer`**，不是前端另写一套渲染；保存后 `redirect:` 到 `back`，所以改完直接回文章页看到效果。
  `back` 只收站内路径（`safeBack` 挡 `//` 和 `://`）。插图走 `POST /admin/upload`，使用 CSRF 请求头。编辑器与 AI 上传共用图片存储服务。新图从上传起绑定作者；旧图迁移按原笔记引用归属，缺失或归属不明时拒绝读取。原有图片链接由应用校验权限后返回，响应禁止缓存。上传上限在 `application.yml`（`spring.servlet.multipart.max-file-size: 8MB`）。

- **AI 接入（V28）**：目标是「跟 AI 聊完 → 让它整理成 Markdown → 直接存进站里」。
  - **个人 token**：`app_user.api_token_hash / api_token_hint / api_token_created_at`，
    明文只在「我的 → AI 接入 → 生成 Token」那一刻显示一次，库里存 SHA-256（高熵随机串，不用 bcrypt）；
    重新生成会把旧的顶掉，撤销就是清空这三列。
  - **接口**：`/app/api/ai/**`，认证一律 `Authorization: Bearer <token>`，**不走会话 cookie**。
    `SecurityConfig` 里 `/api/**` 和 `/mcp` 是 permitAll，鉴权在 `AiController.requireUser()` 自己做；
    这两个前缀**排除了 CSRF**（机器调用没有 cookie 可伪造），主站表单照旧校验。
  - **两个 MCP 壳**：远程 `POST /app/mcp`（`McpController`，JSON-RPC：initialize / tools/list / tools/call，
    protocolVersion 2025-06-18，直接回 JSON 不用 SSE）；本地 `mcp/notes-mcp.mjs`（零依赖 Node，stdio，
    只读 `NOTES_BASE` + `NOTES_TOKEN`），客户端配置写法在 `mcp/README.md`。
  - **页面上的 MCP 地址走配置**：`notes.mcp-url`（环境变量 `MCP_URL`），两套 `app.env` 里现在都是
    `https://byte-love.cn/app/mcp`（换域名之前是 `http://47.104.210.93:8080/app/mcp`）。不配的话才按当前
    请求的域名端口拼——测试站会拼出 `:8180`，那条地址复制给 AI 就打到测试库上去了。改这一处就行（两个
    `app.env` + 重启），页面上「复制」出来的就是它。
  - **每个工具都必须写全 `inputSchema`，哪怕没有参数**：`{type:"object", properties:{}}`，
    不能用空对象 `{}`。2026-11-04 就栽在 `notes_folders` 传了 `Map.of()`：客户端连上之后
    `tools/list` 校验失败（`Invalid input (at tools.0.inputSchema.type)`），**六个工具一个都注册不上**，
    看着像「MCP 配错了」。`tools/list` 不校验 token，自查一条命令就够：
    `curl -s -X POST https://byte-love.cn/app/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`
    —— 把每个 `inputSchema` 里的 `type` 和 `properties` 看一遍。
  - **`/mcp` 的入口故意不用 `@RequestBody`**（2026-11-04 改）：客户端可能发单条 JSON-RPC、也可能发**批量数组**，
    还可能不带 `Content-Type`、或者只声明 `Accept: text/event-stream`。走 MVC 的参数解析和内容协商时，这几种
    分别被拦成 **400 / 415 / 406 的整页 HTML**，AI 那边只看到「400 错误页面」，从报错里看不出原因
    （同事接客户端时就被这个挡住，看着像 token 不对）。现在 `McpController.rpc` 自己读原始字节 +
    `ObjectMapper` 解析：单条和批量都回 JSON，解析失败回 `-32700`、不是对象回 `-32600`，一律 200。
    改这里时别退回 `@RequestBody`。批量里若只有通知（没有 id），按协议回 202。
  - **可见性必须由用户决定**：`note_create` 的 `visibility` 是必填参数，传空服务端直接 400，返回里明说
    「先去问用户」。三档含义见 `Visibility` 枚举；`MEMBER` 是「用户把链接发给别人、对方登录后才能看」，
    **不进技术广场**（广场以后只收 `PUBLIC`）。改可见性语义先读 `VisibilityService`——别人能不能看还有
    `recommended` 这道门，别只看 visibility。
  - **危险操作由服务端拦，不靠 AI 自觉**：`note_update` / `note_delete` 少 `confirm: true` 直接拒绝；
    覆盖前把旧版本写进 `content_revision`。新建永不覆盖（slug 由服务端生成 `ai-YYYYMMDD-xxxxxxxx`）。
  - **查重只提示不执行**：`similar` 用标题二元组 Jaccard（阈值 0.5），最多 3 条，让 AI 拿去问用户；
    别改成自动覆盖。
  - **限流**：每人 10 分钟最多 60 次写操作。上传走 `/api/ai/upload`，与正文编辑器共用受控的配图读取入口。

- 「加入我的空间」是**幂等**的：`copyTo` 先查 `(owner_id, copied_from_id)` 有没有复制过，有就返回 0；
  页面上已加入的卡片显示「已加入」。重复复制产生的脏数据用
  `partition by owner_id, copied_from_id` 保留最小 id 清掉
- 403 分两种原因：没登录（提示「需要登录」）和登录了但没权限（提示「只有作者本人能看」）。
  原因由 `PublicController.forbidden(reason)` 挂在 request 的 `errorReason` 上，`AppErrorController` 据此换文案
- 更新日志**一天一个版本**（不是一次改动一个版本），当天的新增功能写在「新增功能」小节；
  修复 / 优化 / 清理收进「修复与优化」小节，页面上默认折叠（`details.cl-fold`）
- 版本号按改动量加：很少 → 末位 +1（`1.0.1`），较多 → 中间位 +1（`1.1.0`），全新版本才 `2.0.0`；
  同一天只用同一个版本号
- `ChangelogService.releases()` 的分组键是 **`released_on + version + title`**：同一天同一个版本的行
  `title` 必须一致，后补条目时 `title` 留空会在页面上多出一个同名版本块（2026-10-30 出现过一天两个 v1.1.0）。
  补条目要么照抄标题，要么插完跑一次
  `update changelog_entry set title = '...' where version = '...' and coalesce(title,'') = ''`
- **`hidden` 属性要靠 `app.css` 开头那条 `[hidden] { display: none !important }` 才真生效**：
  组件自己写了 `display: flex` 的（`.cmt-tool`、`.cmt-anchor-chip`）会把浏览器默认的
  `[hidden] { display: none }` 盖掉，属性设上了、元素还在屏上（2026-10-30 就踩了：评论工具条、
  引文小框一直不消失，前端量 `el.hidden` 却是 true，误判了两轮）。以后新增带 `display` 的浮层
  要记得这条全局规则，别删
- **前端改动要量渲染结果，不能只量 DOM 属性**：判断「收起来了没有」用
  `getComputedStyle(el).display === 'none'` / `el.offsetParent === null` / `document.elementFromPoint`
  实际命中的元素，必要时截一张图；只读 `el.hidden`、只读 JS 返回值都会骗人
- **列表页是「两级」结构，改样式前先看这段**（2026-11-02 定的）：
  - 一级 = 分组标题条（`.item-group-toggle`：`bg-2` 底 + 描边 + 圆角 12 + 计数胶囊），整行可点；
    收起后退成一张两行的卡片（上行：三角 + 标题 + 右侧条数；下行：这组前两条标题的预览），
    跟同样收起的其他分类并排成多列（宽屏 3 列）
    （见下面「收起的一级排成卡片网格」）
  - 二级 = 该组卡片的**筛选标签**（`.subgroup-chip`：胶囊 + 计数），**永远有一档选中**（服务端先把第一档标 `on`），
    所以点开任何一组看到的都是卡片，不会再出现「点开是又一层分类列表」
  - 二级档位由 `SubGroupService` + `resources/subgroups.json` 算：按分组 slug 配 `{name, words}`，
    顺序匹配「标题 + 摘要」，命中第一个词就归那档，都没命中归「其他」；**只有该组条数 ≥ 13 且配了规则才拆**，
    只拆出一档就不拆。加新组只要往 json 里加一段，不用动数据库
  - 展开状态：一级记 `group-fold:<组标题>`，二级记 `sub-open:<组标题>`（存 chip 的 `data-chip`）
  - **收起的一级排成卡片网格**（2026-11-02 定的）：分组外层是 `.group-grid`
    （`repeat(auto-fill, minmax(min(300px, 100%), 1fr))`，窄屏一列，宽度上限和条目列一样是
    `min(1160px, 96%)`）；`.item-group` 默认 `grid-column: 1 / -1` 占满整行，
    挂了 `.folded` 才回到网格里跟别的分类并排。
    卡片本体是 3 列 × 2 行的 grid：`三角 / 标题 / 条数` 在上，`.item-group-preview` 在下（跨到右边缘）。
    所以：**新增页面渲染 `groupSections` 片段的，外面要包一层 `.group-grid`**，
    否则「加载更多」插进来的新分组不会进网格；`.list-more` 锚点已按 `grid-column: 1 / -1` 处理
  - **目录（`is_folder`，V29）**：勾上「当目录用」的条目只做分类，`PublicController.listing` 里
    不进 `leaves`（所以不占卡片），但 `groups()` 会给它留一个空分组——新建完立刻能在列表上看到
    「Python 0 条」。有子条目时跟普通分类一样是分组标题。`body` 允许为空（`ContentForm.body` 去掉了
    `@NotBlank`，由 `AdminController` 按 `folder` 判断）。
    - **四个入口**：左树顶上那一行的「+」（`tree-head`，加到最外层）、每行末尾的「+」（加到这一行下面）、
      行末「⋯」菜单里没有新建、`/admin` 右上角「新建」（带全部字段的表单）。
      前两个走 `POST /admin/quick`（只收 title / parentId / kind，slug 自动生成 `f-YYYYMMDD-xxxxxxxx`、
      正文留空、排在同层最后），页面上是就地弹一个输入框，回车提交后整页刷新；`/admin/new` 那个表单
      留着给需要填正文 / 摘要 / 项目字段的场合，也会按 query 预填类型 / 父节点并算好 sortOrder
    - **行末「⋯」菜单**（`tree-admin.js`）：重命名（`POST /admin/{id}/rename`，只改标题不动 slug）、
      编辑（跳编辑页）、复制链接、删除（`POST /admin/{id}/delete`，**连子节点一起软删**，
      不然会留下父没了、子挂在树顶的孤儿）
    - **AI 也能建目录**：`note_create` 带 `folder=true`（`body` 可空），返回的 slug 直接拿去当
      下一次 `note_create` 的 `parent`；`notes_folders` 现在也把「空目录」列出来（以前只列当过父节点的）
  - **补充笔记（`supplement_of_id`）不单独占位置**：列表里并进「本体」那张卡片的内嵌附件行
    （`.card-attach`），左树里直接不渲染它，正文末尾给一张附件卡（`.attach-card`），
    补充笔记页标题下面给一条「本体」回链（`.doc-origin`）。层级上原来的约定是同级（`parent_id` 相同），
    但渲染只看 `supplement_of_id`，表单也不动 `parent_id`，所以别把它当硬约束
    - **怎么挂（2026-11-03 起在编辑页里直接写，不用再写 SQL）**：编辑 / 新建页最底部（正文下面）有「补充笔记」——
      一个标题输入框 + 一个正文文本框，当场写一段（通常是把 AI 整理好的整段贴进来）。保存时
      `AdminController.applySupplement` 把它建成挂在本文下面的一篇：标题留空取正文第一行（去掉 `#` `*` 这些记号），
      slug 是本体 slug 加 `-detail`（重名往后挂数字），`kind` / `visibility` / `sort_order` 全部跟本体走；
      已经挂着的那篇就地更新（改标题、正文、类型、可见性）；文本框清空再保存，就把原来那篇挪进回收站。
      行末「?」里有说明和一张卡片示例图（`static/img/guide/attach-card.png`，走 `data-help-img` 塞进浮窗，见本段最后一条）
    - 关系记在**生成的那一篇**上（`supplement_of_id` = 本体 id），`parent_id` 抄本体的父节点。
      渲染只看 `supplement_of_id`（`PublicController.attachedNotesOf`），所以层级怎么放都不影响卡片出不出现
    - **卡片只在同类型之间渲染**（附件卡和列表内嵌行都按 `kind` 取兄弟条目），所以补充笔记的 `kind` 跟着本体走；
      编辑时改了本体的「类型」，挂在它下面的那篇也会跟着改，不会变成「有记录但页面不显示」
    - 附件卡 / 内嵌行上那个体积（`9.1 KB`）是 `PublicController.sizeOf()` 按正文 UTF-8 字节折算的，
      只做量级参考；行号的来源见下面「左树每行带行号」那条
    - **`?` 浮窗可以带图**：`layout.html` 的 `foot` 里那段脚本除了 `data-help`（一句话）还认 `data-help-img`
      （站内图片地址），有图时给 `.gl-tip` 加 `has-img`（宽度放到 640px）并在文字下面插一张图；
      图加载完会重新摆一次位置，`img.complete` 那句别删（缓存命中时 `load` 不会再来）
  - **左树样式**（2026-11-02 改）：不再画整列竖线 + 每行短横线（`.tree ul` 的 border-left 和
    `li::before` 都删了），层级靠缩进 + 字重；行是圆角 8 的块，hover 浅底、当前项浅底 + 强调色 +
    左侧 2px 强调色；二级条目长标题用悬挂缩进（`padding-left` + 负 `text-indent`）对齐
  - **左树 2026-11-16 又改了一次**（现役状态）：组与组之间的 `margin-top`（0.85rem）和 `border-top` 分隔线全去掉
    （用户原话「每个分类之间间隔大、单调」），每组占高 55px → 31px；改成「顶层分类前面一个 6.4px 色点
    + 条数默认隐身、hover 或当前项才显示」。色点只在 `.tree-pane > .tree > li > .tree-row` 这一层画
    （递归片段里每一层 `<ul>` 都带 `.tree`，不限定就会给子项也点上），颜色来自
    `NoteTreeService.Node.hue()`（slug 哈希 → 0–359，同一个分类永远同色），模板里写成 `th:style="|--h:${n.hue()}|"`
    **历史矛盾**：2026-11-02 用户曾要求保留逐行分隔线（当时说「这是要的效果，别当 bug 修」），11-16 改口要去掉；
    两个说法冲突，**以 11-16 为准**
  - **左树每行带行号 + 分组带条数**：行号来自 `NoteTreeService.Node.ordinal()`（同一个父节点下
    只给叶子连续编号，分组不占号），模板里 `#numbers.formatInteger(n.ordinal(), 2)` 补成 01；
    分组标题右侧 `#lists.size(n.children)`（lazy 的那种节点子列表还没渲染，不显示）。
    叶子行的 padding-left 是 2rem、text-indent -1.4rem，正好让号在 0.6rem 起、标题和折行对齐到 2rem。
    **行号是个人偏好，不是单条菜单里的事项**（2026-11-16：原来放在只对某条生效的「⋯」菜单里，被否）：
    开关在设置页 `设置 → 阅读与目录 → 目录序号`（`localStorage['tree-num']`，默认开），关掉时 `html[data-tree-num="off"]`
    隐藏 `.tree-num`，同时把 `padding-left` 收回 0.6rem、`text-indent` 归零，标题不会留个空槽。
    分组条数只在 hover / 当前分类时显示（纯 CSS，见 `.tree-count` 的 opacity）。
    **分组标题不带折叠箭头**（2026-11-16 用户明确「不需要箭头」）：`::before` 那条箭头已删除，收/开照样点标题；
    组标题的 `padding-left` 跟着收到 1.15rem，紧跟在色点后面
  - **逐行分隔线（历史）**：2026-11-02 用户要求保留 `border-top` 的逐行线（`fragments/tree :: nodes`
    是递归片段，每层 `<ul>` 都带 `.tree`，所以子层也会有线）；**2026-11-16 要求全部去掉**，
    `border-top` 和组间 `margin-top` 都已删除 —— 这块前后被来回改过三次，要动先问
  - **确认弹窗一律用站内的 `uiConfirm`**（`static/js/confirm.js`，全站已加载；表单/按钮上写
    `data-confirm="提示语"` 也行，JS 里 `await uiConfirm('提示语')`）：`window.confirm()` 是浏览器原生弹窗，
    配色字号都不受控，用户明确否过（2026-11-16，正文页「整理排版」弹了一个原生框，被要求去掉）
  - **左树字号/行距固定值**：叶子 0.83rem、行高 28px、上下内边距 0.22rem、悬挂缩进 `padding-left:2rem`
    + `text-indent:-1.4rem`；行号 0.66rem（宽 1.1rem）；一级分组 0.9rem、二级分组 0.85rem。
    2026-11-02 试过整体 ×1.15，被否（太挤、换行多），已还原
  - **单行加粗的引用块**（`> **回答流程**`）当标签用：`.markdown blockquote:has(> p:only-of-type > strong:only-child)`
    收窄内边距 + 纵向居中（`display:flex; align-items:center`）、**横向仍然左对齐**（试过居中，
    用户明确要左对齐）。用 `:only-of-type`——当初是因为注释功能会往引用块里插一个「＋」按钮，
    用 `:only-child` 永远匹配不上（踩过一次，规则写了页面没生效）。那个「＋」按钮 2026-11-09 已去掉，这行保持原样，历史原因记在这里，免得有人改回 `:only-child` 再踩一次
  - **正文里的三种下划线别撞**：评论 = 1px 实线（强调色 35% 透明，`color-mix`）、注释 = 1px 点线、
    术语浮窗 = 1px 灰虚线；评论不再铺半透明底，避免干扰阅读
  - **页面底部留白**：`.with-tree` 的 `padding-bottom` 是 **3.6rem**（2026-11-02 加）。这站
    **没有可见页脚**（`foot` 片段里只有脚本），改回 0 的话滚到底时最后一个元素（正文末尾的附件卡、
    列表最后一行卡片）会贴着视口底边，看着像被切掉
  - **预览行来自 `ItemGroup.preview`**：`PublicController.previewOf()` 取该组前两条的标题拼成
    `A · B`，收起时显示、展开时整条藏掉（`.item-group:not(.folded) .item-group-preview`）；
    组里只有一条就是一行标题，标题为空串时这一行不占位
  - **坑一：Thymeleaf 的 `th:replace` 优先级高于 `th:each`**。写
    `<th:block th:each="i : ${items}" th:replace="~{... card(${i})}">` 时 fragment 里拿到的是 null
    （列表页 500，报 `Property or field 'id' cannot be found on null`）。必须拆成两层 th:block
  - **坑二：折叠外层要包一个容器**。`.item-group.folded .item-list { display: none }` 只盖得住卡片，
    二级标签行不在 `.item-list` 里，所以二级内容整体包在 `.item-group-body` 里，靠
    `.item-group.folded .item-group-body { display: none }` 一起收掉
  - **坑三：条目列在分组里会缩两次**。`.with-tree .item-list` 本来就限了 `min(1160px, 96%)`，
    分组外层再限一次就变成 96% 的 96%，卡片比上面的条带窄一圈，所以
    `.group-grid > .item-group .item-list { max-width: 100% }` 要留着（实测外层和内层都是 745px 才对齐）
- **改完要看响应时间**：`bash /opt/deploy/measure.sh dev [轮数] [路径…]`（服务器上跑，**登录态**，
  默认打 14 个页面；采样前先整体预热 15 轮，报 p50/p95、TTFB、HTML 字节数、卡片数和标签数；
  源码 `deploy/measure.sh`）。2026-11-05 测试环境热态基线：`/guide` 4ms、`/memo` 11ms、`/trash` 10ms、
  `/algo` 16ms、`/changelog` 17ms、`/admin` 19ms、`/projects` 21ms、`/bookmarks` 13ms、`/me` 29ms、
  广场分组页 33ms、正文页 38ms、`/explore` 44ms、`/notes` 37ms、`/bagu` 50ms；
  只改了一处想单看它，就把路径传在后面（`measure.sh dev 20 /app/bagu`）。
  **不预热时这套数字会翻 3~5 倍**，别拿冷启动的数字下结论
- `app.sh` 部署完会自己把 4 个列表页 + 一篇正文各打 5 遍**预热**——JVM 刚起来头十几次请求是解释执行的，
  慢 5~10 倍（实测 2.7s / 850ms / 500ms 一路降到 80ms），不预热的话「刚发布完打开就很慢」
- `/admin` 现在登录就能进，默认只看到自己的；管理员额外能看到全部
- 更新日志（`/changelog`）是手写的发版说明，存在 `changelog_entry`，只有管理员能写
- 缩略图和更新日志里没有「内容动态」那个页面了（2026-10-29 去掉）
- 注册开关：`/opt/apps/notes-app-test/app.env` 里的 `REGISTER_ENABLED=false` 关掉（关掉后 `/register` 直接 404），同 IP 每小时最多注册 3 个
- 会话超时 24h，另有 remember-me 30 天：**重启进程不会把用户踢下线**（会话本身在内存里，重启会清空，靠 cookie 自动恢复）

## 笔记分类（`/app/c/<slug>`）

「我的笔记」上面的那排页签，2026-11-20 起是每个用户自己的一组分类，不再写死五个分区：

- **表结构**（`V32__category.sql`）：`note_category(owner_id, slug, name, kind, sort_order, builtin)`，
  `content_item.category_id`。迁移按 `kind` 把老内容回填到各自的默认分类。
- **kind 还在**：分类决定「放在哪个页签」，条目自己的 `kind` 决定模板、详情路由、配色。
  所以分类只是上面一层组织，改分类不动内容语义。
- **新账号从空开始**：注册不再建任何分类（`CategoryService` 里没有补种逻辑），用户自己决定要几个页签；
  老账号保留迁移时补的五个，改名 / 排序 / 删除都随意，删了不会自动长回来。
- **路由**：列表 `/c/<分类 slug>`；详情 `/c/<分类 slug>/<条目 slug>`。
  老的 `/notes`、`/bagu` 这些对登录用户映射到自己的默认分类（游客仍然按 kind 看推荐内容），
  默认分类被删掉时退回「按 kind 全量」的老行为；主菜单「我的笔记」指向第一个页签，没有分类才回 `/notes`。
- **管理入口**：设置页「笔记分类」（改名 / 上下移 / 删除），列表页签末尾的「+」就地新建。
  删任何分类都会把里面的条目落到「未分类」页签（`category_id` 置空），内容不跟着删。
- **新建条目**：`AdminController`、`AiController`、`AgentController`、`RecommendService` 建完都调
  `categories.attachDefault(item)`，没指定分类就落到该 kind 的默认分类；默认分类被删了就落到**同类第一个页签**，
  同类一个都没有才留空（进「未分类」）；左树「+」会把当前页签的 `data-category` 一起提交（`tree-admin.js`）。
- **AI 工具**：MCP 有 `notes_categories / category_create / category_rename / category_delete / note_move /
  notes_explore`（远端 `McpController` 与本地 `mcp/notes-mcp.mjs` 两处要一起改）；站内助手有同名工具，
  分类操作直接生效、删除要 `confirm`。`notes_explore` 只读，搜的是公开且进了推荐栏的内容。

## 正文里那几个手写标记

正文存的是 Markdown，页面上看到的效果全是渲染出来的。除了标准语法，站里还认三个自己加的标记：

- `%%这样包起来的文字%%`：作者写给自己的隐私段。**对作者**渲染成 `filter: blur(0.55px)` 的 span
  （很淡的一层模糊当标记，字还读得出来）；**对其他人**这段原文压根不写进 HTML —— `MarkdownRenderer.restoreHidden`
  直接不输出，整段独占一个块时连外壳段落一起删，所以别人那边后一段会正常顶上来，不留空格子。
  注意这是**服务端不出内容**，不是 CSS 藏起来，源码里也读不到。工具条「隐藏 / 展示」负责增删这层标记，
  序列化在 `doc-edit.js` 的 `inline()`。
- **行首 1~3 个空格**：这一行在页面上往右缩一层（`<div class="indent">`，`margin-left: 1.8em`）。
  CommonMark 自己会把段落开头那几个空格当排版噪音吞掉，所以 `MarkdownRenderer.splitIndented` 先把它抠出来、
  渲染完再包回去；序列化时 `doc-edit.js` 的 `indentOf()` 从元素原文里读回这几格。**4 个空格以上不碰** —— 那是代码块。
- **`[[img:/app/img/xxx.svg]]`**：项目页「说明」里插图。说明文本会过术语标注，直接写 `<img>` 会被标注打断
  （路径里的词被包成 span），所以用这个标记，`project.js` 渲染时展开成 `<img>`；文件名也要避开术语表里的词
  （例如用 `four-nodes.svg`，别用带 `langgraph` 的名字）。
- **回车和退格的规矩**（2026-11-16 用户反馈「引用块 / 列表里增删一堆 bug」后重写，`doc-edit.js`）：
    - 列表项里回车 = 再起一项（拆成两个 `<li>`）。以前是往 `<ul>` 里塞 `<p>`，存库时那段文字会被整段丢掉；
    - 空列表项里回车 = 退出列表，变回普通段落；
    - 引用块里，光标后面还有字就在引用里再拆一段；已经在最后一行末尾（或这一行是空的）就把段落接到引用**外面**，
      直接写正文，不用先删掉「> 」；
    - 引用行最前面按退格 = 把这一行搬出引用，变回普通段落；
    - 正文里手敲的「1. 」「2) 」保存时转义成 `1\.`，免得下次打开被当成有序列表、编号变成自动生成的改不了。

代码块没写语言时（` ``` ` 后面空着、或者四空格缩进那种），`MarkdownRenderer.guessLanguage()` 按内容猜
Java / SQL / JS / Python / Shell，其余默认 Java，猜出来写成 `language-xxx` 交给前端 `code.js` 上色。
猜错了只是颜色不对，不影响内容。

## 知识考核（`/app/quest`）

把八股那一栏按分类拆成一题一关，一关三步：读原文 → 背 → 考。只考自己空间里的内容
（按 `content_item.owner_id`），游客进不来（走 `anyRequest().authenticated()`，所以 `/app/quest`
对匿名是 302 到登录页，不是 404）。

**玩法由正文自动分配**（`QuestDeckService.build()`），不让人选：

- `cloze`（挖空）：能从正文里挑出至少 2 个值得挖的词才用它，一关最多 5 个空。
  只从首段、列表项、带冒号的定义行里取，**一行最多一个空**；反引号里的东西整段算一个空，
  不从代码中间抠；**同一个词在正文出现两次以上不挖** —— 挖一处，另一处就把答案送出去了。
- `recall`（模糊背）：挖不出空、或正文超过 4000 字时走它。整篇按字块糊住，划到哪儿哪儿清；
  点「背完了」展开原文，把划开的位置留底纹，再按四档自评。
- `none`：正文只有「待补」或章节标记，不做关卡，列表里也不出现。

判分与积分（`QuestService`）：

- 挖空：逐空比对，忽略大小写、空格、全半角标点；答对六成算过。
- 模糊背：**过不过由自评决定**（「核心都答对」「少部分没答对」算过），擦开的比例只当系数
  （≤10% / ≤25% / ≤50% / 更多 → 1.0 / 0.95 / 0.85 / 0.7）。擦得多但答出来了照样算过。
- 首次过关按 `10 × 星级` 给经验，重复练不再给；等级门槛是三角数 `50·n(n−1)`。

表结构是 V30 的 `quest_progress`（每题过关次数与正确率）和 `quest_point`（总分、连续天数）。
章节就是 BAGU 树里最顶上那层分类；有子条目的节点和目录节点都不算关卡。

## 学习统计（`/app/stats`）

- 计时脚本 `static/js/study-timer.js`：只在前台累计，按路由落到 `algo / bagu / project / notes / interview`；
- 每 20 分钟提醒一次，点「知道了」进入 1 分钟远眺；切后台 5 秒–40 分钟会补记到离开时的分区，超过 40 分钟不补；
- 右下角闹钟由同一脚本生成；设置页「番茄钟」开关只关提醒，不影响计时；
- 表 `study_time(user_id, day, category, seconds)`，接口 `POST /app/api/study/tick`、`GET /app/api/study/stats?days=N`；
- 2026-10-26 ~ 11-19 是拿 nginx 日志估算回填的（两次请求间隔，2 小时以上算离开）；11-05 日志已轮转，保留原估算；
- 已知边界：后台补记上限 40 分钟；同一用户多标签只记主标签。

## 站内助手（右下角浮球）

- `static/js/float.js` 管理浮球拖动和操作菜单，位置存在 `float-pos:<id>`。桌面右键鲸鱼娘或聚焦后按 Shift+F10 可打开助手设置，右键计时器会隐藏计时器。
  手机轻点鲸鱼娘直接进入对话，长按进入只有四款外观和「隐藏助手」的设置菜单。学习计时器保留首次轻点的「打开 / 隐藏」提示。
  隐藏状态存在 `float:assistant` 和 `float:timer`，同一浏览器的其他标签页和设置页开关会同步。
- `static/js/assistant.js` 创建鲸鱼娘入口和对话窗。浮球菜单与设置页共用四款外观选择器，默认 A「圆脸围裙」，选择存于当前浏览器的 `agent-appearance:<账号>`。浮动入口只取所选角色的眨眼 WebP，省流量或减弱动画时取静帧，关闭入口后跳过图片请求。外观选择器显示静态缩略图，对话栏打开时才取头像。素材版本和各自许可见[素材署名](../src/main/resources/static/img/assistant-looks/credits.html)。
  正文页从模板的 `data-note-slug / data-note-kind / data-note-title`
  读当前笔记并默认锁定（chip 可点 × 取消），项目页这类没写 data 属性的按 URL 兜底；列表页不锁；
  角色可以拖动（`float-pos:assistant`）；窗口可以拖标题栏移动、拖八条边/四角缩放，位置和尺寸存
  `agent-geo:<账号>`，默认 720×560；打开面板时如果正文有选中文字，会自动以 `> ` 引用进输入框；
- 会话在左侧栏：`agent-chats:<账号>` 存一组 `{id,title,messages,pending,usage,pinned,at,highlights?}`，当前会话 id 存
  `agent-active:<账号>`；标题取第一条用户消息前 24 字，可以搜索、双击重命名、置顶、删除、新建；
  聊天记录上限 40 条；窄屏（<560）侧栏变抽屉，点标题栏的 ☰ 开合；
- 同一会话发送最近 20 条原文。更早的用户纯文本按背景、目标、时间、语言、风格、项目、决定和明确要求记住的事项各取最新一句，近期同类信息优先。仅移出 40 条窗口的摘录保存在该会话的 `highlights`。重新生成时重算请求，不跨会话、账号或浏览器同步。
  `earlierContext` 为可选的不可信用户文本，最多 8 条，每条最多 120 个 UTF-16 单元。排除带引用、附件、疑似敏感内容的消息及助手回答。含图片的请求与引导练习跳过摘录。无额外摘要调用，普通问答的输入用量会计入摘录。
- 输入框回车发送、Shift+回车换行；发送中按钮变「停止」（AbortController），停止后消息下方出现
  「重新生成」；切换会话/新建会话会先取消进行中的请求，并用请求序号丢弃过期响应；
- 聊天框支持从附件按钮选择照片、在手机上选相册或粘贴图片。最长边缩到 2304 像素，JPEG 质量 0.89，一次最多 6 张。图片存 IndexedDB
  （库 `agent-img`，消息里只留 `{type:'image', id}`），存不下才退回 data URL；发送时再拼成
  OpenAI 兼容的 `image_url` block；服务端 `cleanContent` 只放行文本和 `data:image/`、`http(s)` 图片；
- 本轮有照片时使用 `deepseek-flash`，后台识图任务通过 `/api/agent/photo` 提交、轮询或取消。数学卷按原题号提取题干、步骤、答案、知识点及待核位置，点「写入」后将可编辑原文与阅读稿一同保存为私有笔记。优先使用作者的「学习」分类，否则沿用现有归类规则。普通图片继续原助手问答。
- 自动阅读稿使用版本 2 的题目数据，由浏览器生成题目导航与知识图谱并用站内 KaTeX 排版公式。版本 1 的手工阅读稿仍可用。标题、正文修改后若与阅读稿不再匹配，则显示新原文。
- 附件：`POST /app/api/agent/extract`（multipart，字段 `file`）读 md / txt / pdf（PDFBox，最多 60 页、
  截断 5 万字），结果拼进消息文本，不落库；
- 模型在面板底部切换：`deepseek-flash`（官方定位「更强、更快、更普惠」，支持图片，输入 $0.15–0.30 /
  输出 $0.60–1.20 每百万 tokens）和 `deepseek-v4-pro`（V4 系列旧旗舰，不支持图片，输入 $0.66–1.32 /
  输出 $1.98–3.96）；高峰价是非高峰的 2 倍；服务端只接受这两个值，默认值 `notes.agent.model`；
  模型选择存 `agent-model:<账号>`；
- 输入框随内容自动长高（最高 200px）；消息悬停有「复制 / 引用」：复制成功图标变勾 1.2 秒，
  引用会在输入框上方出现一条引用条（截前 160 字），发送后消息里带 `quote` block，请求时转成 `> ` 引用；
  复制走 Clipboard API，非 HTTPS 用 execCommand 兜底；
- 图片（粘贴的缩略图和已发送的）点击走 `ai-lightbox` 看大图，Esc 或点遮罩关闭；
- 每次响应把上游 `usage.prompt_tokens / completion_tokens` 写进当前会话，底部显示
  「上下文 8.2k / 1M · ≈$0.003」，超过 70% 变黄、90% 变红；价格按峰值价估算；
- 助手钥匙入口按当前登录账号绑定 DeepSeek Key。同站各设备共享绑定，测试与正式环境分开。V47 的 `account_agent_key` 只保存 AES-256-GCM 密文、随机数、版本和时间。账号与版本参与认证，解绑清空密文并保留版本，禁止旧浏览器回退。状态接口只返回绑定和启用状态、版本。更换、解绑均需匹配当前版本。
- 发布前为每个环境单独生成 32 字节随机值，以 Base64 格式用服务专属的 `NOTES_AGENT_KEY_MASTER` 注入，配置文件只允许 root 读取。主密钥要与数据库分开保管，重启和升级时保持不变，丢失后原绑定无法解密。未配置时禁止新绑定。不要记录请求体、密钥或把密钥放在 URL 中。线上用 HTTPS，测试用本机 SSH 转发。
- 从未绑定的账号仍可用旧版 `agent-key:<username>`，仅调用时通过 `X-Agent-Key` 提交。点「绑定到账号」才迁移，成功后移除当前浏览器的旧副本。新绑定的 Key 不写入浏览器。启用[文字对话工作流](../agent/README.md)时，Java 在本机验证 Python 服务身份后将本次密钥交给 DeepSeek 适配器。其余路径仍由 Java 请求上游。
- 删除会话走站内 `uiConfirm` 二次确认；`chat.pinned` 置顶，`search` 按标题过滤；
- `POST /app/api/agent/chat` 和 `/app/api/agent/chat/stream` 带 `messages`、`contextSlug` 和 `model`。Java 把本轮引用资料拼入用户消息，工具 `search_notes / read_note / create_note / update_note` 仍按 `owner_id` 过滤。
  面板上没有「答疑 / 记一条」这些模式按钮，用户直接说需求；空会话时显示一条招呼语说明能做什么；
- 写入不直接发生：`create_note` / `update_note` 只返回 proposal（内存 30 分钟），点「写入」才落库；
  update 前把旧版本写进 `content_revision(source='AGENT')`；
- 新建默认 `visibility=PRIVATE`，slug 形如 `ai-YYYYMMDD-8位hex`；
- 隐藏时会收起助手浮球和对话窗。在「设置 → 浮动按钮」点「显示助手」即可恢复浮球，外观与会话继续保留。
- 上游地址可覆盖：`notes.agent.upstream`（环境变量 `NOTES_AGENT_UPSTREAM`），自测时可指向本地假服务。

## 约定

- **不要直接往 `main` 推**，`main` 只接 `dev` 的合并
- 改表结构（加字段/加表）前先 `sync-db.sh` 拿一份新的测试数据，在自己环境上验证 migration 能跑通
- 部署前确认工作区干净（`git status`），别把临时文件带上服务器
- 改 CSS / JS 后正常刷新测试页，检查页面引用的指纹随内容变化，重复翻页可从浏览器缓存读取。
  新模板用 `${@uiAssets.url('css/app.css')}` 或 `${@uiAssets.url('js/list.js')}` 引用打包资源。

## 踩过的坑

**改 `project_meta` 用了旧快照，把刚加的步骤冲掉了**（2026-11-06）：项目页从 8 步加到了 9 步，
之后又去改「背景」那段文字，脚本读的是一份更早导出的 meta JSON（还是 8 步），整份 `doc` 写回去 ——
第 1 步「数据源清单」连同它的注解一起消失，`notes.zh` 的下标也跟着错位。
线上表现是「页面少了一步」，不报错、日志里也没有痕迹。
教训：`project_meta.doc` 是**整份覆盖**的，每次都要先从库里取当前值再改；`notes.zh` 按 `action` 下标索引，
动数组就必须同步重排注解。改完拿 `curl` 数一下 `<span class="project-step-text">` 的个数对一眼。

**把节点搬进容器再删容器，会把刚搬走的内容一起删掉**（2026-11-05，同一天犯了两次）：正文里有两处
「把 `<li>` 变回普通段落」的代码（退格解除列表、工具条「列表」再点一次取消），都写成了 `li.replaceWith(p)`
—— `p` 落进 `<ul>` 里，紧接着判断 `ul.querySelector('li')` 为空就把整个 `<ul>` 删掉，刚搬过去的整行正文跟着没了。
用户实测就是「按一下列表按钮文字直接没了」「在列表项开头按一下退格整行没了」。
正确顺序：**先 `ul.before(p)` 把段落放到容器外面，再 `li.remove()`，最后才删空的 `ul`**。
教训：DOM 里「原地换结构」时先想清楚新节点挂在哪；判断「容器空了可以删」之前，确认要保留的东西
已经不在容器里。这种删除/替换最好抽成一个函数 —— 两处各写一份，必然第二次再犯。

**类名撞车：登录表单的 `.stack` 把项目页的技术栈压成一列**（2026-11-05）：`.stack { flex-direction: column }`
本来是登录 / 编辑表单的纵向堆叠，项目页也给技术栈写了 `<ul class="stack">`，于是「一行排开」的规矩被覆盖成竖排，
每个技术名占一整行宽胶囊——CSS 里明明写着 `flex-wrap: wrap`，页面上却是竖的一列，看着像没写样式。
教训：**跨页面复用的类名，动手前先 `grep` 一遍**，或者干脆按模块加前缀（`.project-*`）。
这类「样式没生效」的问题，先看同名类有没有别处的 `flex-direction` / `display` 泄漏过来，别急着怀疑选择器权重。

**nginx 的站点块里可能藏着 `upstream` 定义，摘站点块要先看**（2026-11-04）：老的 IP 入口
`sites-enabled/00-test` 里除了 `listen 8080`，开头还写着 `upstream notes_prod { server 127.0.0.1:8081; }`，
而 https 的 `02-domain` 是 `proxy_pass http://notes_prod`。直接把 `00-test` 摘掉，`nginx -t` 立刻报
`host not found in upstream "notes_prod"` —— reload 失败，端口看上去还开着，很容易误判成「没生效」。
做法：关一个站点块之前先 `grep -n 'upstream\|proxy_pass'`，把被共用的 `upstream` 挪到用它的那个文件里，
`nginx -t` 通过再 `reload`。

**往服务器覆盖 shell 脚本要带 LF**（2026-11-04）：仓库工作副本在 `core.autocrlf=true` 下是 CRLF，
直接 `scp` 过去，bash 会报 `set: pipefail: invalid option name` / `syntax error: unexpected end of file`
（`/root/import-note.sh` 因此一度跑不了）。服务器上的脚本一律 LF：要么在服务器上用 `sed` 改，
要么传过去后 `sed -i 's/\r$//'`，装完 `file` 一眼确认是 `Bourne-Again shell script ... `（没有 CRLF 字样）。

**恢复脚本必须解压**：`restore-db.sh` 早期版本把 `.sql.gz` 直接喂给 `psql`，日志里只有一堆
`invalid byte sequence for encoding "UTF8"`，脚本却照样跑完并打印 `DONE`——`drop schema` 执行了、
数据一条没进去，库被清空。现在脚本会先数备份里有几个 `CREATE TABLE`，一个都没有就直接拒绝恢复。
**任何恢复/导入脚本改完，必须在测试库上真跑一次并核对条数，不能只看退出码和 `DONE`。**

**`set -o pipefail` 配 `grep -q` 会误判**：`nginx -t 2>&1 | tee log | grep -q "syntax is ok"`，
grep 命中就退出，`tee` 收到 SIGPIPE，整个管道退出码变成 141，`if` 认为「配置有问题」——
实际上配置是好的。正确写法是先 `nginx -t > log 2>&1`，再用 `grep -q ... log` 判断。

**别用 `padding-left` 反算「正文居中」**：早先详情页写的是
`padding-left: max(1.5rem, calc((100% - 68ch)/2 - var(--tree-w) - 2rem))`，看着能让正文居中，
实际上 padding 和树宽互相抵消：拖左分隔条正文不动，树宽过了阈值又突然开始挤右栏、分隔条停在屏幕中间。
现在正文用 `justify-self: center` 自己居中，三栏各管各的宽度（树 px、右栏 px、正文吃剩下）。

**CSS 里 `padding` 简写会覆盖同一条规则的 `padding-left`**：给树的分组按钮加
`padding: 0.34rem 0.5rem` 之后，之前单独写的 `padding-left: 0.95rem` 被冲掉，折叠箭头直接压在文字上。
改的时候要么写全四个值，要么把 `padding-left` 放在简写之后。

**PowerShell 写文件会带 BOM，javac 编译不过**：`Set-Content -Encoding UTF8` 在 Windows PowerShell 下
会写 `EF BB BF` 开头，编译报 `class, interface, enum, or record expected`（位置指向第一个 import，
很容易误以为是括号问题）。改 Java 源码要么用编辑器，要么写完后去掉 BOM。

**`grant all` 不等于能改表**：测试库的表是从正式库 dump 恢复的，属主是 `notes`，而 `notes-app-dev`
用 `notes_dev` 连。`grant all` 只给 DML 权限，`ALTER TABLE`（Flyway 迁移）要的是**属主**，
报错 `must be owner of table content_item`。`restore-db.sh` / `sync-db.sh` 现在恢复完会调用
`/opt/deploy/test-owner.sql` 把表和序列的属主转给 `notes_dev`。
不能用 `REASSIGN OWNED`：`notes` 同时是数据库属主，会报「被数据库系统要求的对象不能转」。

**健康检查别用 nginx 的状态码**：应用没起来时 nginx 返回 502，而 502 不等于「连接失败」，
脚本里 `[ "$code" != "000" ]` 会立刻误判为已就绪。要么直连 `127.0.0.1:8082` 等 200，
要么显式排除 502/504。重启一次大概要 30 秒。

**PowerShell 改含中文的模板会整篇变乱码，全站 500**：2026-10-30 我用 `Get-Content -Raw | Set-Content`
改 `fragments/layout.html` 里的一个版本号，Windows PowerShell 5.1 把 UTF-8 当 GBK 读，写回去整篇
变成 `鍒囨崲娣辨祬鑹?`，Thymeleaf 解析报 `Incomplete structure`，`/app/login` 都变 500。
**改模板/Java/CSS 一律用编辑器或 `edit` 工具**；非要用脚本就得显式 `[System.IO.File]::ReadAllText(path, UTF8)`
读、`UTF8Encoding($false)` 写，改完 `grep` 一遍中文确认没坏。
2026-11-05 又栽了一次，而且是最普通的写法：`(Get-Content x.java) -replace … | Set-Content -Encoding utf8 x.java`
——**读的那一端就是错的**，`-Encoding utf8` 只管写，注释全变 `澶у垎绫荤殑`，`mvn` 报
`unclosed string literal`。同一件事已经三次了：**Java/模板/CSS 只用 `edit` / `write` 工具改**。

**Postgres 不认 `? is null or 列 = ?` 这种「可选条件」写法**（2026-11-05）：管理页列表想用一条 JPQL
兼顾「有筛选 / 没筛选」，写成
`where (:ownerId is null or i.ownerId = :ownerId) and (:since is null or i.updatedAt >= :since)`，
运行时报 `ERROR: could not determine data type of parameter $5`——单独一个 `? is null` 让 PG 无从推断类型，
编译期看不出来，一访问该页面就 500。要么按条件拆成几条查询，要么像现在这样**整表查出来在 Java 里过滤**
（几百行，管理页够用）。这类「参数可空」的查询，上线前一定要真打开那个页面一次。

**唯一索引不看 `deleted_at`，而 `@SQLRestriction` 只看活行——判重要按索引的规矩来**（2026-11-05）：
`uq_content_owner_slug (owner_id, slug)` 是无条件唯一索引，进了回收站的行照样占着 slug；
可 `existsByOwnerIdAndSlug` 是派生查询，会被 `@SQLRestriction("deleted_at is null")` 过滤掉已删除的行，
于是「查不出来、但插不进去」。表现是**把广场的模板「移除」之后再点「加入」直接 500**
（`duplicate key value violates unique constraint`），新建内容时用回收站里的 slug 也一样。
现在这个方法改成原生查询、把已删除的行一起算上：判到占用就换个 `-2` 的 slug 存进去。

**`Map.of(...)` 的迭代顺序每次启动都可能不一样**（2026-11-05）：`java.util.ImmutableCollections`
里有个随机盐（防哈希洪泛），所以同一个 `Map.of` 在不同进程里遍历顺序不同。渲染器里用它拼 HTML 属性
（`MarkdownRenderer` 的术语 `<span class="gl" data-tip …>`）就会出现「代码一个字没动、属性顺序变了」——
逐页比对时看着像回归，其实无语义差别。要稳定的输出顺序就用 `LinkedHashMap` 往里 `put`。

**`scrollbar-color` 是继承属性，别把「滚动中」做成全局状态**：挂在 `html` 上的滚动条颜色会被所有
`overflow: auto` 的子容器继承，翻正文时左侧目录、右侧大纲的滚动条会一起被点亮（看着像它们自己在动）。
要分栏控制就在各栏上单独写 `scrollbar-color`。

**别在 scroll 事件里调 `getComputedStyle`**：每帧读一次会强制同步样式重算，滚动起来发涩。
颜色在启动时读一次、切主题时重读就够。

**CSRF 的 meta 标签要读 `.content`，读 `.value` 永远是 `undefined`**：`<meta name="_csrf" content="…">`
不是表单控件。2026-11-02 两次栽在这：`rate.js` 打星时 token 是空串 → 403（点了星页面没反应，看着像 JS 没跑），
浏览器里临时拼登录脚本时同理。抄 `comments.js` 里 `const csrf = () => meta.content` 那行就不会错。

**页面里那份 CSRF token 会作废，所以提交前要换新（2026-11-04 修）**：token 绑在会话上
（`HttpSessionCsrfTokenRepository`），会话一换就作废——进程重启、会话过期、
`remember-me` 在别处重新认证（`CsrfAuthenticationStrategy` 会轮换 token）、在另一台设备重新登录，
都会让「页面打开时拿到的那份」失效。表现是：闲置一阵再发评论 / 注释，**第一次 POST 403、
再发一次就好了**（第二次是在刷新后的页面上发的）。校验失败走的是 `AccessDeniedException` →
`AccessDeniedHandlerImpl` → 403，和「这条内容不归你看」那种 403 不是一回事
（后者文案由 `AppErrorController` 按 `errorReason` 区分）。

现在的做法（`static/js/csrf.js` + `GET /csrf`）：
- `GET /csrf` 回 `{"token":"…","header":"X-CSRF-TOKEN"}`，`Cache-Control: no-store`；
  返回的是**给页面用的那版编码**（Spring Security 6 的 XOR 掩码），直接填回表单 / meta 就能用。
  别改成 `token.getToken()` 之外的裸值，也别去掉掩码——那样提交反而校验不过。
- `csrf.js` 在页面初次加载、`visibilitychange` 回到前台、`focus`、`pageshow`、每 4 分钟
  各换一次；**提交时再兜一道**：token 超过 30 秒没换就等换完再提交，不会把用户写的字丢掉。
- 自测办法：登录后打开正文页 → `systemctl restart notes-app-dev` → 用页面里的旧 token POST
  `/comment/<slug>` 应得 403 → `GET /app/csrf` 拿新 token 再 POST 应成功（`_publish/csrf-repro.ps1`）。

**测试脚本取 JSON 字段别用贪婪 `sed 's/.*"slug":"//'`**：2026-11-03 我用它从 `note_create` 的返回里取 slug，
结果匹配到了 `similar` 数组里的最后一个 slug，于是后续的「带 confirm 覆盖」改错了对象、清理时又用同一个变量
拼 `delete ... where slug='$SLUG'`，把测试库里别人（我自己的另一篇八股）的一条笔记删掉了。
规矩：① 取字段用能锚定上下文的写法（`"created":true,"slug":"([^"]*)"`）或 `jq`；
② **清理语句里不要用变量拼 slug 做删除条件**，先 `select` 出 id 人工看一眼再按 id 删。

**`docker exec` 跑 psql 要带 `-i`**：`-f -` 从 stdin 灌 SQL 时少了 `-i` 会静默什么都不执行（没有报错、
也没有输出），2026-11-03 因此一度以为恢复脚本无效。

**按字符串替换改 `app.css` 会静默不生效**：2026-11-03 我两次用「读全文 → `Replace(旧段, 新段)` → 写回」
改样式，两处都没匹配上（文件里那段注释/缩进和我以为的不一样），但 `layout.html` 的版本号已经升了，
于是线上「有新版本号、没新样式」，用户看到的是「你说的改了但没变化」。
规矩：① 改 CSS/模板一律用 `edit` 工具定位；② **改完必须验证内容真的进去了**——
`grep` 本地文件、再 `curl` 线上 `app.css?v=N` 搜关键选择器；只看版本号不算验证。

**传大文件会被中途掐断，残缺包会编出坏 jar**：这台机器到 ECS 的 22 端口时通时断，
`scp` 一个 900 KB 的源码包可能只传了 908 KB 就报 `connection closed`。`app.sh` 用残缺包解压后
Maven 编译会产出损坏的 jar，服务起不来（`Error: Invalid or corrupt jarfile`）。
规矩：① 大包切成 300 KB 分段，**每段 `stat -c %s` 核对远端大小**，重试到齐；
② 服务器上 `cat` 拼回后**再核对总大小**；③ 真发挂了就用 `/opt/apps/<env>/notes-app.jar.bak` 还原
（`app.sh` 每次都备份上一个包），本次就是这么救回来的。

**本机 curl/.NET 报 TLS 握手失败 ≠ 站点坏了**：2026-11-03 域名上了 HTTPS 后，本机 `curl`（schannel）
和 `Invoke-WebRequest` 对 `https://byte-love.cn` 全部 `000`（`failed to receive handshake`），
但 ① 同一台机器 TCP 443 可达 ② 从服务器自己 `curl https://byte-love.cn/app/login` 是 200
③ 浏览器正常打开。判断 HTTPS 是否可用要看**服务器侧 + 浏览器**，不要用本机 curl 一个结果下结论。

**「外观」（主题）是按 origin 存的本地设置，两个环境不共享**：主题存在浏览器 `localStorage['theme']` 里，
`https://byte-love.cn` 和 `http://47.104.210.93:8180` 是两个源，各存各的。2026-11-04 用户报
「测试环境整个页面是白的、和正式版不一样」，我按「配色没同步」查了代码、部署、nginx、gzip 一整圈，
最后发现是正式站选过「护眼」、测试环境是默认「浅色」——一份 CSS 跑出两种底色。
**先取像素再改代码**：截一张图取底色，和 `app.css` 里 `:root` 的 `--bg`（`#fbfaf7` 浅色）、
`html[data-theme='sepia']` 的 `--bg`（`#f5efe2` 护眼）、`html[data-theme='dark']` 的（`#131413`）对一下，
对得上就是主题不同，让对方在「我的 → 外观」里切成同一个即可，别去动 CSS / 部署（右上角那个太阳/月亮
按钮只在浅色和深色之间切，切不到护眼）。

**正文里的尖括号会被当成 HTML 标签，把后半个页面吞进正文**（2026-11-04）：用户报「右栏评论突然不见了、
评论跑到正文下面」，根因是 `bagu-java-043` 的正文字面写着 `List<String>、List<Integer>`——commonmark
原样放行 raw HTML，浏览器开出两个不闭合的元素，`</article>` 之后的评论栏、下一篇、页脚脚本全被包进了
`.markdown`。更糟的是正文可编辑：`doc-edit.js` 一失焦就把这块 DOM 序列化存库，于是「整页文字」变成了正文
（正式库 id 130 从 708 字涨到 8235 字，已用同 slug 的另一份副本恢复，坏内容留在
`_publish/corrupt-130-2026-11-04.txt`）。现在 `MarkdownRenderer` 用 `escapeHtml(true)`，尖括号一律按文字输出。
**自测**：找一篇带 `<T>` 的八股，`document.querySelector('.markdown').textContent` 里不该出现
「还没有评论」「已经是这个分类的最后一篇」这类页面文字，长度也不该是正文的好几倍。

**高亮后的代码块在保存时会被压成一行，语言条还会被抄进正文**（2026-11-04）：`code.js` 把每行包成
`<span class="line">`，`doc-edit.js` 以前用 `textContent` 取代码 → 所有行粘在一起；`.code-head` 里的
「Java」也被当成段落写进正文。用户编辑过一次 `bagu-java-038` 之后，三个代码块全变成一行 + 正文多出三段
「Java」。修法是 `codeText()` 按 `.line` 逐行拼、`block()` 开头跳过 `.code-head`。
**验证办法**（不写库）：Playwright 里 `page.route("**/app/admin/*/body", abort)` 拦掉保存请求，
往正文敲一个字触发自动保存，再把请求里的 `body` 参数解出来数 ``` 里的行数——行数没塌就说明没被压扁。
要一键跑这套，用 `notes-app/deploy/test-body-save.py <base> <path>`（账号走 `NOTES_USER` / `NOTES_PASS`）。

**批量改模板时 PowerShell 的循环变量会残留，凭空写出一个假文件**（2026-11-05）：
改脚本版本号时我写了 `foreach ($f in @('list.html','form.html')) { $t = ReadAllText($f) … }`，
而 `templates\form.html` 并不存在（真身在 `templates\admin\form.html`），读取抛异常后 `$t`
还留着上一轮 `list.html` 的内容，`WriteAllText` 就把 list.html 写成了 `templates/form.html`，
`git status` 里显示成 `create mode … form.html`，差点当新模板提交（已删）。
规矩：① 批量改文件用 Python 显式列举路径；② 改完先看 `git status --porcelain` 有没有意料之外的
`A`/`create`；③ 路径存在与否别靠字符串拼出来的猜测。



**目录树会把「当前这条」也收起来（2026-11-18 修）**：当时 `layout.html` 里那段「按 localStorage 恢复分组折叠」的内联脚本（现位于 `static/js/layout.js`）
在 footer，比 `detail.js` 里「展开当前条目所在分组」跑得晚，结果先展开、后折叠，
一进页面左侧只看到三个大类。修法是折叠时不折「包含 `a.on` 的那一组」：
`if (!holdsActive && localStorage.getItem(key) === '1') li.classList.add('folded')`。
以后再往树里加「自动展开 / 自动定位」的逻辑，注意**执行顺序**，别只在展开侧使劲。

**注释从「一处多条」改成「一处一条 + 可修改」（2026-11-18）**：业务上一段文字只该有一条注释，
现在打开已有注释时输入框预填原文、按钮是「删除 / 取消 / 保存修改」，不再给「发表」；
新建才走发表。后端加了 `POST /comment/{slug}/{id}/edit`（`CommentService.update`，按 `item_id` 限域）。
改这块时记住：**前端判断「有没有注释」靠 `thread.querySelector('.cmt-card')` 的 id（`a<id>`）**，
不要按引文再查一次。

**浮窗里的长串会撑破卡片（2026-11-18 修）**：`max-width` 只限盒子，`333…`、URL 这种没有空格的串默认不断行，
直接溢出到浮窗外面。给 `.gl-tip` / `.ann-tip-text` / `.cmt-text` / `.ann-form textarea` 都加了
`overflow-wrap: anywhere; word-break: break-word`。验证办法：塞 120 个 `3` 进去，
量 `scrollWidth === clientWidth` 才算过。

**别在读取路径里补种默认数据（2026-11-20 踩过）**：分类最初写成「`CategoryService.ensure()` 每次取分类时，
一个都没有就补五个默认的」，结果用户把分类删光，下一次打开页面又长回五个——用户要的是「自己决定要几个页签」，
这个设计直接让「全删」不可能成立。现在默认数据只在迁移（`V32`）里补一次，读取路径纯读；
`attachDefault()` 找不到默认分类就落到同类第一个页签，再没有就留空进「未分类」。
以后凡是「默认要有几条」的数据，先想清楚**用户能不能删到零**，能删就别在请求路径里补。

**Windows 上拼 `psql -c "select count(*)"` 走 ssh 会被 PowerShell 解析炸（2026-11-20 连炸三次）**：
`(*)`、`%L`、中文引号都会让 PowerShell 在本地先报语法错，或者把参数拆坏（`bash: unexpected EOF`）。
可靠做法是**把 SQL / 命令写成本地文件 → `scp` 到 `/root/` → 服务器上 `bash xxx.sh` 或
`docker exec -i notes-pg psql … < xxx.sql`**；实在要一行，就用 `bash -s` 从 stdin 传，别在 `-c` 里套引号。
