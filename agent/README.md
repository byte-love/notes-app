# 笔记助手的文字对话工作流

浏览器沿用 /app/api/agent/chat 和 /app/api/agent/chat/stream。Java 处理登录、当前笔记引用、最近 20 条消息和用户选择的模型。包含图片的对话、自定义上游、拍照识题、批改、检查更新及考考我仍走原路径。

## 正式环境

仓库中的知识库文件默认绑定测试环境。用 `bash deploy/prepare-agent-prod.sh <新目录>` 生成正式服务代码和单元文件，分别对应 /opt/apps/notes-agent-prod、/opt/apps/notes-rag-prod 和 /etc/systemd/system。生成步骤不覆盖运行目录，不带模型、依赖、用户文件或密钥。正式服务使用独立系统用户、密钥和索引。禁止直接把测试目录覆盖到正式站。

正式 Java 与对话服务使用 /etc/notes-app/graph.env，端口 17996，Java 另设 NOTES_GRAPH_DATABASE=notes。测试站默认值 notes_test。数据库名只用于核对当前连接，检索结果仍须匹配所有者、原文快照及版本。正式索引在 /run/notes-vector-prod 的 17997 私有套接字，数据库 notes_rag_prod。首次安装参考 knowledge/README.md 并使用生成后的正式环境路径和角色。增量更新由 notes-rag-prod.timer 触发。独立语音配置在 /etc/notes-app/voice.env。

## 主管路由与站内使用指导

登录后，Java 的 SiteHelp 先匹配常用操作和敏感请求。命中时在本地直接返回，不调用模型，不查询笔记。未绑定 Key 的用户也可在密钥面板展开「查询站内用法」。每次改变功能入口时，核对 SiteHelp 中的步骤和测试题。

文字对话服务必须一同安装 graph_service.py、supervisor.py 和 fact_check.py。LangGraph 的 supervisor 节点先应用规则，遇到模糊问题再用当前模型分类，计入本轮用量。分类失败默认走只读知识问答。站内指导、日常交流、知识问答、笔记整理、学习练习、联网和组合任务共用生成与工具循环。每个分支设置自己的提示词和工具范围，Python 和 Java 分别检查工具权限。除目录分支外，其他分支可查询只读操作指南，只有笔记分支可直接管理分类。知识、学习和组合分支按原条件启用笔记检索。图片、定制上游和原有 Java 备用路径保留。

知识问答分支先根据原问题区分资料问答与一般讲解。指定笔记、项目或当前页时，要求说明原文支持范围。通用问题先判断机制与条件，避免将检索片段里的项目约定当作通用规则。简单问句命中资料后，在资料与原问题之间加入简洁作答要求。它不参与查询改写、向量化或重排，也没有新增一次模型调用。明确要求详解、多问和指定资料的请求不套用该段要求。模型仍可能忽略字数建议。仅形如“〔编号：短语〕”的引文按现有短语核验处理，普通方括号中的切片保留。

本轮发布需一起更新对话目录中的 graph_service.py、supervisor.py 和 fact_check.py，并确认知识库目录中的 grounding.py、citations.py 已支持简答与引用核验。旧版 grounding.py 不支持 brief 参数。无需重建索引。

在 agent 目录运行 `python -B -m unittest test_supervisor`。意图验收题见 [40 道问题](../docs/evaluation/intent-3.tsv)，三列依次为预期类别、可选的操作主题和用户问题。仅发送最后一列。前端使用本地 Marked 18.0.0 和 highlight.js 11.11.1，许可证与 syntax.js 一同分发。回答通过白名单构造 DOM，不能将模型原文直接当 HTML 插入。

## 目录问答与隔离

列表页文字问答的 directory 字段携带当前视图、分类或类型以及星级和标签。Java 按登录账号解析目录，复用列表的主卡片、领域、筛选和排序逻辑。浏览器和模型传来的账号信息不能决定数据归属。明确引用单篇时，沿用单篇逻辑。主题搜索沿用知识检索。

LangGraph 的 directory 分支限用 list_categories、list_notes、get_note_summaries、read_notes。标题每页 40 篇，概括每页 12 篇并提供最多 480 字正文摘录。按 nextOffset 翻页。批量精读每次最多 8 篇，每篇最多 3200 字，整批校验目录归属。后面三种工具一轮合计最多调用 12 次。只有本轮用到的标题或引用编号会保留对应链接。

