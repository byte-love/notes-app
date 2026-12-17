# 笔记助手的文字对话工作流

浏览器沿用 /app/api/agent/chat 和 /app/api/agent/chat/stream。Java 处理登录、当前笔记引用、最近 20 条消息和用户选择的模型。包含图片的对话、自定义上游、拍照识题、批改、检查更新及考考我仍走原路径。

## 正式环境

仓库中的知识库文件默认绑定测试环境。用 `bash deploy/prepare-agent-prod.sh <新目录>` 生成正式服务代码和单元文件，分别对应 /opt/apps/notes-agent-prod、/opt/apps/notes-rag-prod 和 /etc/systemd/system。生成步骤不覆盖运行目录，不带模型、依赖、用户文件或密钥。正式服务使用独立系统用户、密钥和索引。禁止直接把测试目录覆盖到正式站。

正式 Java 与对话服务使用 /etc/notes-app/graph.env，端口 17996，Java 另设 NOTES_GRAPH_DATABASE=notes。测试站默认值 notes_test。数据库名只用于核对当前连接，检索结果仍须匹配所有者、原文快照及版本。正式索引在 /run/notes-vector-prod 的 17997 私有套接字，数据库 notes_rag_prod。首次安装参考 knowledge/README.md 并使用生成后的正式环境路径和角色。增量更新由 notes-rag-prod.timer 触发。独立语音配置在 /etc/notes-app/voice.env。

## 主管路由与站内使用指导

登录后，Java 的 SiteHelp 先匹配常用操作和敏感请求。命中时在本地直接返回，不调用模型，不查询笔记。未绑定 Key 的用户也可在密钥面板展开「查询站内用法」。每次改变功能入口时，核对 SiteHelp 中的步骤和测试题。

文字对话服务必须一同安装 graph_service.py 和 supervisor.py。LangGraph 的 supervisor 节点先应用规则，遇到模糊问题再用当前模型分类，计入本轮用量。分类失败默认走只读知识问答。站内指导、日常交流、知识问答、笔记整理、学习练习、联网和组合任务共用生成与工具循环。每个分支设置自己的提示词和工具范围，Python 和 Java 分别检查工具权限。除目录分支外，其他分支可查询只读操作指南，只有笔记分支可直接管理分类。知识、学习和组合分支按原条件启用笔记检索。图片、定制上游和原有 Java 备用路径保留。

知识问答分支先根据原问题区分资料问答与一般讲解。指定笔记、项目或当前页时，要求说明原文支持范围。通用问题先判断机制与条件，避免将检索片段里的项目约定当作通用规则。简单问句命中资料后，在资料与原问题之间加入简洁作答要求。它不参与查询改写、向量化或重排，也没有新增一次模型调用。明确要求详解、多问和指定资料的请求不套用该段要求。模型仍可能忽略字数建议。仅形如“〔编号：短语〕”的引文按现有短语核验处理，普通方括号中的切片保留。

本轮发布需一起更新对话目录中的 graph_service.py、supervisor.py 和知识库目录中的 grounding.py、citations.py。旧版 grounding.py 不支持 brief 参数。无需重建索引。

在 agent 目录运行 `python -B -m unittest test_supervisor`。意图验收题见 [40 道问题](../docs/evaluation/intent-3.tsv)，三列依次为预期类别、可选的操作主题和用户问题。仅发送最后一列。前端使用本地 Marked 18.0.0 和 highlight.js 11.11.1，许可证与 syntax.js 一同分发。回答通过白名单构造 DOM，不能将模型原文直接当 HTML 插入。

## 目录问答与隔离

列表页文字问答的 directory 字段携带当前视图、分类或类型以及星级和标签。Java 按登录账号解析目录，复用列表的主卡片、领域、筛选和排序逻辑。浏览器和模型传来的账号信息不能决定数据归属。明确引用单篇时，沿用单篇逻辑。主题搜索沿用知识检索。

LangGraph 的 directory 分支限用 list_categories、list_notes、get_note_summaries、read_notes。标题每页 40 篇，概括每页 12 篇并提供最多 480 字正文摘录。按 nextOffset 翻页。批量精读每次最多 8 篇，每篇最多 3200 字，整批校验目录归属。后面三种工具一轮合计最多调用 12 次。只有本轮用到的标题或引用编号会保留对应链接。

