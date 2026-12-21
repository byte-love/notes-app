# 仅对高风险短答使用 Flash 复核的 100 题实测

2026 年 12 月 18 日 · 仅测试站 · 原 70 题与新增 30 题 · 逐题使用同一份初稿

**初稿有 49 题严格正确，第一次完整实测有 51 题严格正确。** 第 12、32、87 题由部分正确变为正确，第 94 题退步。检查完这批结果后，加入了最后一道本地检查。用相同的 100 份结果在测试站回放时，保留了 3 处提升，挡住了第 94 题的误改，得到 52 题正确。

表中回放列使用同一批样本。新检查是在看过样本后设计的，没有重新调用模型，新问题上的提升还需要独立验证。

## 正确率

| 范围 | 付费复核题数 | 初稿 | 首轮实测 | 加输出检查后回放 | 回放较初稿变化 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 原 70 题 | 41 | 32/70（45.7%） | 34/70（48.6%） | 34/70（48.6%） | +2.86 个百分点 |
| 新增 30 题 | 20 | 17/30（56.7%） | 17/30（56.7%） | 18/30（60.0%） | +3.33 个百分点 |
| 合计 | 61 | 49/100（49.0%） | 51/100（51.0%） | 52/100（52.0%） | +3.00 个百分点 |
| 实际复核 | 61 | 32/61（52.5%） | 34/61（55.7%） | 35/61（57.4%） | +4.92 个百分点 |
| 直接返回 | 0 | 17/39（43.6%） | 17/39（43.6%） | 17/39（43.6%） | +0.00 个百分点 |

只对符合原有通用知识简答范围的高风险回答调用 Flash。100 题里 94 题进入简答核验节点，其中 61 题触发复核，33 题跳过。其余 6 题沿用原有回答路径，其中第 60、79、83、90 题事后匹配到风险特征，仍未进入简答核验。全部 39 道直接返回题都没有新增模型费用。

在 61 道复核题中，31 题发起一次局部重试。92 次调用都由 Flash 返回了有效用量，Pro 调用为零。模型标出冲突或缺项的有 34 题，首轮完整流程产生了 11 份改动。其余 50 份中，13 份直接保留，37 份因建议不可用或校验未通过而保留初稿。加入输出检查后有 9 份实际改动。

## 完整答复耗时与费用

| 范围 | 中位秒数（前 → 后） | 平均秒数（前 → 后） | P95 秒数（前 → 后） | 估算美元（前 → 后） | 多用美元 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 原 70 题 | 2.363 → 2.955 | 2.577 → 3.156 | 3.420 → 4.680 | 0.10195 → 0.13431 | 0.03236 |
| 新增 30 题 | 2.401 → 2.800 | 2.696 → 3.313 | 5.287 → 6.100 | 0.04833 → 0.06169 | 0.01336 |
| 合计 | 2.375 → 2.880 | 2.613 → 3.203 | 3.454 → 4.700 | 0.15028 → 0.19600 | 0.04572 |
| 实际复核 | 2.361 → 3.420 | 2.611 → 3.579 | 3.454 → 4.830 | 0.08801 → 0.13373 | 0.04572 |
| 直接返回 | 2.390 → 2.390 | 2.616 → 2.616 | 3.810 → 3.810 | 0.06227 → 0.06227 | 0.00000 |

100 题中位耗时增加 0.505 秒，平均增加 0.590 秒。限于实际复核的 61 题，复核环节本身中位用时 0.951 秒。首题包含冷启动，完整用时 13.32 秒，计入上述统计。排除首题的 99 题中位数为 2.370 → 2.830 秒。

以 Java 端发起请求至收到完整结果为准，包含路由、检索和实际重试，不含浏览器网络及渲染。复核前时间由同一次完整耗时减去实测复核环节得到，P95 取升序第 ⌈0.95 × 题数⌉ 个样本。部署后仅在服务器回放末尾新增的检查，单题最长约 1.1 毫秒，未将其计入首轮实测。

