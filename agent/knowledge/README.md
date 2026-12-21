# RAG 测试站知识库与助手问答

## 指定笔记内补查原句

明确指定篇目或按历史引用顺序追问时，`personal_notes.py` 解析主题。`grounding.py` 只对本轮已核实归属、版本、篇目并完成来源登记的笔记去重和补查。`note_facts.py` 在这些笔记正文中按主题、数值和条件选取原句，区分正文和代码。`citations.py` 对补取的句子逐行核对来源，不跨行拼接。四个文件需一起安装，未增加对外请求或共享缓存。

[旧题排查与 60 道新题的结果](../../docs/assistant-passages-offline.md)包含留出方法、首次对照和未命中的题目。`check_unseen.py` 依赖 `check_answer.py`、`check_personal.py` 和原题表。只在禁用外部连接的测试环境，把测试库只读查询限制到单个授权账号并通过标准输入传入。先用 `--seal` 确定样本摘要，固定待比较的代码后再运行两版。摘要不一致时不可直接比较。对外仅使用脱敏题号、公开主题序号、命中标志和正文长度。

### 2026-12-21 测试站复验

同一批 60 题和 12 月 18 日的样本摘要一致。旧版与首次按主题补查版本均为 59/60。第 30 题第二篇的前四段没有独立出现所问术语，正文内有原句。对用户明确指定多篇、且能单独解析主题的用途问题，允许在每篇已登记来源、通过账号和版本核对的正文里直接查找完整术语。单篇、未指名和历史追问保留摘录确认。敏感行、引用和字数限制不变。部署时同时更新检索目录的 `grounding.py` 和 `note_facts.py`。

测试站安装前后均取齐 60/60，模拟引用通过 60/60。个人笔记 100 题取齐原句 100/100，范围回归 62/62。独立的公开资料 100 题中第一名命中 93，前三名命中 100。170 项单测通过。原 60 题已参与定位，这次结果只能视为回归。未生成付费回答。

另在下方两组课程材料中，用没有主题词的介绍替代第二篇首段，轮用前三种用途问法。显式多篇补查前取齐第二篇目标句 0/31，开启后 31/31。没有补入不含主题的句子。该实验只测补查函数，未走向量检索。

### 跨篇用途问句的本地对照

2026-12-21。第 30 题的脱敏问法是“笔记《甲》与《乙》里，HTTP在各自的场景起什么作用？分开引用。”旧版把提问里的“作用”和 HTTP 一起打分。已有摘录命中两个词时，只命中 HTTP 的原句被排除。现在仅对能完整解析的单主题用途问句，在每篇已有摘录里确认主题，再按主题原样补查。带额外条件或第二个问题的问句仍走原匹配。授权、敏感行过滤、正文预算和来源核验没有变化。

在项目根目录设置 `COURSE_MD` 为本地逐节笔记 Markdown 路径，运行以下命令。比较旧版本时，把相同脚本放到旧版检索目录，用旧版的模块路径运行。脚本不输出篇名、原文或账号信息。

```bash
export PYTHONPATH=agent:agent/knowledge
python3 -B agent/knowledge/check_pair_topics.py "$COURSE_MD" --seal
python3 -B agent/knowledge/check_pair_topics.py "$COURSE_MD"
python3 -B agent/knowledge/check_pair_topics.py "$COURSE_MD" --holdout --seal
python3 -B agent/knowledge/check_pair_topics.py "$COURSE_MD" --holdout
```

以《AI 大模型面试 100 问》的章节模拟笔记。每侧固定第一条主题句为已知摘录，要求补回最后一条预选句并保留对应引用。两版样本摘要一致。首批用于调试，第二批排除首批全部章节和目标句。表中字符数只含补入的正文。

| 样本 | 基线 c733418 | 本次 | 补入字符数 | 错换编号后拒绝 |
| --- | ---: | ---: | ---: | ---: |
| 40 节，24 组 | 22/24 | 24/24 | 3474 → 3764 | 47/47 |
| 另 12 节，7 组 | 6/7 | 7/7 | 989 → 1159 | 14/14 |