测试库可在解压的应用包目录使用 `javac -proc:none -encoding UTF-8 -cp 'BOOT-INF/classes:BOOT-INF/lib/*' -d . /path/to/deploy/DirectoryCheck.java`，加载测试站环境并运行 `java -cp '.:BOOT-INF/classes:BOOT-INF/lib/*' DirectoryChecksMain`。仅允许本机 notes_test 和测试对话端口 17994。样本在事务末尾回滚，不调用模型。另见[实测记录](../docs/assistant-directory-results.md)。

## 一次请求

1. GraphClient 连到本机 127.0.0.1 的 /chat。Java 与 Python 使用随机请求编号和方向不同的 HMAC 校验彼此。只有握手成功后，Java 才发送这一轮的模型名、消息、工具定义和用户密钥。每次请求独立建连。Python 不接收浏览器 Cookie。测试站为符合条件的文字问题附上服务端登录用户编号，Python 只查询独立知识索引，业务库的实时权限与笔记版本由 Java 复核。详见[问答流程](knowledge/README.md)。
2. LangChain 通过 ChatDeepSeek 绑定现有工具。保留 DeepSeek 工具调用后续轮次需要的 reasoning_content，只回传给模型。升级适配包时优先检查是否已原生支持该字段。
3. LangGraph 的 model 节点负责调用模型，有工具请求时进入 tools 节点。整批调用经原连接回到 Java，同一轮检索共享引用范围。Java 按登录用户执行，返回带原始调用编号的结果。最多六轮允许调用工具，联网搜索上限仍由 Java 控制。若第六轮仍在调用工具，或正常停止却没有可见正文，summary 节点利用已有结果再生成一次回答。此步不绑定工具，单独计入用量，不能再次执行写入。仍无正文且没有待确认草稿时，返回可重试的错误。Java 备用路径执行相同限制。
4. Java 按现有协议返回流式文本、引用、累计用量和待确认草稿。笔记新建与正文修改仍须在前端确认。第一期没有持久化图状态，刷新、停止和建议过期沿用原行为。

## 验证

Python 3.11 或 3.12，JDK 21。使用独立虚拟环境安装 agent/requirements.txt。按项目构建说明生成 target/classes 后，在仓库根目录执行以下命令。

```sh
JAVA_HOME=/path/to/jdk21 PYTHON=/path/to/venv/bin/python bash deploy/test-graph.sh
```

本地测试使用回环随机端口和合成数据，运行真实的 GraphClient、FastAPI、LangGraph、ChatDeepSeek 和站内控制器。测试上游由 test_server.py 模拟，不使用真实密钥。不要把测试入口作为常驻服务运行。

## 测试站启用与回退

- 在 /opt/apps/notes-agent-dev 的 .venv 中安装锁定版本，复制 graph_service.py 作为服务入口。当前 deploy/notes-agent-dev.service 依赖测试站的 Python 3.12 和已安装的知识库，按单进程运行，仅监听 127.0.0.1:17994。无需对外端口和反向代理。
- /etc/notes-app-dev/graph.env 仅 root 可读。NOTES_GRAPH_SECRET 在服务器上随机生成，至少 32 字节，NOTES_GRAPH_PORT 与服务端口一致。仅测试站的两个 systemd 服务读取此文件。这里不放 DeepSeek Key。禁用外部追踪，不记录请求体和模型返回体。
- 先启动 notes-agent-dev，检查 /health 返回 ready，再让 notes-app-dev 通过独立的 graph.conf 加载环境文件并发布 Java 包。新版本需复测消息、工具、模型和用量。服务状态由 systemd 及 Java 的 Graph chat complete 轮次日志核对。
- 端口未配置或校验失败时，原 Java 模型调用仍能工作。派发后失败只提示重试，防止重复执行。紧急回退可先停 notes-agent-dev，持久关闭时从测试站 Java 服务移除 graph.conf 并重载、重启。需要还原应用时使用部署前备份的旧包。
