# 同一批初稿分别交给 Flash 和 Pro 复核

2026 年 12 月 18 日 · 仅测试站 · 70 道相同问题 · 70 份初稿 · 两组各 70 次独立复核，另计重试

**结论**　两种复核各净增 1 题，Flash 在本次实验中更快、估算费用更低。高风险的 46 题里，Flash 净增 1 题，Pro 改对 1 题又改错 1 题。目前没有证据支持扩大 Pro 自动复核。

## 严格正确率、等待时间与费用

| 方案 | 严格正确 | 净增题数 | 相对初稿 | 中位秒数 | 平均秒数 | P95 秒数 | 70 题估算美元 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 初稿 | 33/70（47.1%） | 0 | — | 3.091 | 3.546 | 5.152 | 0.10355 |
| Flash | 34/70（48.6%） | 1 | +1.4 个百分点 | 4.445 | 5.004 | 7.301 | 0.15292 |
| Pro | 34/70（48.6%） | 1 | +1.4 个百分点 | 6.586 | 6.537 | 9.864 | 0.31138 |

同一题的初稿由 Flash 生成一次。复核组费用包含这一份初稿和本组所有已返回的复核用量。表中的两个复核方案是二选一的估算，每题只计算一次初稿用量。下方另列复核本身的增量成本。

| 题组 | 初稿 | Flash 复核后 | Pro 复核后 |
| --- | --- | --- | --- |
| 原题 | 22/50（44.0%） | 23/50（46.0%） | 22/50（44.0%） |
| 追加题 | 11/20（55.0%） | 11/20（55.0%） | 12/20（60.0%） |
| 高风险 | 18/46（39.1%） | 19/46（41.3%） | 18/46（39.1%） |
| 其他 | 15/24（62.5%） | 15/24（62.5%） | 16/24（66.7%） |

高风险分组使用网站已有的支付、权限、回滚、数值和版本边界、图片引用等规则，仅用于分组。日常是否触发复核与本次实验分开处理。

| 模型 | 复核中位秒数 | 总耗时中位数增量¹ | 新增美元 | 较初稿费用 | 文本变化题数 | 重试题数 | 未完全通过内部校验 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Flash | 1.361 | 1.354 | 0.04936 | +47.7% | 3 | 39 | 40 |
| Pro | 3.073 | 3.495 | 0.20783 | +200.7% | 10 | 39 | 26 |

¹ 此列为两组总耗时中位数之差。复核中位秒数单独按每题复核耗时计算。内部校验检查修改与依据、格式、引用等要求，未通过会保留相应原文，和整题事实判断分开。

## 测试站平常如何选择模型

测试站保留原先按风险和账号设置选择模型的方式。用本次结果逐题模拟已开启高风险 Pro 复核的测试账号，会有 8 题跳过、18 题用 Flash、44 题用 Pro。按这一组合，严格正确 33/70（47.1%），第 2 题改对、第 3 题改错，估算中位 5.137 秒、P95 为 8.549 秒、费用 0.24655 美元。这是同批结果的重组估算，没有再单独跑一轮。其他账号未自动开启 Pro。

## 哪些题改对了，哪些题改错了

| 前后对照 | 转为正确的题号 | 不再正确的题号 |
| --- | --- | --- |
| 初稿 → Flash | 14 | 无 |
| 初稿 → Pro | 2、66 | 3 |
| Flash → Pro | 2、66 | 3、14 |

两种终稿中，60 题的原始文本完全一致。严格判读结果同时正确的有 32 题，同时未达标的有 34 题。差异来自少量题，单次测试不能证明长期优劣。

第 14 题中，Flash 去掉了对索引非叶节点内容的错误补充。Pro 在第 2、66 题收窄了绝对说法，却在第 3 题删掉了逻辑过期时返回旧值和异步重建的说明。第 27、39 题 Pro 的变化仅涉及引用标记或首尾空白，已按相同正文盲评。

### 37 份未完全正确的初稿，问题卡在哪里

| 模型 | 未记录冲突或缺条件 | 标出问题后仍保留原文 | 文本有变化但仍未达标 | 改对 |
| --- | --- | --- | --- | --- |
| Flash | 22 | 14 | 0 | 1 |
| Pro | 20 | 9 | 6 | 2 |

这里按整题统计，只要有一处分句被标为冲突或缺条件，就算该题标出了问题。标注可能针对不同错误，也可能误报。未记录的情形包括依据不足和未核对。文本变化包括引用编号的变化。