另有 1 条短语在双方都出现，无法用来判别错引。输出列依次为题号、双篇取齐、取齐且模拟引用通过、不含主题字串的补句数、补句字符数、可交换测试的引文数、错引通过数、共享短语数。本地只验证补句与模拟引用，未从向量索引检索，未重跑原始 60 题或验证真实模型。

## 个人笔记回答的条件核验

检索目录增加 `note_facts.py`，与 `citations.py`、`grounding.py` 及对话目录 `graph_service.py` 一起安装。候选句只取自本轮经查验的摘录或已授权的当前页。提取的限定词、环境、原句及量值放在原用户材料里，不写入系统提示、日志或跨会话缓存。核对时重新取引用对应的上下文，按短句检查条件、数值、来源和明显的因果倒置。对缺乏依据的高风险结论提示无法确认，撤销该句的定位标记，保留其他句。普通公开问答仍使用原来的资料复核。

[100 题方法和结果](../../docs/assistant-answer-offline.md)列出固定证据与实际检索两组判据。测试脚本 `check_answer.py` 与 `check_personal.py` 共用离线限制，仅读取测试服务器内的单账号快照。另运行 `test_note_facts`、`test_evidence_flow` 核对同名笔记、多账号并发和分包回复。规则不能替代语义判断。

## 个人笔记范围与原文定位

显式篇名、按引用顺序追问和限定原文的问题由对话目录的 `personal_notes.py` 解析。个人笔记问题用本地检索，跳过外部查询改写。上一轮引用仅指示顺序，服务端按当前账号匹配篇目、检查索引和在库版本。指定篇目最多六篇，逐篇取段再交替合并。查不到时不得改查其他账号或用同主题笔记冒充。其他提问沿用原有处理。

同步更新对话目录的 `graph_service.py`、`supervisor.py`、`personal_notes.py` 和检索目录的 `grounding.py`、`citations.py`。开发包的 GraphClient、AgentController 与 assistant.js 负责传递上轮篇目和本轮定位标记。来源仍使用应用签发的原路径，定位标记仅用于在当前可读页面内匹配正文，不参与授权。图片识别、旧链接及不能唯一匹配的片段仍打开整篇。见[离线验证与复现步骤](../../docs/assistant-personal-offline.md)。

## 旧配图、单题改写与引用校验

仅在测试站启用。图片服务与 OCR 使用同一份经核对的静态清单，不给整个上传目录开放访问。清单中的路径指向隔离的只读副本。以下文件均在服务器内生成，禁止将原图、识别文本或清单提交到仓库。

1. 由管理员核对测试库原笔记（未删除、非副本）、所有者与本地图片的对应关系。将相对路径限定为 redis、mysql 或 java-ch7 下的两位数字文件，保留正文实际引用的 -clean 版本。拒绝重名、软链接和外部地址。在检索目录的 legacy/owners.tsv 里每行以制表符分隔所有者编号、笔记编号、slug、相对路径，同目录保留对应只读文件。目录只允许应用和检索服务读取。只有测试应用服务的 NOTES_LEGACY_IMAGES 指向该目录，重启后加载。旧路径仍需登录，每次请求再核对在库原文是否引用该图片、所有者、删除和推荐可见性。原 /media/notes 接口不变。
2. OCR 在测试机本地执行，Ubuntu 的 tesseract-ocr、简体中文、英文与依赖仅解包到 offline-ocr。设定其 PATH、LD_LIBRARY_PATH、TESSDATA_PREFIX 以及 OMP_THREAD_LIMIT=1。用 notes-rag-dev 账号在禁网、只读、限 CPU 和内存的临时任务中运行 python3 -B recognize.py /opt/apps/notes-rag-dev/legacy，输出重定向到受保护的临时文件。可用 --resume 从标准输入读取同一批次的先前结果，按文件摘要复用并重试稀疏文本。GIF 只处理静态帧。先核对清单条数，成功后以 root 属主、服务组只读权限原子替换 legacy/recognized.jsonl。更新文件后运行 notes-rag-dev.service。图片变动时需重新导入，尚未自动识别新上传的图片。
3. image_text.py 按所有者、原笔记编号、slug、原文图片链接和文件摘要匹配，识别文字仅附加到索引快照。索引和问答复核共用相同逻辑。正文未变也会因识别内容变动触发增量重建。图片或引用变更、删除后旧证据无法通过复核。OCR 片段按图片分段，保留所属章节，链接仍打开原笔记。删除配置并撤下识别文件后重新同步可停用。
4. 单题改写请求 JSON 对象 term 和 alternate，仍接受旧格式。原问题始终保留。回答使用原文短语与编号配对，citations.py 缓冲跨数据包的标注，在对应资料中核验短语后才发出普通编号。旧格式按相邻文本重合检查。字符串匹配只能减少错引，不能判断全部语义或证明笔记正确。日志只记每轮候选图文数量、是否有原文锚点命中图文以及被拒标注数。
5. 部署时一并安装 image_text.py、recognize.py、citations.py、test_evidence.py，更新 chunks.py、indexer.py、multi_query.py、grounding.py 和对话目录的 graph_service.py。原测试命令增加 test_evidence。旧图恢复还需新版开发包和上述测试站专用目录配置。

