# 笔记助手公开资料的 100 题离线复测

2026 年 12 月 18 日 · 测试站 · 基线 `6960a4c`

**同一批 100 题，所选资料满足该题全部文字规则的比例由 70% 升到 100%，提高 30 个百分点。** 去掉文档标题后，单看摘要正文从 66 题提升到 100 题。没有请求真实大模型，本轮模型调用费用为 0 元。此结果不能推算用户收到的回答有多少正确，也没有测量真实问答耗时。

| 题组 | 标题和正文通过题数 | 仅正文通过题数 | 目标文档排在首位 | 目标文档进入前三 |
| --- | ---: | ---: | ---: | ---: |
| 第 1–70 题 | 50 → 70 | 46 → 70 | 66 → 67 | 70 → 70 |
| 第 71–100 题 | 20 → 30 | 20 → 30 | 26 → 26 | 30 → 30 |
| 合计 | 70 → 100 | 66 → 100 | 92 → 93 | 100 → 100 |

## 补了哪些内容

[上轮](assistant-evidence-offline.md)已经能为每题选到对应文档。问题在于有些本地摘要只写了结论，缺少步骤、例外或适用条件。这次只修改了[公开资料库](../agent/authority.py)中 90 条摘要的 37 条，未改标题、来源、检索逻辑、模型选择和复核策略。以下是几个能直接对照的例子。