测试库可在解压的应用包目录使用 `javac -proc:none -encoding UTF-8 -cp 'BOOT-INF/classes:BOOT-INF/lib/*' -d . /path/to/deploy/DirectoryCheck.java`，加载测试站环境并运行 `java -cp '.:BOOT-INF/classes:BOOT-INF/lib/*' DirectoryChecksMain`。仅允许本机 notes_test 和测试对话端口 17994。样本在事务末尾回滚，不调用模型。另见[实测记录](../docs/assistant-directory-results.md)。

### 列表追问与搜索范围

目录回答的 directoryIds 随本机当前账号的会话保存，按回答中标题的先后排序。指明「刚才第三篇」时，浏览器先按旧列表定位，再提交笔记编号。用户明确提到页面搜索结果时，列表页按已加载的标题及标签索引取匹配编号，语义搜索页按结果顺序取编号。不发送输入框原文。单篇引用优先。搜索尚未完成、结果为空或超过 500 篇时提示用户。

Java 把所有编号当作不可信输入，以登录账号重新查库，排除已删除笔记与文件夹。无效、重复或混入其他账号的编号会使整批失效。结果按请求的顺序还原。指定范围的对话不运行全库检索，不提供目录管理工具，模型尝试更改范围时仍限定在原清单。额外资料只在本轮模型请求中提供。

目录工具成功返回零条记录时可直接回复。查询失败不能当作没有结果。仅在用户紧跟扩搜提示同意后，才解除该次查询的筛选，在本人全部笔记中再搜。扩搜时若原词没有命中，可在 4 到 12 个汉字的词中允许一处短间隔。验证排序可在应用类路径下编译 deploy/DirectoryOrderCheck.java，运行 cn.bytelove.notes.web.DirectoryOrderCheck。另见[追问和搜索实测](../docs/assistant-directory-followup.md)。

## 知识短答的事实核验

主管将通用简短问题交给知识专家时，先保存原问题，再照旧检索和生成。复用 concise_knowledge 的范围判断。当前页、指定笔记、明确要求详解或特定格式等不进入这一步，其他专家和 Java 备用流程保持原样。候选含围栏代码、网址、Markdown 链接或超过 1200 个字符时跳过复核。

LangGraph 的 fact_check 节点在工具结束、有完整答复时最多执行一次。初稿超过 100 字、含至少三个分句、有风险措辞、图片或无效引用、匹配本地资料要点时可以触发。超过 48 个分句的初稿按大段文本处理，保留原文。按中文逗号、句末标点和换行分段，保留反引号和括号内的表达式。分句是核对单位，不能保证每个分句恰好包含一个事实。

同一模型另起无工具请求，输入只有原问题、编号分句、引用摘录和本地资料要点。引用使用当次已授权且实际命中的原文附近片段，保留比较符号，最多五个编号，每个编号最多两段，每段 500 字符。公开资料按问题优先、初稿其次在本地匹配，最多四条，不联网。核验不读取整段历史，不执行工具，不写入笔记。

checks 必须覆盖全部编号。保留、缩小范围、按资料纠错、删除无关引文、整句删除各有对应的约束，最多改四处。更改技术内容须标出适用的公开资料或本分句所引用的摘录。服务端检查新增术语、数字、例外说法、条件和引用，不能据此证明改写在语义上正确。把本地资料的术语和连续汉字对与初稿比较。若仍有多处未覆盖的表达，给出重合度较高的分句和候选资料编号，提示模型检查缺失前提。该匹配只能提示可能的遗漏，不能自行写入结论。对有此提示的阈值、排他性断言，单加语气词可能被拒绝。

按原始编号逐处校验，每处都要通过整篇的长度、安全与引文检查。已通过的修改保留。若仍有缺失或未通过的分句，剩余时间和编辑额度允许时最多再试一次。重试只带待处理分句、对应错误类别、原问题、本次公开资料与待处理分句引用的笔记摘录。整个返回结构无法解析时该轮没有可确认的分句。两次合计 7 秒预算，每次最多生成 900 个 token。网络错误、工具调用、未完整返回或修正仍不合格时，未处理的部分沿用初稿。取消请求会中断核验。核验前不输出待改文字。Java 单独累计核验请求返回的全部用量，未返回统计的失败请求无法计入，聊天上下文仍按主回答显示。日志只记录动作、用时、计数和错误类型。

上线时同时部署 fact_check.py、authority.py、supervisor.py、graph_service.py 和 Java 应用包。测试可在 agent 目录运行 python -B -m unittest test_fact_check test_supervisor。Java 桥接测试覆盖流式与非流式回复、初稿隔离和用量顺序。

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