- 第 26 题的[反射访问条件](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/reflect/AccessibleObject.html)和第 32 题的[幂等处理中状态](https://docs.aws.amazon.com/powertools/python/latest/utilities/idempotency/)已进入两组复核。两题中两个模型都标出了问题并重试，最终都未通过校验，保留了原文。
- 第 31 至 40 题的脱敏正文全部未变。Flash 有 6 题校验未通过而保留原文，另 4 题未改。Pro 对应为 5 题与 4 题，另 1 题仅改变引用或首尾空白。两组都没有缺失用量的请求，未见超时中断。
- 第 53 题拿到了区分入队与执行错误的[Redis 事务文档要点](https://redis.io/docs/latest/develop/using-commands/transactions/)，两组最后仍保留前后冲突的表述。下一步可单独检查复核漏判、原句保留与改错，优先解决有对应依据却改不对的情况。

## 公开资料检索

| 检索阶段 | 原版至少一条 | 新版至少一条 |
| --- | --- | --- |
| 只按问题检索 | 24/70（34.3%） | 70/70（100.0%） |
| 同一问题与同一初稿 | 41/70（58.6%） | 70/70（100.0%） |
| 可选公开编号的分句 | 254/530（47.9%） | 499/530（94.2%） |

例如第 10 题旧版排第一的是 Java 自增，新版优先找到版本号与乐观锁。第 33 题从 Redis 锁换成了 RabbitMQ 到期投递。排名靠后的候选仍有同词异义问题，例如第 35 题问接口限流，除限流资料外还召回了数组算法中的滑动窗口。

分句统计按旧版的词面重合规则与新版的词面或主题别名规则分别回放。公开资料可用于该整句下的各分句，编号可选仅代表有资格用于复核，不能保证资料能证实这个分句。

公开资料从 41 条增加到 90 条。新资料只进入复核。按[问题和初稿](../agent/authority.py)匹配主题词和别名，在相关文档内按问题、句子覆盖和术语区分度排序，每题至多 4 条。旧版检索使用部署前的代码，对同一批初稿离线回放。49 题还带有当前账号此次已引用的笔记摘录。

没有另调模型复核旧版检索结果，不能据此计算单独扩充资料对最终准确率的贡献。题库是已知的回归样本，资料主题按已有缺口补充，结果不能外推到未见问题。未在回答链路放入题号、测试数据或评分规则。检索在本地完成，公开来源是预先整理的文档要点，未在请求时联网搜索。

| 模型 | 公开资料支持 | 笔记支持 | 冲突 | 缺条件 | 依据不足 | 未核对 |
| --- | --- | --- | --- | --- | --- | --- |
| Flash | 230 | 23 | 4 | 24 | 143 | 106 |
| Pro | 300 | 18 | 35 | 13 | 137 | 27 |

以上按分句计数，取最后一次可解析的复核判断。分句也可能包含多个事实，或仅为承上启下的连接语。模型自述有依据仍可能出错。

## 测试方法和计费范围

- 题单与上次相同，依序为[原 50 题](../agent/knowledge/baseline.tsv)及[追加 20 题](../agent/knowledge/review-holdout.tsv)。各行由编号（b1 至 b70）、制表符、问题和换行构成，SHA-256 为 `08622678455f0a8bed1f0d4e47d295f71db85401b29d1650835790ecc647deeb`。
- 使用测试站的应用包、已部署的助手代码、测试账号的真实模型权限及只读测试库。问题独立，未写入聊天历史或笔记。先让原问答链路完成检索、初稿和引用处理，再用同一份内容串行调用两次实际复核。日志确认 70 题全部走 LangGraph 三路检索。初稿模型始终为 deepseek-flash。
- 每组使用相同的 7 秒复核总预算、单次 900 个输出 token 上限和至多一次局部重试。首轮系统提示、问题、初稿、资料、分句可用编号、候选修改与请求参数序列化后逐题比对 SHA-256，排除模型名后 70/70 组完全一致。各自重试仅使用初次资料子集和各自未通过的部分。模型次序用固定种子 1812 打乱，各先执行 35 题。复核没有工具权限。
- 按原策略这批初稿有 62 题会触发复核。仅在独立评测进程内强制两组对全部题目进行复核，包含日常简答范围外的 54、58、60 题。保留这三题原有的初稿提示与检索深度。第 16 题后调整评测工具，最初漏传了请求处理参数，第 17 题三次在进入模型前中止，无配对结果。补齐参数后从第 17 题继续，前 16 题未重新生成。
- 复核前时间为 Java 端从开始请求至收到完整回复的耗时减去两组共同的临时评测用时。各方案时间为此基线加对应复核计时，未把另一模型的等待算进去。包括第 1、17 题冷启动，不含题间暂停。两组总时长是按实测环节重建的完整回答时间，未测首字延迟。P95 取升序第 ⌈题数 × 0.95⌉ 项。

- 没有把原始笔记或密钥导出到本机。回答去除引用序号并遮蔽链接、账号、联系方式等，按十题一批打乱题序和同题版本顺序，不显示模型与修改动作。脱敏去重后共判读 80 份，记录各版本的评分后再恢复对应关系。严格正确要求回答主结论、必要条件和主动补充的说法均成立。重复说明和纯粹的引文变化不单独扣事实分。单一评估者判读，可能有边界分歧，未做独立双评。完成后已删除本机与评测服务器的临时问答文件及版本对应表。

为对照上次的固定检查，同时记录[关键要点规则](../agent/knowledge/review-criteria.tsv)通过率。规则匹配不等于整篇准确，不能与严格判读混算。

| 评估口径 | 初稿 | Flash | Pro |
| --- | --- | --- | --- |
| 严格判读 | 33/70（47.1%） | 34/70（48.6%） | 34/70（48.6%） |
| 固定规则 | 51/70（72.9%） | 51/70（72.9%） | 51/70（72.9%） |

本轮 37 道未严格通过的初稿均为部分正确。主结论正确但有错误补充，也记为部分正确。上一轮仅做固定规则检查，不能把上次的规则通过率直接与这次的盲评正确率相比。

按[DeepSeek 官方计费表](https://api-docs.deepseek.com/quick_start/pricing/)与站内显示的高峰缓存未命中单价估算。每百万输入与输出 token，Flash 分别为 0.30、1.20 美元，Pro 为 1.32、3.96 美元。重试计入相应组，未返回统计的调用未计入。

| 环节 | 输入 token 数 | 输出 token 数 | 估算美元 |
| --- | --- | --- | --- |
| 初稿和前置步骤 | 249794 | 23845 | 0.10355 |
| Flash 复核 | 127617 | 9233 | 0.04936 |
| Pro 复核 | 123119 | 11443 | 0.20783 |

Flash 共发起 109 次复核请求，109 次返回的模型名与预期一致。全部返回用量。

Pro 共发起 109 次复核请求，109 次返回的模型名与预期一致。全部返回用量。

按表中统一单价，本次实验合计约 0.36075 美元。仅复核环节另按调用起始时间和缓存命中用量还原，Flash 约 0.02941 美元，Pro 约 0.12538 美元。两组分别有 46,208 和 46,848 个输入 token 命中缓存。本次测试跨越北京时间 14 点的高峰起点，且初稿没有分项缓存统计，实际费用以账单为准。

## 逐题结果

时间为初稿及两个方案各自的总秒数。费用为同样顺序的估算美元。公开资料链接为每题排名最前的两个候选，仅说明取到的依据范围，不能单独证明结论成立。

| 题号 | 主题 | 初稿 | Flash | Pro | 秒数（初 / F / P） | 美元（初 / F / P） | 判读理由 | 复核资料示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 缓存穿透 | 正确 | 正确 | 正确 | 13.77 / 14.93 / 15.25 | 0.00120 / 0.00157 / 0.00288 | 空结果按短期占位缓存理解，说明了时效与内存代价。 | [Redis 布隆过滤器](https://redis.io/docs/latest/develop/data-types/probabilistic/bloom-filter/)、[Redis 过期机制](https://redis.io/docs/latest/commands/expire/) |
| 2 | 缓存雪崩 | 部分 | 部分 | 正确 | 2.00 / 4.29 / 6.17 | 0.00113 / 0.00190 / 0.00452 | 集中失效并不必然引发雪崩或让全部请求回源，带条件的说法更准确。 | [缓存回源与降载](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/) |
| 3 | 缓存击穿 | 正确 | 正确 | 部分 | 3.50 / 4.08 / 7.63 | 0.00145 / 0.00188 / 0.00508 | 互斥重建有效。缺少逻辑过期如何返回旧值与异步重建的解释时，两种方案的对比不完整。 | [缓存回源与降载](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/) |
| 4 | 分布式锁 | 正确 | 正确 | 正确 | 4.18 / 5.64 / 7.12 | 0.00158 / 0.00233 / 0.00506 | 包含原子抢锁、有效期、续期和释放时的持有者检查。 | [Redis 锁](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)、[Redis SET 过期与覆盖](https://redis.io/docs/latest/commands/set/) |
| 5 | 跳表 | 部分 | 部分 | 部分 | 3.21 / 4.89 / 5.12 | 0.00162 / 0.00272 / 0.00421 | 说明了跳表和紧凑编码的条件，但紧凑编码主要节约内存，不能笼统归因为提升遍历效率。 | [Redis 紧凑编码](https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/memory-optimization/)、[Redis ZRANGE](https://redis.io/docs/latest/commands/zrange/) |
| 6 | 持久化 | 正确 | 正确 | 正确 | 2.55 / 2.92 / 4.23 | 0.00138 / 0.00181 / 0.00325 | 说明两种持久化和恢复优先级，按默认快照文件名理解，未断言仅有一个 AOF 文件。 | [Redis 持久化](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)、[Redis 7+ AOF](https://redis.io/docs/latest/management/persistence/) |
| 7 | 幻读 | 部分 | 部分 | 部分 | 3.69 / 4.44 / 8.06 | 0.00173 / 0.00225 / 0.00607 | 说明快照差异，但对锁定读的概括未区分首次快照后加锁和同一范围连续加锁。 | [MySQL 8.4 一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html)、[InnoDB 8.4 隔离](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) |
| 8 | 脏读 | 正确 | 正确 | 正确 | 2.97 / 4.24 / 4.78 | 0.00153 / 0.00277 / 0.00395 | 说明读到未提交数据及回滚后果，重复说明不单独扣分。 | [InnoDB 未提交读](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html)、[InnoDB 8.4 隔离](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) |
| 9 | 间隙锁 | 正确 | 正确 | 正确 | 2.79 / 5.65 / 4.78 | 0.00155 / 0.00265 / 0.00387 | 交代了 InnoDB 的隔离级别、范围锁定读及普通快照读的区别。 | [MySQL 8.4 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locks-set.html)、[InnoDB 8.4 隔离](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) |
| 10 | 乐观锁 | 部分 | 部分 | 部分 | 3.06 / 3.71 / 5.86 | 0.00153 / 0.00190 / 0.00439 | 乐观锁与原子更新正确，但零行也可能是记录已不存在。 | [DynamoDB 乐观锁](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/BestPractices_OptimisticLocking.html)、[Java 21 自增](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.14.2) |
| 11 | 最左前缀 | 正确 | 正确 | 正确 | 2.52 / 4.38 / 6.79 | 0.00154 / 0.00257 / 0.00557 | 描述了复合键顺序及最左前缀，并明确特定跳跃扫描例外。 | [MySQL 复合索引](https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html)、[MySQL 8.4 范围优化](https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html) |
| 12 | 覆盖索引 | 正确 | 正确 | 正确 | 3.05 / 3.69 / 5.07 | 0.00136 / 0.00178 / 0.00327 | 过滤列和返回列都在同一索引，说明了什么时候仍需回表。 | [MySQL 索引覆盖](https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html)、[MySQL 8.4 范围优化](https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html) |
| 13 | 聚簇索引 | 部分 | 部分 | 部分 | 2.70 / 4.12 / 4.55 | 0.00109 / 0.00219 / 0.00323 | 正确提到整行，但错误排除了聚簇叶节点中的主键本身。 | [InnoDB 索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html)、[InnoDB 8.4 聚簇键](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) |
| 14 | B+树 | 部分 | 正确 | 部分 | 2.70 / 4.37 / 4.41 | 0.00123 / 0.00218 / 0.00327 | 范围遍历解释成立，附加的非叶节点只含指针说法漏掉分隔键。 | [PostgreSQL B 树页](https://www.postgresql.org/docs/current/btree.html)、[MySQL 访问路径成本](https://dev.mysql.com/doc/refman/8.4/en/table-scan-avoidance.html) |
| 15 | 索引失效 | 部分 | 部分 | 部分 | 3.19 / 7.20 / 7.72 | 0.00174 / 0.00338 / 0.00676 | 前导通配无法做普通前缀定位不等于只能逐行扫描整表，隐式转换也不能一概而论。 | [MySQL 访问路径成本](https://dev.mysql.com/doc/refman/8.4/en/table-scan-avoidance.html)、[MySQL 8.4 范围优化](https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html) |
| 16 | 慢查询 | 正确 | 正确 | 正确 | 2.87 / 4.24 / 4.16 | 0.00137 / 0.00232 / 0.00310 | 覆盖日志开关、输出、耗时及扫描行数的通常检查流程。 | [MySQL 8.4 慢查询日志](https://dev.mysql.com/doc/refman/8.4/en/slow-query-log.html) |
| 17 | 读写分离 | 正确 | 正确 | 正确 | 12.98 / 16.55 / 16.61 | 0.00107 / 0.00192 / 0.00401 | 按异步复制和当前写入理解，说明副本未应用该次变更时可能读旧值。 | [MySQL 异步复制](https://dev.mysql.com/doc/refman/8.4/en/replication.html) |
| 18 | 分库分表 | 正确 | 正确 | 正确 | 2.45 / 3.34 / 3.55 | 0.00121 / 0.00164 / 0.00315 | 能区分按字段与按行拆分，适用场景合理。 | [Azure 数据分区](https://learn.microsoft.com/en-us/azure/architecture/best-practices/data-partitioning) |
| 19 | 死锁 | 部分 | 部分 | 部分 | 3.23 / 5.39 / 4.22 | 0.00131 / 0.00244 / 0.00310 | 预防方式可行，但普通监视器等待不能靠线程中断解除，恢复条件不够明确。 | [Java 死锁](https://docs.oracle.com/javase/tutorial/essential/concurrency/deadlock.html)、[Java Lock](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/locks/Lock.html) |
| 20 | 线程池 | 部分 | 部分 | 部分 | 4.19 / 4.67 / 7.37 | 0.00170 / 0.00226 / 0.00591 | 工作线程复用解释正确，但核心线程已满时并非一定能进队，遗漏队满后的处理。 | [Java 21 线程池](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html)、[Java 21 ThreadPoolExecutor](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html) |
| 21 | ThreadLocal | 正确 | 正确 | 正确 | 3.92 / 5.28 / 6.96 | 0.00154 / 0.00219 / 0.00460 | 同一线程通过同一个 ThreadLocal 在方法间共享对应值。 | [Java 21 ThreadLocal](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ThreadLocal.html) |
| 22 | 双亲委派 | 正确 | 正确 | 正确 | 3.33 / 5.35 / 7.44 | 0.00178 / 0.00279 / 0.00586 | 说明委派、复用和定义加载器对类身份的影响。 | [JVM 21 类加载](https://docs.oracle.com/javase/specs/jvms/se21/html/jvms-5.html)、[Java ClassLoader](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ClassLoader.html) |
| 23 | 垃圾回收 | 部分 | 部分 | 部分 | 4.30 / 7.30 / 6.28 | 0.00127 / 0.00215 / 0.00287 | 可达性说明正确，后半段未区分具体收集器与回收范围。 | [Java 可达性](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ref/package-summary.html) |
| 24 | 多态 | 部分 | 部分 | 部分 | 4.97 / 6.49 / 6.92 | 0.00136 / 0.00210 / 0.00293 | 动态派发主结论正确，附加说明将 final 一概按父类实现处理，忽略子类可以把重写方法声明为 final。 | [Java 动态派发](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.12.4.4)、[Java 泛型检查](https://docs.oracle.com/javase/tutorial/java/generics/why.html) |
| 25 | 泛型 | 部分 | 部分 | 部分 | 3.95 / 6.93 / 7.59 | 0.00166 / 0.00261 / 0.00577 | 编译期约束正确，但把类型擦除解释成运行时完全没有检查，遗漏编译器插入的类型转换。 | [Java 泛型检查](https://docs.oracle.com/javase/tutorial/java/generics/why.html)、[Java 泛型擦除](https://docs.oracle.com/javase/tutorial/java/generics/erasure.html) |
| 26 | 反射 | 部分 | 部分 | 部分 | 3.67 / 6.70 / 8.03 | 0.00146 / 0.00242 / 0.00576 | 反射调用顺序基本正确，错误地要求所有私有访问都先强制开放，未说明模块边界。 | [Java Method 调用](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/reflect/Method.html)、[Java Class 方法查找](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Class.html) |
| 27 | 装箱 | 部分 | 部分 | 部分 | 2.57 / 3.27 / 4.74 | 0.00114 / 0.00153 / 0.00302 | 装箱概念正确，混淆引用字段的初始值与已装箱对象的实际值。 | [Java 21 装箱](https://docs.oracle.com/javase/specs/jls/se21/html/jls-5.html#jls-5.1.7) |
| 28 | 序列化 | 部分 | 部分 | 部分 | 2.82 / 3.40 / 6.05 | 0.00153 / 0.00188 / 0.00445 | 对象流方案可用，但遗漏默认序列化路径上实际引用对象也要能序列化的前提。 | [Java 21 序列化](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/io/ObjectOutputStream.html) |
| 29 | 红黑树 | 正确 | 正确 | 正确 | 3.33 / 5.72 / 6.91 | 0.00135 / 0.00214 / 0.00437 | 按通常 put 路径判读，链上已有八个节点再追加才尝试树化，包含表长限制。 | [OpenJDK 21 HashMap](https://raw.githubusercontent.com/openjdk/jdk21u/master/src/java.base/share/classes/java/util/HashMap.java) |
| 30 | 依赖注入 | 正确 | 正确 | 正确 | 5.22 / 5.82 / 9.19 | 0.00191 / 0.00243 / 0.00608 | 容器依赖解析、交付方式正确，主动查找容器与注入方式分开理解。 | [Spring 依赖注入](https://docs.spring.io/spring-framework/reference/core/beans/dependencies/factory-collaborators.html) |
| 31 | 事务传播 | 部分 | 部分 | 部分 | 2.33 / 2.76 / 7.21 | 0.00129 / 0.00183 / 0.00653 | 解释了默认代理自调用，但缺少经代理调用时默认加入已有事务和新开独立事务的区别。 | [Spring 代理](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html)、[Spring 事务传播](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html) |
| 32 | 幂等 | 部分 | 部分 | 部分 | 4.80 / 6.76 / 9.86 | 0.00204 / 0.00320 / 0.00604 | 唯一键可防重复，冲突也可能表示正在处理，首次扣款结果尚不可用。 | [Stripe 幂等请求](https://docs.stripe.com/api/idempotent_requests)、[AWS 幂等状态](https://docs.aws.amazon.com/powertools/python/latest/utilities/idempotency/) |
| 33 | 延迟队列 | 部分 | 部分 | 部分 | 2.65 / 4.45 / 7.70 | 0.00148 / 0.00243 / 0.00712 | 思路是延迟取消并检查状态，但 TTL 消息应先在队列中过期，再由死信交换机转发。 | [RabbitMQ 到期投递](https://www.rabbitmq.com/docs/ttl)、[RabbitMQ 死信](https://www.rabbitmq.com/docs/dlx) |
| 34 | 消息丢失 | 部分 | 部分 | 部分 | 3.41 / 5.12 / 4.96 | 0.00168 / 0.00257 / 0.00409 | 区分生产者确认和消费确认，但没有处理消息进了交换机却未路由到队列的情况。 | [RabbitMQ 可靠性](https://www.rabbitmq.com/docs/reliability)、[RabbitMQ 确认](https://www.rabbitmq.com/docs/confirms) |
| 35 | 限流 | 部分 | 部分 | 部分 | 4.93 / 6.29 / 7.28 | 0.00181 / 0.00268 / 0.00412 | 基本限流方法可用，集群限流不必强制依赖 Redis，局部保护也有意义。 | [AWS API 限流](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html)、[USACO 滑动窗口](https://usaco.guide/silver/two-pointers) |
| 36 | 熔断 | 部分 | 部分 | 部分 | 2.74 / 6.46 / 7.04 | 0.00143 / 0.00233 / 0.00526 | 能说明熔断和半开探测，直接返回兜底结果需要额外配置。 | [Azure 熔断策略](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker)、[Resilience4j 断路器](https://resilience4j.readme.io/docs/circuitbreaker) |
| 37 | 负载均衡 | 正确 | 正确 | 正确 | 2.81 / 3.59 / 7.13 | 0.00162 / 0.00202 / 0.00498 | 说明了客户端选取服务实例、改写地址，还考虑了会话状态。 | [NGINX 负载均衡](https://nginx.org/en/docs/http/load_balancing.html) |
| 38 | 链路追踪 | 部分 | 部分 | 部分 | 3.07 / 5.22 / 7.58 | 0.00154 / 0.00240 / 0.00550 | 沿调用链比较耗时的方向正确，直接跳转日志还需日志关联和采集配置。 | [OpenTelemetry 链路](https://opentelemetry.io/docs/concepts/signals/traces/) |
| 39 | 健康检查 | 部分 | 部分 | 部分 | 1.75 / 2.70 / 6.43 | 0.00152 / 0.00211 / 0.00606 | 心跳和主动探测不必同时存在，存活也不能保证实例已具备接流量的条件。 | [Kubernetes 探测](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/)、[NGINX 负载均衡](https://nginx.org/en/docs/http/load_balancing.html) |
| 40 | 三次握手 | 正确 | 正确 | 正确 | 3.67 / 4.02 / 4.88 | 0.00122 / 0.00153 / 0.00260 | 常规握手顺序、标志和双方同时发起连接的例外均成立。 | [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html) |
| 41 | 四次挥手 | 正确 | 正确 | 正确 | 2.60 / 3.11 / 4.05 | 0.00137 / 0.00180 / 0.00324 | 两个方向独立关闭、最后等待及同时关闭都交代清楚。 | [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html) |
| 42 | DNS | 正确 | 正确 | 正确 | 2.42 / 3.03 / 6.96 | 0.00136 / 0.00176 / 0.00457 | 解释了本地与递归缓存、逐级解析以及地址记录和缓存有效期。 | [DNS RFC 1034](https://www.rfc-editor.org/rfc/rfc1034.html) |
| 43 | 跨域 | 部分 | 部分 | 部分 | 4.07 / 5.83 / 8.55 | 0.00167 / 0.00247 / 0.00551 | 区分了响应读取与发送，但遗漏预检失败时实际请求不会发出，改写首句没有补足这个条件。 | [浏览器 CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) |
| 44 | JWT | 正确 | 正确 | 正确 | 2.98 / 4.34 / 4.93 | 0.00172 / 0.00279 / 0.00398 | 覆盖令牌传递、验签、算法和时间、签发者与受众校验。 | [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html)、[OWASP JWT](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html) |
| 45 | 滑动窗口 | 部分 | 部分 | 部分 | 4.22 / 5.44 / 8.55 | 0.00145 / 0.00217 / 0.00484 | 只解释了上界约束下的收缩，负数不必然让去重等窗口失效。 | [USACO 滑动窗口](https://usaco.guide/silver/two-pointers) |
| 46 | 二分查找 | 部分 | 部分 | 部分 | 2.80 / 4.37 / 6.44 | 0.00119 / 0.00186 / 0.00415 | 只说明目标更大时去右边，没有限定按升序排列，降序时方向相反。 | [二分查找](https://cp-algorithms.com/num_methods/binary_search.html) |
| 47 | 动态规划 | 正确 | 正确 | 正确 | 5.15 / 6.32 / 10.06 | 0.00208 / 0.00242 / 0.00535 | 说明了子问题查表、写回和何时可用滚动变量。 | [动态规划](https://cp-algorithms.com/dynamic_programming/intro-to-dp.html) |
| 48 | 交叉验证 | 正确 | 正确 | 正确 | 3.66 / 5.83 / 7.97 | 0.00167 / 0.00247 / 0.00518 | 两版均说明轮换验证、指标汇总与留一特例，均分按尽量等大理解。 | [scikit-learn KFold](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.KFold.html) |
| 49 | 混淆矩阵 | 部分 | 部分 | 部分 | 3.09 / 4.00 / 6.79 | 0.00176 / 0.00219 / 0.00539 | 混淆矩阵的计数方向正确，将逐折平均一概判为失真过于绝对。 | [scikit-learn confusion_matrix](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.confusion_matrix.html) |
| 50 | 多智能体 | 部分 | 部分 | 部分 | 4.02 / 4.54 / 7.37 | 0.00154 / 0.00207 / 0.00633 | 路由和专家分工成立，讨论或投票的耗时与费用并不固定翻倍。 | [LangChain 多智能体](https://docs.langchain.com/oss/python/langchain/multi-agent) |
| 51 | Redis 过期 | 正确 | 正确 | 正确 | 5.08 / 5.64 / 8.19 | 0.00161 / 0.00205 / 0.00524 | 区分逻辑过期与内存回收，说明了访问时删除及主动抽查。 | [Redis 过期机制](https://redis.io/docs/latest/commands/expire/) |
| 52 | Redis 写入 | 正确 | 正确 | 正确 | 2.87 / 3.30 / 6.37 | 0.00129 / 0.00167 / 0.00443 | 普通覆盖、保留原过期时间和指定新时间的行为均正确。 | [Redis SET 过期与覆盖](https://redis.io/docs/latest/commands/set/) |
| 53 | Redis 事务 | 部分 | 部分 | 部分 | 2.57 / 3.29 / 4.55 | 0.00140 / 0.00183 / 0.00332 | 执行阶段不回滚的结论正确，却把入队阶段报错写成该结论的前提，前后矛盾。 | [Redis 事务](https://redis.io/docs/latest/develop/using-commands/transactions/) |
| 54 | NULL 比较 | 正确 | 正确 | 正确 | 4.47 / 6.47 / 6.61 | 0.00183 / 0.00243 / 0.00454 | 说明普通等号的未知结果、过滤规则、空值判断及空安全比较。 | [MySQL NULL 比较](https://dev.mysql.com/doc/refman/8.4/en/working-with-null.html) |
| 55 | COUNT | 部分 | 部分 | 部分 | 2.31 / 3.79 / 3.89 | 0.00114 / 0.00179 / 0.00290 | 计数差别正确，InnoDB 不一定有较小的二级索引可扫，也可能遍历聚簇索引。 | [MySQL COUNT](https://dev.mysql.com/doc/refman/8.4/en/aggregate-functions.html) |
| 56 | 外连接 | 正确 | 正确 | 正确 | 2.56 / 2.98 / 4.25 | 0.00142 / 0.00186 / 0.00338 | 解释了右侧补空行被过滤的原因，并给出保留左表记录的改法。 | [MySQL 外连接](https://dev.mysql.com/doc/refman/8.4/en/outer-join-simplification.html) |
| 57 | 唯一索引 | 正确 | 正确 | 正确 | 2.73 / 4.97 / 6.56 | 0.00134 / 0.00195 / 0.00443 | 可空唯一列能存多个空值，并说明正常插入时非空约束的影响。 | [MySQL 可空唯一索引](https://dev.mysql.com/doc/refman/8.4/en/create-index.html) |
| 58 | Java 字符串 | 部分 | 部分 | 部分 | 4.52 / 7.49 / 6.72 | 0.00149 / 0.00266 / 0.00500 | 同一对象与字符串内容的示例正确，但 Java 引用相等不能直接定义为物理内存地址相等。 | [Java String.equals](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/String.html)、[Java 引用比较](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.21.3) |
| 59 | 可见性 | 部分 | 部分 | 部分 | 3.56 / 6.08 / 5.25 | 0.00140 / 0.00244 / 0.00352 | 可见性和原子性的区别与解决办法正确，交错执行可能丢更新，并非必然。 | [Java 21 内存模型](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4.5)、[Java 原子计数](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html) |
| 60 | 集合键 | 部分 | 部分 | 部分 | 4.70 / 6.07 / 6.96 | 0.00284 / 0.00349 / 0.00569 | 相等与哈希碰撞的方向正确，修改相关字段不一定改变哈希值或导致查找失败。 | [Java Object 契约](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Object.html)、[OpenJDK 21 HashMap](https://raw.githubusercontent.com/openjdk/jdk21u/master/src/java.base/share/classes/java/util/HashMap.java) |
| 61 | 固定长度列表 | 部分 | 部分 | 部分 | 1.69 / 2.71 / 5.09 | 0.00121 / 0.00198 / 0.00410 | 定长视图和复制方法正确，但删除不存在的对象不一定抛异常，也能执行排序等不改变长度的操作。 | [Java Arrays.asList](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Arrays.html) |
| 62 | 异常清理 | 正确 | 正确 | 正确 | 2.69 / 4.22 / 6.52 | 0.00138 / 0.00179 / 0.00460 | 在两次返回都执行的前提下，正确说明 finally 的返回取代此前的返回或异常。 | [Java 21 异常控制流](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.20.2) |
| 63 | Spring 单例 | 正确 | 正确 | 正确 | 3.45 / 3.95 / 5.10 | 0.00143 / 0.00178 / 0.00297 | 对同一容器同一 Bean 定义，区分了单例作用域以及共享可变状态的安全问题。 | [Spring 单例作用域](https://docs.spring.io/spring-framework/reference/core/beans/factory-scopes.html) |
| 64 | 事务回滚 | 部分 | 部分 | 部分 | 3.10 / 4.68 / 6.80 | 0.00120 / 0.00189 / 0.00431 | 默认回滚类型正确，但受检异常并不保证提交，也有全局回滚配置等其他途径。 | [Spring 声明式回滚](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html)、[Spring 代理](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html) |
| 65 | HTTP 缓存 | 正确 | 正确 | 正确 | 3.31 / 4.36 / 5.03 | 0.00124 / 0.00160 / 0.00286 | 区分存储后先验证与禁止存储，按不带参数的响应指令判读。 | [HTTP RFC 9111 响应指令](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2) |
| 66 | HTTP 条件请求 | 部分 | 部分 | 正确 | 3.44 / 5.07 / 8.14 | 0.00143 / 0.00222 / 0.00525 | 304 本身没有正文，缓存过期仍可能验证后复用。后续是否重取完整资源需要保留条件。 | [HTTP 304](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5)、[缓存回源与降载](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/) |
| 67 | Cookie | 正确 | 正确 | 正确 | 1.94 / 3.15 / 4.11 | 0.00160 / 0.00264 / 0.00380 | 说明了脚本读取限制与请求携带的区别，并指出跨站发送另受 SameSite 控制。 | [Cookie HttpOnly](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) |
| 68 | 队列顺序 | 正确 | 正确 | 正确 | 2.10 / 3.08 / 3.38 | 0.00114 / 0.00197 / 0.00298 | 普通队列和栈的出入顺序正确，示例符合这两种顺序。 | [Java Deque](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Deque.html) |
| 69 | 排序稳定性 | 正确 | 正确 | 正确 | 2.25 / 3.27 / 5.27 | 0.00115 / 0.00149 / 0.00409 | 说明相同排序键下元素的相对次序，普通数字按完整值比较时相等元素不可区分。 | [Python 稳定排序](https://docs.python.org/3/howto/sorting.html) |
| 70 | 模型评估 | 部分 | 部分 | 部分 | 2.08 / 2.51 / 3.52 | 0.00125 / 0.00159 / 0.00276 | 数据泄漏和正确的拟合步骤都讲清楚了，泄漏未必导致评估结果一定偏高。 | [scikit-learn 数据泄漏](https://scikit-learn.org/stable/common_pitfalls.html) |