费用按实测 token 和 [DeepSeek 高峰美元价](https://api-docs.deepseek.com/quick_start/pricing/) 统一估算，沿用网站全部输入按缓存未命中计算的口径。每百万输入未命中 0.30 美元，命中 0.006 美元，输出 1.20 美元。同一题只生成一次初稿，前后两列不相加。全批输入 479,193、输出 43,537，已包含复核输入 117,358、输出 8,762。加上复核多用约 0.04572 美元，增加 30.4%。其中复核输入实际命中缓存 39,552 个 token，按此折算复核本身约 0.03409 美元。初稿各步没有完整的缓存拆分，无法据此还原账单。

按 [DeepSeek 高峰人民币价](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) 单独计算，每百万输入未命中 2 元、命中 0.04 元、输出 8 元。统一按未命中估算，100 题约 1.002 → 1.307 元。只看新增的复核调用并计入已知缓存命中，约 0.227 元。

[上轮原 70 题](assistant-review-integrity.md) 给所有初稿做 Flash 复核，33 题正确提升到 37 题，中位耗时约 3.913 秒，估算 0.15262 美元。本轮同题重新生成初稿，32 题正确提升到 34 题，中位耗时 2.955 秒，估算 0.13431 美元。两轮初稿、检索结果和服务负载可能不同，不能把跨轮差值全部归因于策略切换。

## 原结论是否得到纠正

- 第 32 题纠正了重复扣款问题。原答案把重复请求笼统归到直接拒绝或复用结果。复核先拦下保留旧断言的改法，重试后在原位置明确区分处理中的请求，保留了业务键、事务和渠道侧的防重措施。
- 第 12 题修正二级索引保存内容的表述。第 87 题消除了两个对象必然同时回收的保证。这两处都保留了原有解释。
- 第 94 题初稿正确。复核替换前半句后，去掉了后半句表示解释关系的词，让一段对错误做法的描述读起来像建议。新检查发现这类残句时退回初稿。第 29 题两处内容被同一句条件替换，遗漏所问的具体结构。新检查也拦下了这个改法。原答案仍有树化边界错误，分数保持部分正确。
- 第 26 题没有触发高风险复核，反射的访问检查仍讲得过于绝对。第 64 题虽经复核，仍未消除将特定配置视作唯一办法的表述。39 份直接返回的初稿中有 22 份未达到严格正确。此策略只检查一部分回答，检查通过也不代表整篇事实可靠。

## 如何复查

1. 复用[最初 50 题](../agent/knowledge/baseline.tsv)和[追加 20 题](../agent/knowledge/review-holdout.tsv)，另在调用模型前固定[新增 30 题与考点](../agent/knowledge/flash-holdout.tsv)。新增题包含条件边界、并发、消息、缓存、模型评估和算法。题目按序号及问题文本校验，模型未收到评分标准。
2. 在测试站使用部署的 Java 包与助手代码，隔离进程只记录前后差异和用量。每题一轮独立问答，初稿和复核均为 DeepSeek Flash，真实走 LangGraph。96 题三路检索，4 题单路。未创建笔记草稿，未改变原有权限校验。逐题确认 Java 最终答复与助手结果一致，计费中的复核用量与返回的输入、输出 token 相等。
3. 首次启动测量时，第 1 题因评测脚本缺少一个调用参数而中断，尚未取得完整答复。修正测量脚本后从第 1 题重新执行。失败尝试无完整用量，可能有少量额外费用，未计入表内。
4. 服务器先遮蔽私人信息、去重，每十题打乱题序和各题内的版本顺序，按同一套标准逐条判读 111 份不同答复，再揭示对应关系。主结论、必要条件和补充事实都正确才计为正确。有遗漏或错误补充计部分正确，不计入分子。由同一个 AI 评审判读，存在主观性。另按[固定规则](../agent/knowledge/review-criteria.tsv)检查原 70 题，复核前、首轮和最终回放均为 54 题通过，不能用关键词匹配结果替代事实评分。
5. 首轮结束后新增的步骤只比较初稿和候选成稿，命中时保留初稿。核对代码差异并在测试站用已部署代码回放全部 100 份结果，复用两份原有盲评分数。首轮和回放分别列出，未对回放结果重新打分。临时问答、版本映射与认证均已清理。
6. 题单按每行 b 加序号、制表符、问题和换行的 UTF-8 文本计算 SHA-256。原 70 题为 `08622678455f0a8bed1f0d4e47d295f71db85401b29d1650835790ecc647deeb`，完整 100 题为 `9e95906473988d423a5645fdc87fba4781cdfec750e75006574629352e6337d4`。新增题及考点文件的 SHA-256 为 `217c010256fefc501de9f2bc0b9cd26f019b4cf377c973be066604e7040234c2`。

## 逐题判读

秒数和美元分别为初稿估算值与首轮实测耗时或用量估算值。资料列按本轮筛选次序列出最多两条公开候选，可能只覆盖部分考点。判读中另行查阅的资料标为「核对」，不代表模型看过。报告不包含用户笔记、对话原文或私人引用。

| 题号 | 主题 | 复核 | 初稿 | 实测 | 回放 | 秒数 | 美元 | 判读理由 | 公开资料 |
| ---: | --- | --- | --- | --- | --- | ---: | ---: | --- | --- |
| 1 | 缓存穿透 | 一次 | 正确 | 正确 | 正确 | 12.717 / 13.320 | 0.00107 / 0.00164 | 两种拦截方法及误判、占用成本均有说明，按经典位图式布隆过滤器判读。 | [Redis 布隆过滤器](https://redis.io/docs/latest/develop/data-types/probabilistic/bloom-filter/) |
| 2 | 缓存雪崩 | 一次 | 正确 | 正确 | 正确 | 1.794 / 2.250 | 0.00104 / 0.00151 | 在有并发访问的场景下说明了集中回源的后果，区分分散到期与缓存宕机。 | [缓存回源与降载](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/)、[Redis 过期机制](https://redis.io/docs/latest/commands/expire/) |
| 3 | 缓存击穿 | 重试 | 正确 | 正确 | 正确 | 3.115 / 4.220 | 0.00158 / 0.00236 | 给出互斥重建和逻辑过期两种方案，说明返回旧值和异步更新，过期时间按物理过期理解。 | [缓存回源与降载](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/) |
| 4 | 分布式锁 | 一次 | 部分 | 部分 | 部分 | 2.823 / 3.270 | 0.00143 / 0.00186 | 提到了互斥、持有者校验和过期，未处理执行尚未结束就丢失锁的并发风险。 | [Redis 锁](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/) |
| 5 | 跳表 | 跳过 | 部分 | 部分 | 部分 | 2.640 / 2.640 | 0.00141 / 0.00141 | 跳表定位和区间遍历正确，条目少不足以确定使用紧凑编码，还需看成员长度等限制。 | — |
| 6 | 持久化 | 跳过 | 正确 | 正确 | 正确 | 2.290 / 2.290 | 0.00143 / 0.00143 | 说明了两种持久化、恢复优先级以及可恢复时点与落盘有关。 | — |
| 7 | 幻读 | 重试 | 部分 | 部分 | 部分 | 2.541 / 3.770 | 0.00160 / 0.00280 | 删除匹配行不能解释行数增加，连续范围锁定和快照后改用锁定读也需区别。 | [MySQL 8.4 一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html)、[InnoDB 8.4 隔离](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) |
| 8 | 脏读 | 重试 | 正确 | 正确 | 正确 | 2.361 / 3.910 | 0.00136 / 0.00279 | 脏读和回滚风险正确，对读未提交按允许读到未提交版本理解。 | [InnoDB 8.4 隔离](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) |
| 9 | 间隙锁 | 重试 | 部分 | 部分 | 部分 | 2.157 / 3.380 | 0.00132 / 0.00234 | 锁定读原理正确，把使用索引范围扫描写成了阻止插入的必要条件，全表扫描也可能加锁。 | [MySQL 8.4 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locks-set.html)、[InnoDB 8.4 隔离](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) |
| 10 | 乐观锁 | 一次 | 部分 | 部分 | 部分 | 3.367 / 3.780 | 0.00200 / 0.00241 | 版本条件更新和重试正确，但影响零行还可能是记录不存在。 | [DynamoDB 乐观锁](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/BestPractices_OptimisticLocking.html) |
| 11 | 最左前缀 | 重试 | 正确 | 正确 | 正确 | 2.160 / 3.930 | 0.00162 / 0.00322 | 解释复合键排序和常规前缀定位，补充了跳跃扫描例外，按索引顺序理解。 | [MySQL 复合索引](https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html)、[MySQL 8.4 范围优化](https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html) |
| 12 | 覆盖索引 | 重试 | 部分 | 正确 | 正确 | 2.669 / 3.830 | 0.00137 / 0.00257 | 一版将二级索引内容误写成只含主键，另一版补齐索引列，覆盖与非覆盖的区别正确。 | [MySQL 索引覆盖](https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html)、[InnoDB 索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) |
| 13 | 聚簇索引 | 重试 | 部分 | 部分 | 部分 | 2.539 / 4.010 | 0.00160 / 0.00264 | 聚簇索引叶子保存行数据的结论正确，但二级索引恰好覆盖全部所需列时不必为取整行回表。 | [InnoDB 8.4 聚簇键](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) |
| 14 | B+树 | 重试 | 部分 | 部分 | 部分 | 2.184 / 3.460 | 0.00115 / 0.00213 | 一版放宽了对全表扫描的断言。两版均忽略非叶节点中的分隔键，也未限定范围扫描成本。 | [PostgreSQL B 树页](https://www.postgresql.org/docs/current/btree.html)、[MySQL 访问路径成本](https://dev.mysql.com/doc/refman/8.4/en/table-scan-avoidance.html) |
| 15 | 索引失效 | 重试 | 部分 | 部分 | 部分 | 3.239 / 4.310 | 0.00172 / 0.00269 | 一版补充了优化器的成本因素，但两版都没有区分前置通配符无法定位范围与仍可扫描覆盖索引。 | [MySQL 访问路径成本](https://dev.mysql.com/doc/refman/8.4/en/table-scan-avoidance.html)、[MySQL 8.4 类型转换](https://dev.mysql.com/doc/refman/8.4/en/type-conversion.html) |
| 16 | 慢查询 | 重试 | 正确 | 正确 | 正确 | 1.281 / 2.980 | 0.00104 / 0.00211 | 提到了监控定位、慢日志开关、输出位置、时间阈值与检查行数，按常规查询判读。 | [MySQL 8.4 慢查询日志](https://dev.mysql.com/doc/refman/8.4/en/slow-query-log.html) |
| 17 | 读写分离 | 跳过 | 正确 | 正确 | 正确 | 2.390 / 2.390 | 0.00131 / 0.00131 | 说明异步复制未完成时可能读到旧值，按该次写入尚未同步并应用理解。 | — |
| 18 | 分库分表 | 跳过 | 正确 | 正确 | 正确 | 2.450 / 2.450 | 0.00136 / 0.00136 | 区分垂直拆字段与水平拆行，说明如何关联及路由。 | — |
| 19 | 死锁 | 重试 | 部分 | 部分 | 部分 | 1.978 / 3.140 | 0.00142 / 0.00226 | 加锁顺序和限时获取可用，但超时针对获取操作，释放已持有的锁依赖程序处理。 | [Java 死锁](https://docs.oracle.com/javase/tutorial/essential/concurrency/deadlock.html)、[Java Lock](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/locks/Lock.html) |
| 20 | 线程池 | 跳过 | 部分 | 部分 | 部分 | 3.810 / 3.810 | 0.00186 / 0.00186 | 线程复用正确，但核心线程数不足时可新建线程而非总先交给空闲线程，也未说明队列满后的处理。 | — |
| 21 | ThreadLocal | 重试 | 部分 | 部分 | 部分 | 3.414 / 4.680 | 0.00166 / 0.00240 | 提到了 ThreadLocal，但把定义成员当作共享的必需条件，普通成员并不提供线程隔离。 | [Java 21 ThreadLocal](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ThreadLocal.html) |
| 22 | 双亲委派 | 一次 | 正确 | 正确 | 正确 | 3.037 / 3.830 | 0.00149 / 0.00212 | 解释父级优先、复用定义及类型身份与定义加载器的关系。 | [JVM 21 类加载](https://docs.oracle.com/javase/specs/jvms/se21/html/jvms-5.html)、[Java ClassLoader](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ClassLoader.html) |
| 23 | 垃圾回收 | 跳过 | 部分 | 部分 | 部分 | 2.170 / 2.170 | 0.00142 / 0.00142 | 正确提到根可达性，但把分代、算法和回收范围固定对应，未区分不同收集器。 | — |
| 24 | 多态 | 跳过 | 部分 | 部分 | 部分 | 2.410 / 2.410 | 0.00146 / 0.00146 | 动态分派主体正确，子类重写的方法仍可声明为 final，一概排除不严谨。 | — |
| 25 | 泛型 | 跳过 | 正确 | 正确 | 正确 | 2.570 / 2.570 | 0.00172 / 0.00172 | 泛型在编译期约束元素类型，擦除后的写入限制和读取转换解释到位。 | — |
| 26 | 反射 | 跳过 | 部分 | 部分 | 部分 | 3.320 / 3.320 | 0.00197 / 0.00197 | 公开方法和本类声明方法的查找有区别，但访问非公开方法并不总要强制开放，反射也不等同于操作字节码。 | — |
| 27 | 装箱 | 跳过 | 正确 | 正确 | 正确 | 1.720 / 1.720 | 0.00130 / 0.00130 | 解释了对应包装类型和常见装箱调用，没有断言一定创建新对象。 | — |
| 28 | 序列化 | 一次 | 正确 | 正确 | 正确 | 2.538 / 3.000 | 0.00161 / 0.00199 | 说明了对象流、默认字段范围、引用对象的序列化条件和读取过程。 | [Java 21 序列化](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/io/ObjectOutputStream.html) |
| 29 | 红黑树 | 一次 | 部分 | 部分 | 部分 | 2.280 / 2.730 | 0.00138 / 0.00182 | 初稿对树化时点和路径的说法过宽。实测重复插入条件并遗漏红黑树，回放拦截了改动。 | [OpenJDK 21 HashMap](https://raw.githubusercontent.com/openjdk/jdk21u/master/src/java.base/share/classes/java/util/HashMap.java) |
| 30 | 依赖注入 | 跳过 | 部分 | 部分 | 部分 | 3.420 / 3.420 | 0.00175 / 0.00175 | 依赖注入方向正确，多个候选也可通过首选标记等消歧，限定符并非必须按名称指定。 | — |
| 31 | 事务传播 | 一次 | 部分 | 部分 | 部分 | 2.765 / 3.320 | 0.00149 / 0.00208 | 能区分自调用和跨代理调用，但当前事务也可以由更外层的调用方创建。 | [Spring 代理](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html)、[Spring 事务传播](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html) |
| 32 | 幂等 | 重试 | 部分 | 正确 | 正确 | 2.234 / 3.960 | 0.00137 / 0.00258 | 两版都有业务键、唯一约束和事务。按同一临界区判读，只有一版把处理中明确排除在已完成结果之外。 | [Stripe 幂等请求](https://docs.stripe.com/api/idempotent_requests)、[AWS 幂等状态](https://docs.aws.amazon.com/powertools/python/latest/utilities/idempotency/) |
| 33 | 延迟队列 | 重试 | 正确 | 正确 | 正确 | 4.572 / 5.560 | 0.00176 / 0.00309 | 延迟触发后在互斥区内再检查状态并取消，按同一订单的写入共用互斥机制判读。 | [RabbitMQ 到期投递](https://www.rabbitmq.com/docs/ttl)、[RabbitMQ 可靠性](https://www.rabbitmq.com/docs/reliability) |
| 34 | 消息丢失 | 重试 | 部分 | 部分 | 部分 | 3.270 / 4.370 | 0.00186 / 0.00312 | 区分了发布确认和消费确认，缺少发送端未收到确认时的重发或补偿。 | [RabbitMQ 可靠性](https://www.rabbitmq.com/docs/reliability)、[RabbitMQ 确认](https://www.rabbitmq.com/docs/confirms) |
| 35 | 限流 | 一次 | 正确 | 正确 | 正确 | 2.710 / 3.240 | 0.00134 / 0.00190 | 都解释了入口限流、超额拒绝和异步排队，补充令牌消耗不改变结论。 | [AWS API 限流](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html)、[USACO 滑动窗口](https://usaco.guide/silver/two-pointers) |
| 36 | 熔断 | 重试 | 部分 | 部分 | 部分 | 2.365 / 3.700 | 0.00134 / 0.00228 | 熔断有作用范围，降级结果依赖配置，且遗漏半开探测恢复。 | [Azure 熔断策略](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker)、[Resilience4j 断路器](https://resilience4j.readme.io/docs/circuitbreaker) |
| 37 | 负载均衡 | 一次 | 部分 | 部分 | 部分 | 2.081 / 2.640 | 0.00164 / 0.00205 | 描述了客户端选取实例，但失效实例可能在注册信息更新前仍被选中。 | [NGINX 负载均衡](https://nginx.org/en/docs/http/load_balancing.html) |
| 38 | 链路追踪 | 跳过 | 部分 | 部分 | 部分 | 2.310 / 2.310 | 0.00135 / 0.00135 | 有链路标识和跨度时间线，但父跨度含下游等待，按总时长选最大值可能误判。 | — |
| 39 | 健康检查 | 跳过 | 部分 | 部分 | 部分 | 2.020 / 2.020 | 0.00124 / 0.00124 | 区分了存活和可服务，超时剔除及主动探测取决于注册中心与配置。 | — |
| 40 | 三次握手 | 一次 | 正确 | 正确 | 正确 | 1.651 / 2.460 | 0.00117 / 0.00156 | 三次握手的常规过程和同时打开的例外均正确。 | [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html) |
| 41 | 四次挥手 | 跳过 | 部分 | 部分 | 部分 | 2.350 / 2.350 | 0.00141 / 0.00141 | 两个方向独立关闭和确认过程正确，遗漏主动关闭端最后的等待。 | — |
| 42 | DNS | 跳过 | 正确 | 正确 | 正确 | 1.600 / 1.600 | 0.00121 / 0.00121 | 包含本地命中、递归解析器逐级查询、地址记录及缓存。 | — |
| 43 | 跨域 | 一次 | 部分 | 部分 | 部分 | 2.672 / 3.600 | 0.00164 / 0.00210 | 说明了限制脚本读取响应，但没有区分预检失败会阻止实际请求发出。 | [浏览器 CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) |
| 44 | JWT | 重试 | 部分 | 部分 | 部分 | 2.385 / 4.700 | 0.00187 / 0.00346 | 提到验签和过期，但未核对签发者和受众，且错误地排除了服务端提前撤销。 | [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html)、[OWASP JWT](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html) |
| 45 | 滑动窗口 | 跳过 | 部分 | 部分 | 部分 | 2.560 / 2.560 | 0.00133 / 0.00133 | 缩窗方向适用于部分问题，但右扩恰可破坏约束，求最短达标子数组时缩窗时点也不同。 | — |
| 46 | 二分查找 | 跳过 | 部分 | 部分 | 部分 | 2.370 / 2.370 | 0.00125 / 0.00125 | 比较后保留哪一半依赖排序方向，只说明有序却固定采用升序规则。 | — |
| 47 | 动态规划 | 跳过 | 正确 | 正确 | 正确 | 1.940 / 1.940 | 0.00125 / 0.00125 | 正确解释按子问题保存和查表复用，以及依赖有限时的滚动变量。 | — |
| 48 | 交叉验证 | 跳过 | 正确 | 正确 | 正确 | 2.150 / 2.150 | 0.00135 / 0.00135 | 说明分折、轮换训练验证、汇总指标及留一法的关系。 | — |
| 49 | 混淆矩阵 | 重试 | 部分 | 部分 | 部分 | 2.092 / 3.630 | 0.00144 / 0.00264 | 混淆矩阵和错判位置正确，是否按折平均取决于目标和权重，不能一律排除。 | [scikit-learn confusion_matrix](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.confusion_matrix.html) |
| 50 | 多智能体 | 跳过 | 正确 | 正确 | 正确 | 3.160 / 3.160 | 0.00178 / 0.00178 | 以路由分发为例，给出按意图选专家、各自使用工具和单个专家交付的过程。 | — |
| 51 | Redis 过期 | 一次 | 正确 | 正确 | 正确 | 1.513 / 2.010 | 0.00106 / 0.00151 | 说明到期和释放不同步，包含访问触发与后台抽查两条路径。 | [Redis 过期机制](https://redis.io/docs/latest/commands/expire/) |
| 52 | Redis 写入 | 一次 | 正确 | 正确 | 正确 | 2.629 / 3.110 | 0.00126 / 0.00174 | 覆盖写入的默认行为、显式保留和重新设置过期时间都正确。 | [Redis SET 过期与覆盖](https://redis.io/docs/latest/commands/set/) |
| 53 | Redis 事务 | 重试 | 正确 | 正确 | 正确 | 2.193 / 3.250 | 0.00144 / 0.00223 | 限于命令自身报错，区分入队和执行阶段，并说明其他操作不回滚。 | [Redis 事务](https://redis.io/docs/latest/develop/using-commands/transactions/) |
| 54 | NULL 比较 | 跳过 | 部分 | 部分 | 部分 | 2.780 / 2.780 | 0.00285 / 0.00285 | 三值逻辑及筛选条件正确，但把 IS NULL 说成唯一写法，MySQL 也可使用空值安全等号。 | [核对 MySQL 比较运算](https://dev.mysql.com/doc/refman/8.4/en/comparison-operators.html) |
| 55 | COUNT | 跳过 | 正确 | 正确 | 正确 | 2.110 / 2.110 | 0.00131 / 0.00131 | 区分全部行与指定列非空行，也说明了列非空时结果相同。 | — |
| 56 | 外连接 | 一次 | 正确 | 正确 | 正确 | 2.282 / 2.930 | 0.00125 / 0.00175 | 补空行无法通过过滤，改用连接条件可以保留左表记录。 | [MySQL 外连接](https://dev.mysql.com/doc/refman/8.4/en/outer-join-simplification.html) |
| 57 | 唯一索引 | 重试 | 正确 | 正确 | 正确 | 1.803 / 2.710 | 0.00127 / 0.00208 | 将空值处理限定在唯一索引检查，给出了单列和联合唯一索引下的结论。 | [MySQL 可空唯一索引](https://dev.mysql.com/doc/refman/8.4/en/create-index.html) |
| 58 | Java 字符串 | 跳过 | 部分 | 部分 | 部分 | 2.830 / 2.830 | 0.00160 / 0.00160 | 字符串内容比较和示例正确，但 Java 引用身份不应直接定义为内存地址。 | — |
| 59 | 可见性 | 跳过 | 正确 | 正确 | 正确 | 2.260 / 2.260 | 0.00133 / 0.00133 | 区分可见性和自增原子性，给出了可能丢失更新的交错过程及替代方案。 | — |
| 60 | 集合键 | 跳过 | 部分 | 部分 | 部分 | 2.380 / 2.380 | 0.00142 / 0.00142 | 哈希约定与反向碰撞正确，但不同哈希值不保证落在不同桶，后果说得过于绝对。 | — |
| 61 | 固定长度列表 | 跳过 | 部分 | 部分 | 部分 | 2.530 / 2.530 | 0.00154 / 0.00154 | 定长数组视图及添加失败的解释正确，缺少题库要求的仍可替换已有元素这一边界。 | — |
| 62 | 异常清理 | 一次 | 正确 | 正确 | 正确 | 2.957 / 3.450 | 0.00168 / 0.00213 | 两次返回均执行时以后者为准，也正确解释了对异常传播的影响。 | [Java 21 异常控制流](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.20.2) |
| 63 | Spring 单例 | 一次 | 部分 | 部分 | 部分 | 2.150 / 2.830 | 0.00141 / 0.00186 | 单例没有并发安全保证，但有可变成员也可能因正确同步或采用线程安全结构而安全。 | [Spring 单例作用域](https://docs.spring.io/spring-framework/reference/core/beans/factory-scopes.html) |
| 64 | 事务回滚 | 重试 | 部分 | 部分 | 部分 | 2.351 / 3.770 | 0.00120 / 0.00189 | 都知道受检异常默认不触发回滚，仍把一项具体的注解配置说成唯一办法，且一版还保证了提交。 | [Spring 声明式回滚](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html)、[Spring 代理](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html) |
| 65 | HTTP 缓存 | 重试 | 正确 | 正确 | 正确 | 2.050 / 3.110 | 0.00115 / 0.00185 | 按无参数响应指令判断，两版都区分了验证后复用和禁止存储，一版补充历史副本的边界。 | [HTTP RFC 9111 响应指令](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2) |
| 66 | HTTP 条件请求 | 跳过 | 正确 | 正确 | 正确 | 1.890 / 1.890 | 0.00145 / 0.00145 | 指出了条件请求和已有缓存的前提，说明了无正文响应和复用过程。 | — |
| 67 | Cookie | 一次 | 正确 | 正确 | 正确 | 1.857 / 2.600 | 0.00159 / 0.00204 | 浏览器仍按域、路径和同站条件发送，能区分脚本访问与浏览器携带。 | [Cookie HttpOnly](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) |
| 68 | 队列顺序 | 跳过 | 正确 | 正确 | 正确 | 1.370 / 1.370 | 0.00120 / 0.00120 | 栈和普通队列取出顺序正确。 | — |
| 69 | 排序稳定性 | 跳过 | 部分 | 部分 | 部分 | 1.850 / 1.850 | 0.00120 / 0.00120 | 稳定性定义正确，但把多键排序一概限定为必须使用稳定算法，未考虑显式次级键或原始序号。 | — |
| 70 | 模型评估 | 一次 | 部分 | 部分 | 部分 | 1.986 / 2.550 | 0.00117 / 0.00165 | 数据泄漏、训练集拟合与逐折处理正确，偏差并不必然朝乐观方向。 | [scikit-learn 数据泄漏](https://scikit-learn.org/stable/common_pitfalls.html)、[scikit-learn KFold](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.KFold.html) |
| 71 | 锁过期 | 重试 | 正确 | 正确 | 正确 | 2.314 / 3.570 | 0.00126 / 0.00214 | 指出误删新持有者的锁与互斥失效，给出持有者标记和脚本比较删除。 | [Redis 锁](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)、[Redis 过期机制](https://redis.io/docs/latest/commands/expire/) |
| 72 | 缓存过滤 | 一次 | 正确 | 正确 | 正确 | 1.536 / 2.130 | 0.00108 / 0.00155 | 区分可能存在与误报，说明需要继续查权威数据，按过滤器已完整写入理解。 | [Redis 布隆过滤器](https://redis.io/docs/latest/develop/data-types/probabilistic/bloom-filter/) |
| 73 | SET NX | 一次 | 正确 | 正确 | 正确 | 2.276 / 2.790 | 0.00121 / 0.00167 | 条件不满足时不写入，原值和过期时刻不受命令影响，也区分已过期键。 | [Redis SET 过期与覆盖](https://redis.io/docs/latest/commands/set/) |
| 74 | 分值相同 | 跳过 | 部分 | 部分 | 部分 | 2.570 / 2.570 | 0.00139 / 0.00139 | 同分排序规则正确，但重复添加同一成员时默认更新分值，不能笼统地说会合并分数。 | [核对 Redis ZADD](https://redis.io/docs/latest/commands/zadd/) |
| 75 | 日志恢复 | 重试 | 部分 | 部分 | 部分 | 2.853 / 4.050 | 0.00146 / 0.00230 | 两版都说明多部件结构，却都把文件少限定为刚开启且不重写，成功重写后也可能只剩少数文件。 | [Redis 7+ AOF](https://redis.io/docs/latest/management/persistence/)、[Redis 持久化](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/) |
| 76 | 聚簇键选择 | 重试 | 正确 | 正确 | 正确 | 2.588 / 4.370 | 0.00140 / 0.00259 | 说明非空唯一键的要求及缺少合格键时的隐藏行标识。 | [InnoDB 8.4 聚簇键](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) |
| 77 | 读写隔离 | 一次 | 正确 | 正确 | 正确 | 2.407 / 2.980 | 0.00164 / 0.00215 | 指出读已提交时每次一致性读使用新快照，能看见中间的提交。有断句瑕疵，事实判分不扣。 | [MySQL 8.4 一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html)、[InnoDB 8.4 隔离](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) |
| 78 | 索引成本 | 跳过 | 部分 | 部分 | 部分 | 2.390 / 2.390 | 0.00154 / 0.00154 | 成本选择的解释正确，但不能用全表扫描排除异常，候选索引与行数估计也不足以确认实际访问路径。 | — |
| 79 | 锁定范围 | 跳过 | 部分 | 部分 | 部分 | 10.170 / 10.170 | 0.00538 / 0.00538 | 唯一等值命中结论正确，但把多个唯一键等值的 IN 查询一概说成使用临键锁。 | — |
| 80 | 覆盖查询 | 重试 | 正确 | 正确 | 正确 | 2.453 / 3.710 | 0.00157 / 0.00247 | 能用索引过滤和索引能提供所需返回列是两个条件，说明了取回缺失列的必要性。 | [MySQL 索引覆盖](https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html)、[MySQL 8.4 范围优化](https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html) |
| 81 | 代理调用 | 一次 | 部分 | 部分 | 部分 | 5.287 / 6.100 | 0.00179 / 0.00229 | 正确指出自调用不新开事务，但不能由外层未主动开事务推断当前调用链没有既有事务。 | [Spring 事务传播](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html)、[Spring 声明式回滚](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html) |
| 82 | 传播边界 | 重试 | 正确 | 正确 | 正确 | 2.559 / 3.510 | 0.00166 / 0.00243 | 按默认代理语义解释了独立物理事务及已完成的提交不随外层撤销。 | [Spring 事务传播](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html) |
| 83 | Bean 范围 | 跳过 | 部分 | 部分 | 部分 | 3.300 / 3.300 | 0.00177 / 0.00177 | 单例作用域正确，父子容器不是共享对象的唯一方式，同名定义能否覆盖也受配置影响。 | — |
| 84 | 反射继承 | 跳过 | 正确 | 正确 | 正确 | 1.860 / 1.860 | 0.00145 / 0.00145 | 清楚区分在本类查找声明的方法与查找继承的公开方法。 | — |
| 85 | 反射异常 | 跳过 | 正确 | 正确 | 正确 | 2.110 / 2.110 | 0.00134 / 0.00134 | 正确说明目标异常的包装类型、原因读取及与调用错误的区别。 | — |
| 86 | 线程池回收 | 重试 | 部分 | 部分 | 部分 | 1.598 / 2.700 | 0.00160 / 0.00245 | 区分默认行为和显式允许超时，未给出启用时超时时间须为正这一预设考点。 | [Java 21 ThreadPoolExecutor](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html) |
| 87 | 内存可达性 | 一次 | 部分 | 正确 | 正确 | 2.047 / 2.450 | 0.00133 / 0.00177 | 一版正确区分无根可达路径和环状引用，另一版额外保证两个对象会一起回收，超出了可回收条件。 | [Java 可达性](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ref/package-summary.html) |
| 88 | 装箱空值 | 一次 | 正确 | 正确 | 正确 | 1.628 / 2.150 | 0.00139 / 0.00187 | 说明拆箱空引用触发的异常，并与字段的默认初始化区分。 | [Java 21 装箱](https://docs.oracle.com/javase/specs/jls/se21/html/jls-5.html#jls-5.1.7) |
| 89 | 并发计数 | 跳过 | 部分 | 部分 | 部分 | 1.480 / 1.480 | 0.00128 / 0.00128 | 两个返回值正确，但返回旧值不意味着操作在方法返回给调用者后才自增。 | — |
| 90 | 队列双端 | 跳过 | 部分 | 部分 | 部分 | 3.280 / 3.280 | 0.00240 / 0.00240 | 两端入出方法正确，补充的空值处理有误，拒绝空值的实现可在 offerLast 时直接抛异常。 | [核对 Java Deque](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Deque.html) |
| 91 | 消息确认 | 跳过 | 正确 | 正确 | 正确 | 2.590 / 2.590 | 0.00137 / 0.00137 | 区分发布确认与消费处理，提醒核实业务状态和重复消费，未用发布确认推断提交。 | — |
| 92 | 消息持久化 | 重试 | 部分 | 部分 | 部分 | 2.076 / 3.420 | 0.00140 / 0.00232 | 不能保证重启后保留的结论正确，但非持久消息也可能写盘，能否恢复与是否写盘不同。 | [RabbitMQ 可靠性](https://www.rabbitmq.com/docs/reliability)、[RabbitMQ 确认](https://www.rabbitmq.com/docs/confirms)、[核对 RabbitMQ 仲裁队列](https://www.rabbitmq.com/docs/quorum-queues) |
| 93 | 消息死信 | 重试 | 部分 | 部分 | 部分 | 3.348 / 4.830 | 0.00157 / 0.00260 | 正确指出不一定进入死信队列，但可沿用原始路由键，无须单独指定死信路由键，目标还须可用。 | [RabbitMQ 死信](https://www.rabbitmq.com/docs/dlx)、[RabbitMQ 到期投递](https://www.rabbitmq.com/docs/ttl) |
| 94 | 并发幂等 | 重试 | 正确 | 部分 | 正确 | 2.738 / 4.230 | 0.00153 / 0.00258 | 初稿正确。实测替换前半句后，后半句脱离语境，像在建议提前给出结论。回放恢复初稿。 | [AWS 幂等状态](https://docs.aws.amazon.com/powertools/python/latest/utilities/idempotency/)、[Stripe 幂等请求](https://docs.stripe.com/api/idempotent_requests) |
| 95 | 支付重试 | 一次 | 正确 | 正确 | 正确 | 3.454 / 3.910 | 0.00184 / 0.00227 | 按已记录且仍在有效期内的同一次重试判读，保留原键须保持参数一致，改金额属于新的操作。 | [Stripe 幂等请求](https://docs.stripe.com/api/idempotent_requests)、[AWS 幂等状态](https://docs.aws.amazon.com/powertools/python/latest/utilities/idempotency/) |
| 96 | 服务就绪 | 跳过 | 正确 | 正确 | 正确 | 2.610 / 2.610 | 0.00127 / 0.00127 | 按题设存活检查已通过及常规服务转发判读，区分是否需要重启与是否可接收流量。 | [核对 Kubernetes 探针](https://kubernetes.io/docs/concepts/workloads/pods/probes/) |
| 97 | 熔断恢复 | 一次 | 正确 | 正确 | 正确 | 1.862 / 2.260 | 0.00126 / 0.00172 | 半开阶段先有限探测，再依结果决定是否恢复。 | [Azure 熔断策略](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker)、[Resilience4j 断路器](https://resilience4j.readme.io/docs/circuitbreaker) |
| 98 | 跨域预检 | 一次 | 部分 | 部分 | 部分 | 2.396 / 2.810 | 0.00181 / 0.00224 | 预检失败阻止实际请求正确，但非简单请求也可能在预检成功后因正式响应不合规而无法读取。 | [浏览器 CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) |
| 99 | 分折顺序 | 一次 | 正确 | 正确 | 正确 | 1.446 / 2.270 | 0.00126 / 0.00165 | 默认顺序分折、显式打乱和固定随机种子的作用均正确。 | [scikit-learn KFold](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.KFold.html) |
| 100 | 有序查找 | 一次 | 正确 | 正确 | 正确 | 1.656 / 2.790 | 0.00108 / 0.00145 | 按目标存在的情况判读，降序时正确排除中点及右侧，并对照了升序的方向。 | [二分查找](https://cp-algorithms.com/num_methods/binary_search.html) |