## 实际问答

在 2.4 基础上，更新检索目录中的 grounding.py、multi_query.py 和 test_grounding.py、对话服务的 graph_service.py、测试服务单元与 Java 包。不需数据库迁移或新端口。测试站 notes-agent-dev 以 notes-rag-dev 身份通过私有套接字访问独立索引，查询连接默认只读。服务单元优先加载虚拟环境依赖，避免系统 typing_extensions 版本冲突。原有站内搜索、note_search_chunk 和页面不变。不要配置 NOTES_EMBEDDINGS_URL 来开启此索引。

1. 仅 NOTES_RAG_DEV=1 时，在已有双向认证连接内执行检索。登录身份来自 Java。图片、显式引用页面、文件、部分闲聊与操作请求不预检索。其余问题按问句标记与技术词规则判断，最多 512 字。原工具仍可按需补查。改写使用本轮选择的模型，单独计入用量，无工具、重试和历史消息。改写失败保留原问题。检索串行执行，等待超过 5 秒或本地检索故障则回到原有流程。
2. 2.4 取同一账号最多 10 个候选。verify_notes 由 Java 只读查询 notes_test 当前未删除且非目录的本人记录，限定候选编号。RagEvidence.java 的字段、时间表示和排序必须与 snapshot.sql 一致。Python 用 indexer.snapshot 重算版本，正文、注释、标签等任一变化都丢弃旧片段。最多使用 6 个通过验证的结果。通用简答在注册来源前再按原问题与正文、章节标题的词项重合度、已有排序和图片来源筛选，降低图片权重，去除高度重合的摘录，保留最多 3 段及相应原始上下文。已选到本地公开要点时，过滤只有技术名称相同且正文和问题、公开要点均缺乏具体关联的片段。没有正文关键词重合时，按原排序保留筛选后最多 2 段以兼顾同义改写。指定笔记和项目问答不做这项通用简答筛选。该方法不判定笔记本身的真伪。完整复核记录只在本机处理，提交模型的资料只有选中片段的有限上下文、标题、章节、slug 和来源编号。
3. register_notes 由 Java 根据刚才复核通过的记录分配来源编号和原文路径。这两种事件不开放给模型。回复后按正文独立编号过滤笔记链接，包含工具补查的笔记。有数字或比较运算符的原文短语，在同一段里核对符号、数值和小数点。公开要点不能生成笔记编号。沿用已有参考来源组件，不改变前端。日志仅统计检索路数、通过复核的片段数、候选来源数和模型轮次。无文字的截图不会被识别。
4. 在测试站检索环境运行 python -B -m unittest test_grounding test_index test_ranking test_rerank test_multi_query，再用站内助手逐题核验。临时回退时关闭 NOTES_RAG_DEV 并仅重启 notes-agent-dev。需要完整回退时恢复旧服务单元、Python 文件和开发包。定时索引与原有助手工具可独立工作。

## 2.4 查询改写和多路召回