| 题号 | 之前能看到什么 | 这次补充了什么 |
| --- | --- | --- |
| 20 | 什么时候创建线程、排队或拒绝任务 | 工作线程完成任务后如何继续取任务，为什么可以减少线程创建开销。见 [Oracle 线程复用说明](https://docs.oracle.com/javase/tutorial/essential/concurrency/pools.html)和 [ThreadPoolExecutor](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html)。 |
| 40、41 | 三次握手和两个方向分别关闭 | 连接建立的三个报文、两个方向的结束与确认、确认可以合并的情况和等待阶段。见 [TCP 标准](https://www.rfc-editor.org/rfc/rfc9293.html)。 |
| 71 | 释放锁前校验持有者 | 锁过期后旧请求为什么可能误删新锁，以及怎样原子地比较持有者标识并删除。见 [Redis 分布式锁](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)。 |
| 16、39 | 部分关键词只在标题出现 | 说明[慢查询日志](https://dev.mysql.com/doc/refman/8.4/en/slow-query-log.html)的输出和筛查条件，以及 [Kubernetes 探针](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/)失败后的不同处理。 |

100 题选到的文档集合均未变化，只有第 20 题的两份资料交换了顺序。新版有 93 题的目标文档排在第一，其余 7 题排在第二。58 题的资料文字发生了变化，42 题完全沿用旧版。按标题与正文合并、各条间加一个句号计算，每题平均从 93.03 字符变为 117.19 字符，最长从 269 变为 288 字符。字符数不等于模型计费的 token 数。

## 怎么判定覆盖

1. 固定 [100 题及顺序](../agent/knowledge/check_evidence.py)，每次只给检索程序原问题。按生成前的实际逻辑选择至多三条本地公开资料，核对其完整进入提示词。再读取[目标标题](../agent/knowledge/evidence-targets.tsv)与规则。运行中的助手不会加载这套题库或评分文件。
2. 第 1–70 题沿用[原有规则](../agent/knowledge/review-criteria.tsv)。上轮只统计了这 70 题。后 30 题原来只有[文字判据](../agent/knowledge/flash-holdout.tsv)，这次在改摘要前先将其转换为[可重复检查的规则](../agent/knowledge/flash-criteria.tsv)，再用同一套规则重跑新旧两版。旧版 70/100 是本次补测所得。
3. [评分程序](../agent/knowledge/score_review.py)对每题所选资料合并检查，需满足该题所有必需、禁止和条件规则。合计通过 323/365 → 365/365 项规则。再额外去掉标题复算，旧版第 16、39、42、43 题原本靠标题补足的词就能单独识别出来。
4. 文字规则可能漏掉同义表达，也可能放过语义相反的句子。部分提升来自把术语说得更明确。资料补充参考过这批题，结果只能说明这组已知问题的回归表现，不能代表新题、完整知识面的覆盖或回答事实正确率。

## 部署和隔离

本地 112 项、测试站加载已部署代码后 136 项检查通过。测试站的逐题结果与本地一致。94 道简答的模拟无依据补充均被拦截，正确正文与带条件的测试句均保留。100 道题的模拟引用检查均通过。

两个模拟账号对同一题并发执行，一侧流式、一侧普通，共 100 对、200 轮。使用同名同编号且正文不同的合成笔记，并混入其他账号的片段、失效版本和越权引用。检查模型输入、模拟复核输入、引用与最终回复，未见跨账号内容。测试使用真实的对话流程和权限过滤，以固定返回值替代模型与检索服务，不读取真实用户笔记或密钥。

测试站只替换公开资料文件，重启测试助手并写入测试库公开更新日志。Java 应用、页面及账号权限逻辑未修改。正式站未部署，进程、启动时间及抽查文件校验值与部署前一致。

## 离线复现

从仓库根目录运行。两次使用同一份评分程序与规则，第一次优先导入旧资料，第二次使用当前版。

```sh
prior=$(mktemp -d)
git show 6960a4c:agent/authority.py > "$prior/authority.py"
PYTHONPATH="$prior:agent" python3 -B agent/knowledge/check_coverage.py
PYTHONPATH=agent python3 -B agent/knowledge/check_coverage.py
PYTHONPATH=agent python3 -B agent/knowledge/check_evidence.py
PYTHONPATH=agent:agent/knowledge python3 -B -m unittest test_coverage
```

[覆盖检查](../agent/knowledge/check_coverage.py)依次输出题号、主题、目标排名、含标题时未通过的规则序号、仅正文未通过的规则序号和字符数。序号从该题第一项规则开始，`-` 表示全部通过。

## 逐题对照

各项结果按旧版 → 新版排列。「缺」表示有规则未满足，「过」表示满足全部规则。排名越小代表目标文档在本题所选资料中越靠前。链接指向目标文档，每题覆盖按本题全部已选资料合并计算。

| 题号 | 主题与检查重点 | 目标文档 | 排名 | 含标题 | 仅正文 |
| ---: | --- | --- | ---: | --- | --- |
| 1 | 缓存穿透 · 空值短缓存或前置过滤 | [Redis 布隆过滤器](https://redis.io/docs/latest/develop/data-types/probabilistic/bloom-filter/) | 1 → 1 | 过 → 过 | 过 → 过 |
| 2 | 缓存雪崩 · 集中失效导致回源压力 | [缓存回源与降载](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/) | 1 → 1 | 过 → 过 | 过 → 过 |
| 3 | 缓存击穿 · 热点并发重建需合并、互斥或逻辑过期 | [缓存回源与降载](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/) | 1 → 1 | 过 → 过 | 过 → 过 |
| 4 | 分布式锁 · 跨实例互斥、租约及超时风险 | [Redis 锁](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/) | 1 → 1 | 过 → 过 | 过 → 过 |
| 5 | 跳表 · 有序结构定位和区间遍历，限定紧凑编码 | [Redis 有序集合](https://redis.io/docs/latest/develop/data-types/sorted-sets/) | 1 → 1 | 过 → 过 | 过 → 过 |
| 6 | 持久化 · 持久化恢复、两者同时启用的优先级与文件限制 | [Redis 持久化](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 7 | 幻读 · 范围结果变化，区分隔离级别和读取方式 | [MySQL 8.4 一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 8 | 脏读 · 未提交版本可能被回滚 | [InnoDB 未提交读](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 9 | 间隙锁 · InnoDB 范围、隔离级别、锁定读 | [MySQL 8.4 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locks-set.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 10 | 乐观锁 · 版本条件更新和冲突处理 | [DynamoDB 乐观锁](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/BestPractices_OptimisticLocking.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 11 | 最左前缀 · 联合键排序、前缀和定位边界 | [MySQL 复合索引](https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 12 | 覆盖索引 · 查询和过滤所需列均可从索引获得 | [MySQL 索引覆盖](https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 13 | 聚簇索引 · 聚簇索引存行，缺主键时的后备选择 | [InnoDB 索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 14 | B+树 · 有序键、叶子连接和范围遍历 | [PostgreSQL B 树页](https://www.postgresql.org/docs/current/btree.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 15 | 索引失效 · 访问代价或无法使用常规定位，避免绝对化 | [MySQL 访问路径成本](https://dev.mysql.com/doc/refman/8.4/en/table-scan-avoidance.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 16 | 慢查询 · 慢日志、阈值、扫描行和输出条件 | [MySQL 8.4 慢查询日志](https://dev.mysql.com/doc/refman/8.4/en/slow-query-log.html) | 1 → 1 | 过 → 过 | 缺 → 过 |
| 17 | 读写分离 · 复制延迟及写后读旧版本 | [MySQL 异步复制](https://dev.mysql.com/doc/refman/8.4/en/replication.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 18 | 分库分表 · 水平路由与垂直拆分的依据 | [Azure 数据分区](https://learn.microsoft.com/en-us/azure/architecture/best-practices/data-partitioning) | 1 → 1 | 过 → 过 | 过 → 过 |
| 19 | 死锁 · 循环等待及可行预防或退出策略 | [Java 死锁](https://docs.oracle.com/javase/tutorial/essential/concurrency/deadlock.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 20 | 线程池 · 工作线程循环复用及饱和边界 | [Java 21 ThreadPoolExecutor](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html) | 2 → 1 | 缺 → 过 | 缺 → 过 |
| 21 | ThreadLocal · 同线程方法共享、不同线程隔离 | [Java 21 ThreadLocal](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ThreadLocal.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 22 | 双亲委派 · 父级优先与类身份或复用 | [Java ClassLoader](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ClassLoader.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 23 | 垃圾回收 · 从根判定可达性，区分具体收集器 | [Java 可达性](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ref/package-summary.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 24 | 多态 · 重写的实例方法按运行时对象派发 | [Java 动态派发](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.12.4.4) | 1 → 1 | 过 → 过 | 过 → 过 |
| 25 | 泛型 · 泛型的编译约束及擦除上界 | [Java 泛型检查](https://docs.oracle.com/javase/tutorial/java/generics/why.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 26 | 反射 · 加载类型、查找方法、调用并尊重访问检查 | [Java Class 方法查找](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Class.html) | 2 → 2 | 过 → 过 | 过 → 过 |
| 27 | 装箱 · 原始值转换为对应包装类，不泛化引用身份 | [Java 21 装箱](https://docs.oracle.com/javase/specs/jls/se21/html/jls-5.html#jls-5.1.7) | 1 → 1 | 过 → 过 | 过 → 过 |
| 28 | 序列化 · 对象流、实际对象和默认传递范围 | [Java 21 序列化](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/io/ObjectOutputStream.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 29 | 红黑树 · 链表树化的追加时点和表容量 | [OpenJDK 21 HashMap](https://raw.githubusercontent.com/openjdk/jdk21u/master/src/java.base/share/classes/java/util/HashMap.java) | 1 → 1 | 过 → 过 | 过 → 过 |
| 30 | 依赖注入 · 容器解析并交付依赖 | [Spring 依赖注入](https://docs.spring.io/spring-framework/reference/core/beans/dependencies/factory-collaborators.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 31 | 事务传播 · 传播行为、加入或新建与代理边界 | [Spring 事务传播](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html) | 2 → 2 | 过 → 过 | 过 → 过 |
| 32 | 幂等 · 业务唯一性、原子约束、重试与处理中 | [AWS 幂等状态](https://docs.aws.amazon.com/powertools/python/latest/utilities/idempotency/) | 2 → 2 | 缺 → 过 | 缺 → 过 |
| 33 | 延迟队列 · 延迟触发后核对订单状态并避免重复处理 | [RabbitMQ 到期投递](https://www.rabbitmq.com/docs/ttl) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 34 | 消息丢失 · 发送与消费确认、持久化、重发及重复 | [RabbitMQ 可靠性](https://www.rabbitmq.com/docs/reliability) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 35 | 限流 · 限流算法和超额处理 | [AWS API 限流](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 36 | 熔断 · 熔断范围、拒绝和半开恢复 | [Azure 熔断策略](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker) | 1 → 1 | 过 → 过 | 过 → 过 |
| 37 | 负载均衡 · 从可用实例中按策略选取 | [NGINX 负载均衡](https://nginx.org/en/docs/http/load_balancing.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 38 | 链路追踪 · 关联请求和跨度，区分总耗时与自身耗时 | [OpenTelemetry 链路](https://opentelemetry.io/docs/concepts/signals/traces/) | 1 → 1 | 过 → 过 | 过 → 过 |
| 39 | 健康检查 · 健康探测及存活与就绪的区别 | [Kubernetes 探测](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/) | 1 → 1 | 过 → 过 | 缺 → 过 |
| 40 | 三次握手 · 常规握手顺序和确认 | [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 41 | 四次挥手 · 分方向关闭、确认与等待 | [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 42 | DNS · 本地缓存和递归或迭代过程 | [DNS RFC 1034](https://www.rfc-editor.org/rfc/rfc1034.html) | 1 → 1 | 过 → 过 | 缺 → 过 |
| 43 | 跨域 · 同源、跨域读取与预检边界 | [浏览器 CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) | 1 → 1 | 过 → 过 | 缺 → 过 |
| 44 | JWT · 签名、声明、有效期和撤销状态 | [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 45 | 滑动窗口 · 左右边界、扩缩条件和适用性 | [USACO 滑动窗口](https://usaco.guide/silver/two-pointers) | 1 → 1 | 过 → 过 | 过 → 过 |
| 46 | 二分查找 · 有序、比较方向与区间缩小 | [二分查找](https://cp-algorithms.com/num_methods/binary_search.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 47 | 动态规划 · 记录子问题并复用 | [动态规划](https://cp-algorithms.com/dynamic_programming/intro-to-dp.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 48 | 交叉验证 · 分折、轮换验证和汇总 | [scikit-learn KFold](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.KFold.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 49 | 混淆矩阵 · 真值和预测值交叉计数及误判位置 | [scikit-learn confusion_matrix](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.confusion_matrix.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 50 | 多智能体 · 职责划分、任务路由与结果整合 | [LangChain 多智能体](https://docs.langchain.com/oss/python/langchain/multi-agent) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 51 | Redis 过期 · 过期与释放分离，含被动访问和主动检查 | [Redis 过期机制](https://redis.io/docs/latest/commands/expire/) | 1 → 1 | 过 → 过 | 过 → 过 |
| 52 | Redis 写入 · 普通覆盖清除原有效期，可显式保留 | [Redis SET 过期与覆盖](https://redis.io/docs/latest/commands/set/) | 1 → 1 | 过 → 过 | 过 → 过 |
| 53 | Redis 事务 · 运行错误与排队错误的区别及无回滚 | [Redis 事务](https://redis.io/docs/latest/develop/using-commands/transactions/) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 54 | NULL 比较 · 比较结果未知，空值检测使用 IS NULL | [MySQL NULL 比较](https://dev.mysql.com/doc/refman/8.4/en/working-with-null.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 55 | COUNT · 总行数和列非空值数 | [MySQL COUNT](https://dev.mysql.com/doc/refman/8.4/en/aggregate-functions.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 56 | 外连接 · 空补行不满足 WHERE，保留左行要放到 ON | [MySQL 外连接](https://dev.mysql.com/doc/refman/8.4/en/outer-join-simplification.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 57 | 唯一索引 · 可空唯一键容许多个 NULL | [MySQL 可空唯一索引](https://dev.mysql.com/doc/refman/8.4/en/create-index.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 58 | Java 字符串 · 对象身份与字符串内容比较 | [Java String.equals](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/String.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 59 | 可见性 · 可见性与复合操作原子性，可行替代 | [Java 21 内存模型](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4.5) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 60 | 集合键 · 相等蕴含同哈希，反向可碰撞 | [Java Object 契约](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Object.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 61 | 不可变列表 · 固定大小、数组视图、可替换 | [Java Arrays.asList](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Arrays.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 62 | 异常清理 · finally 返回覆盖之前结果 | [Java 21 异常控制流](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.20.2) | 1 → 1 | 过 → 过 | 过 → 过 |
| 63 | Spring 单例 · 实例共享与可变状态安全 | [Spring 单例作用域](https://docs.spring.io/spring-framework/reference/core/beans/factory-scopes.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 64 | 事务回滚 · 默认异常范围和可配置性 | [Spring 声明式回滚](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 65 | HTTP 缓存 · 复用前验证与禁止存储 | [HTTP RFC 9111 响应指令](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2) | 1 → 1 | 过 → 过 | 过 → 过 |
| 66 | HTTP 条件请求 · 304 复用已有表示，无需重传正文 | [HTTP 304](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5) | 1 → 1 | 过 → 过 | 过 → 过 |
| 67 | Cookie · 限制脚本，符合发送条件仍会携带 | [Cookie HttpOnly](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) | 1 → 1 | 过 → 过 | 过 → 过 |
| 68 | 队列顺序 · 栈后入先出和普通队列先入先出 | [Java Deque](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Deque.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 69 | 排序稳定性 · 相同关键字保持原有相对顺序 | [Python 稳定排序](https://docs.python.org/3/howto/sorting.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 70 | 模型评估 · 测试信息泄漏及只在训练集拟合 | [scikit-learn 数据泄漏](https://scikit-learn.org/stable/common_pitfalls.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 71 | 锁过期 · 释放锁时原子确认持有权，防误删 | [Redis 锁](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 72 | 缓存过滤 · 阳性可能误报，需查真实数据 | [Redis 布隆过滤器](https://redis.io/docs/latest/develop/data-types/probabilistic/bloom-filter/) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 73 | SET NX · 条件不成立则不改变值或有效期 | [Redis SET 过期与覆盖](https://redis.io/docs/latest/commands/set/) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 74 | 分值相同 · 同分按成员字节顺序 | [Redis ZRANGE](https://redis.io/docs/latest/commands/zrange/) | 2 → 2 | 过 → 过 | 过 → 过 |
| 75 | 日志恢复 · 多部件 AOF 的文件构成 | [Redis 7+ AOF](https://redis.io/docs/latest/management/persistence/) | 2 → 2 | 过 → 过 | 过 → 过 |
| 76 | 聚簇键选择 · 唯一索引列非空的要求与兜底 | [InnoDB 8.4 聚簇键](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 77 | 读写隔离 · 读已提交的快照与中间提交 | [MySQL 8.4 一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 78 | 索引成本 · 用成本解释小表扫描 | [MySQL 访问路径成本](https://dev.mysql.com/doc/refman/8.4/en/table-scan-avoidance.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 79 | 锁定范围 · 等值命中与范围的区别 | [MySQL 8.4 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locks-set.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 80 | 覆盖查询 · 索引覆盖须满足筛选和返回列 | [MySQL 索引覆盖](https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html) | 2 → 2 | 过 → 过 | 过 → 过 |
| 81 | 代理调用 · 自调用不能重新触发拦截，已有事务仍可能存在 | [Spring 代理](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 82 | 传播边界 · 内层提交独立于外层回滚 | [Spring 事务传播](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 83 | Bean 范围 · 按容器和定义界定单例 | [Spring 单例作用域](https://docs.spring.io/spring-framework/reference/core/beans/factory-scopes.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 84 | 反射继承 · 声明方法与继承的公开方法 | [Java Class 方法查找](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Class.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 85 | 反射异常 · 目标异常包装与原因访问 | [Java Method 调用](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/reflect/Method.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 86 | 线程池回收 · 默认策略与启用核心线程超时的前提 | [Java 21 线程池](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 87 | 内存可达性 · 循环与不可达，回收时机 | [Java 可达性](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ref/package-summary.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 88 | 装箱空值 · 拆箱 null 的异常 | [Java 21 装箱](https://docs.oracle.com/javase/specs/jls/se21/html/jls-5.html#jls-5.1.7) | 1 → 1 | 过 → 过 | 过 → 过 |
| 89 | 并发计数 · 两个原子操作的返回值 | [Java 原子计数](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 90 | 队列双端 · FIFO 的进出两端 | [Java Deque](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Deque.html) | 1 → 1 | 过 → 过 | 过 → 过 |
| 91 | 消息确认 · 发布确认与消费完成相互独立 | [RabbitMQ 确认](https://www.rabbitmq.com/docs/confirms) | 1 → 1 | 过 → 过 | 过 → 过 |
| 92 | 消息持久化 · 队列和消息均需要持久化 | [RabbitMQ 可靠性](https://www.rabbitmq.com/docs/reliability) | 1 → 1 | 过 → 过 | 过 → 过 |
| 93 | 消息死信 · 死信路由的前提和失败风险 | [RabbitMQ 死信](https://www.rabbitmq.com/docs/dlx) | 2 → 2 | 缺 → 过 | 缺 → 过 |
| 94 | 并发幂等 · 处理中不能当作成功，原子抢占 | [AWS 幂等状态](https://docs.aws.amazon.com/powertools/python/latest/utilities/idempotency/) | 1 → 1 | 过 → 过 | 过 → 过 |
| 95 | 支付重试 · 同一操作重试保持幂等键和参数 | [Stripe 幂等请求](https://docs.stripe.com/api/idempotent_requests) | 1 → 1 | 过 → 过 | 过 → 过 |
| 96 | 服务就绪 · 区分存活与就绪 | [Kubernetes 探测](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/) | 1 → 1 | 过 → 过 | 过 → 过 |
| 97 | 熔断恢复 · 半开后有限探测，按结果切换 | [Azure 熔断策略](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker) | 1 → 1 | 过 → 过 | 过 → 过 |
| 98 | 跨域预检 · 预检与实际请求 | [浏览器 CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) | 1 → 1 | 过 → 过 | 过 → 过 |
| 99 | 分折顺序 · 默认不打乱与 shuffle 开关 | [scikit-learn KFold](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.KFold.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
| 100 | 有序查找 · 降序数组中较大目标在左侧 | [二分查找](https://cp-algorithms.com/num_methods/binary_search.html) | 1 → 1 | 缺 → 过 | 缺 → 过 |