在 2.3 独立目录部署 multi_query.py、compare_queries.py、test_multi_query.py 和 test_index.py。graph-lib 是测试站 Python 3.12 对话服务已安装依赖的独立副本，版本见上级 requirements.txt。仅按需执行的检索进程使用这个目录。未修改定时索引服务、网站、数据库结构或原对话服务。回退时使用 2.3 的 RerankingRetriever 并恢复测试脚本，无需重建向量。

在受信任的后台调用 MultiQueryRetriever(encoder).search(db, owner, current, query, limit=5, model=model)。调用方按请求提供未绑定工具的 LangChain 对话模型，例如 ChatDeepSeek 的 deepseek-flash，设置调用超时和零重试，请求结束关闭客户端。账号和最新范围必须来自可信应用端。浏览器密钥不落盘，不在知识库服务配置公共密钥。尚未把本站对话请求切换到此流程。

1. LangGraph 的 rewrite_query 节点只把问句发给模型，接收最多两个检索短语，逐项限制长度、去重并检查 JSON 结构。简短的直接查词跳过模型。缺少模型、调用失败或结果无效时沿用原问句。查询改写不读取笔记或历史对话。
2. retrieve 节点依次对原问题和每条有效改写执行原有混合检索和重排，每路至多 15 个授权片段。最多三路串行，避免增加同机并发负载。
3. merge 节点按笔记编号和片段位置去重，累加带权倒数排名和完整短语匹配分，优先保留各路首条证据。合并后至多 15 条，按调用方范围和索引就绪版本复核，保留原文、上下文及定位元数据。对外使用还需在应用端复核最新权限。

评测用的 [Flash 输出](../../docs/evaluation/flash24.json) 放在测试目录 evaluation 下，只有 compare_queries.py 显式传入 --replay 才会读取。使用同一批 Flash 改写比较检索，避免每次重新生成造成波动。生成时只提供原始问题和序号，改写指令见 rewrite_prompt。题库预期词用于事后评分和单独的直接查词组。线上逐题调用模型时，延迟和改写内容可能不同。

## 2.3 片段重排

在 2.2 目录部署 hybrid.py、rerank.py、evaluate.py、compare_rerank.py、test_index.py 和 test_rerank.py，无新增依赖、端口或表。回退时切回 HybridRetriever，按备份恢复 2.2 的同名模块。全文检索与对话服务均未切换。

在受信任后台调用 RerankingRetriever(encoder).search(db, owner, current, query, limit=5)。从 2.2 按原规则取得至多 15 条授权片段，并在同一条查询中复用问题向量取余弦相似度。原 HybridRetriever.search 返回格式保持不变。

- 按融合分、初排位置、余弦相似度、正文与单句关键词覆盖、标题和标签匹配、本次查询的完整字面匹配打分。短片段缺少匹配标题及完整查询时适当降权。每次选出一段后，根据正文词集的交并比降低同源和近似重复结果的优先级。分数用于当前问题内排序。
- 默认选出五条，沿用原笔记编号、片段位置、节名、视频时间点等元数据和上下文。上层仍需核对实时权限。当前没有调用外部重排模型或生成答案。
- 执行 compare_rerank.py 时固定同一份来源快照，在只读事务中对每题只召回一次。预期词只用于事后打分和独立的查词对照。逐题比对所有片段的原文、上下文和来源，确保重排只改变顺序。评测保留 15 条以便比较前十和候选覆盖率。

## 2.2 混合检索

在 2.1 测试目录安装 ranking.py、hybrid.py、evaluate.py、test_ranking.py、test_index.py 即可。无新依赖、端口或数据库迁移，不需重启。回退时恢复原评测及测试脚本，改用 indexer.search。独立索引的生成与更新方式不变。

后台按需调用 HybridRetriever(encoder).search(db, owner, current, query, limit=15)。调用方负责从受信任的请求上下文确定账号，并提供最新的 snapshot 结果。返回笔记编号、段序号、元数据、原文、上下文和融合分。最终顺序包含同篇分散规则，不要按分数再次排序。

- 向量取余弦距离最近的 20 段，正文 BM25 取 20 段，标题、节名、标签和个人标签匹配取 10 篇的代表段。中文按相邻双字切分，英文保留完整标识符并拆解复合名称。
- RRF 对每路从 1 开始的名次累加权重除以 (5 + 名次)。语义和正文的权重为 1。完整查询匹配字段的权重为 1.5，长问句里包含某个完整字段的权重为 0.4。同篇前两段优先参与，更多段落用来补足剩余名额。
- BM25 的词频和文档频率仅在当前账号的有效片段中计算。每个检索器仅在进程内缓存一份倒排索引。账号或可用版本集合变化后重建。初次查询包含构建时间，常规计时单独列出。取回原文时再次核对账号和版本。

## 数据流

- sync.sh 从本机 notes-pg 容器的 notes_test 做一次有超时的只读查询。snapshot.sql 的范围为每个账号自己的未删除非目录条目，包括正文、标签、个人标签、领域、本人注释、试题文字和项目说明。不会取其他人评论、图片二进制、账号凭据或会话。结果只过管道，以低权限账号解析，错误日志只记异常类别和状态码。空正文且无结构化内容时用摘要或标题。
- 每轮按原文、元数据、模型和处理版本计算摘要，在隔离库对账。现阶段每轮读取全部原文，只有变化项进入推理。软删、硬删和归属变化会清除旧任务与切片。可变数据量变大后再评估改用变更队列。
- 每个任务单独提交，失败按 1 到 64 分钟退避，崩溃后从未完成任务继续。保留待更新条目的旧向量用于本篇复用，active_passage 过滤未就绪项。检索还须用可信来源的最新账号与版本集合过滤。未来接入助手时由 Java 从登录身份取范围并复核权限，不能接受模型或浏览器传入的账号，也不能直接把视图当实时授权。
- Markdown 保留标题层级、代码围栏内的标题符号、课程时间链接。试卷按题拆分，项目按字段，注释按原文与解释。长段按分词结果选取 256 至 352 个 token，末段可更短，相邻窗口重叠 48 个 token，保留本节约 1500 字符上下文和节内字符范围。短节不跨题拼接。代码过长时也会分窗。正文不设固定片数上限。
- 使用测试站领域模型的独立副本 BAAI/bge-small-zh-v1.5，单线程 ONNX CPU 推理，512 维归一化向量，不截断超限输入。输入包含标题、节名和标签。按模型、分词文件、版本与输入计算复用键。更改切片等规则时递增 encoder.VERSION 中的版本号。更换模型或规则将触发重建。
- 定时任务每次结束后约一分钟启动下一轮。单轮普通处理在 60 秒后停止领取下一篇。首次批量导入可用同等隔离和限额的一次性服务执行 bash sync.sh --backfill，处理窗口 900 秒，服务超时需大于该值。不要与定时任务并行启动。会话级锁防止重复处理。

## 运行环境

仅用于 Ubuntu 24.04 x86_64 测试机。先备份 notes_test 并校验。使用独立无登录系统账号 notes-vector-dev 和 notes-rag-dev，程序与模型由 root 管理，服务账号只有读权限。应用根目录 /opt/apps/notes-rag-dev。保留测试站领域模型的 model.onnx、tokenizer.json 和 lib 副本（onnxruntime 1.20.1、tokenizers 0.20.3、numpy 1.26.4）。代码放在同一层。

从系统软件源用 apt-get download 下载 postgresql-16、postgresql-client-16、postgresql-16-pgvector、libpq5、python3-psycopg 和 python3-typing-extensions。使用 dpkg-deb -x 解包到上述应用根，保留 usr 层级及只读可执行权限。在 usr/lib/x86_64-linux-gnu 下创建 libpq.so 指向 libpq.so.5 的相对链接，系统需有 ld。测试机版本为 PostgreSQL 16.16、pgvector 0.6.0、psycopg 3.1.17。二进制独立维护，系统升级不会自动替换这些文件。

1. 在空的 /var/lib/notes-vector-dev（0700，属主 notes-vector-dev）下以该用户执行独立目录的 usr/lib/postgresql/16/bin/initdb，使用 --auth-local=peer --auth-host=reject --locale=C.UTF-8 --encoding=UTF8。安装三个 systemd 文件，重载后启动 notes-vector-dev。数据库无 TCP 监听，使用 /run/notes-vector-dev 下的套接字，编号 17995。
2. 以下操作只在新实例做一次。使用应用目录下的 usr/lib/postgresql/16/bin/psql，指定 -X -h /run/notes-vector-dev -p 17995，并指定 LD_LIBRARY_PATH 为解包的 libpq 所在目录。以系统账号 notes-vector-dev 连接 postgres，执行以下语句。

```sql
CREATE ROLE "notes-rag-dev" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 3;
CREATE DATABASE notes_rag_dev;
REVOKE ALL ON DATABASE notes_rag_dev FROM PUBLIC;
GRANT CONNECT,TEMPORARY ON DATABASE notes_rag_dev TO "notes-rag-dev";
\connect notes_rag_dev
CREATE EXTENSION vector;
CREATE SCHEMA rag AUTHORIZATION "notes-rag-dev";
ALTER ROLE "notes-rag-dev" IN DATABASE notes_rag_dev SET search_path=rag,public;
```

3. 以系统账号 notes-rag-dev 连接该套接字的 notes_rag_dev，执行 schema.sql。运行测试，再启动定时器。systemctl enable --now notes-vector-dev.service notes-rag-dev.timer。日志只核对统计，异常时检查失败任务数、系统限额和驱动。回退时先停用定时器，等当前任务完成，再停用独立向量服务。保留数据目录。不需要回退网站应用或共享库结构。
4. 数据目录含私有笔记内容，以用户数据标准保护。不要同步到其他站点或提交仓库。本目录明确绑定测试环境，不可直接复用作正式部署。

## 验收

在测试专用目录运行。test_index.py 仅使用独立库的临时表并回滚，故障注入会记录一次预期错误。evaluate.py 等待索引完整后运行，账号编号来自受信任的测试库。每次只输出主题、排名和统计。

```sh
cd /opt/apps/notes-rag-dev
rag_python() {
    runuser -u notes-rag-dev -- env LD_LIBRARY_PATH="$PWD/usr/lib/x86_64-linux-gnu" \
        PYTHONPATH="$PWD/graph-lib:$PWD/usr/lib/python3/dist-packages:$PWD/lib" OPENBLAS_NUM_THREADS=1 \
        LANGSMITH_TRACING=false LANGCHAIN_TRACING_V2=false \
        TOKENIZERS_PARALLELISM=false nice -n 15 /usr/bin/python3 -Bs "$@"
}
rag_python -m unittest -v test_ranking test_rerank test_multi_query test_index
# 原问题和查词的 2.3、2.4 对照。先在内存中验证快照完整，避免将截断的输入用于评测。
set -o pipefail
docker exec -i notes-pg psql -XqAt -U notes -d notes_test -v ON_ERROR_STOP=1 <snapshot.sql |
    python3 -c 'import json,sys; raw=sys.stdin.buffer.read(); json.loads(raw); sys.stdout.buffer.write(raw)' |
    rag_python compare_queries.py "${TEST_OWNER_ID:?}" --replay evaluation/flash24.json
# 同时运行自然语言与主题词两组 2.2、2.3 对照。
docker exec -i notes-pg psql -XqAt -U notes -d notes_test -v ON_ERROR_STOP=1 <snapshot.sql |
    rag_python compare_rerank.py "${TEST_OWNER_ID:?}"
# 旧版 2.1、2.2 对照。
# 追加 --topics 可改用主题名做对照。
docker exec -i notes-pg psql -XqAt -U notes -d notes_test -v ON_ERROR_STOP=1 <snapshot.sql |
    rag_python evaluate.py "${TEST_OWNER_ID:?}" --compare
```

baseline.tsv 固定 50 个技术问题和预期主题词。--compare 在同一快照上逐题交替执行先后顺序，输出主题词、纯向量排名和混合排名。去掉该参数可单跑原基线。以标题、节名或片段命中对应词作为近似相关性标记，按片段排名计算前 5、前 10 命中数和前 10 平均倒数排名。预热后计时包含问题向量化、权限范围构造和各自完整检索过程，排除快照读取、网络及回答生成。首个混合请求在模型预热后单独计时。测试题用于调试融合规则，后续需增加独立题集和人工相关性标注，尤其审查同义表达与只提到关键词的误判。
