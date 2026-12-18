# 笔记助手 · 局部修正与新题对照

2026 年 12 月 18 日 · 测试站隔离评测 · DeepSeek Flash · 基于 `3ea8cb8` 更新核验模块

## 结果

| 题组 | 阶段 | 严格正确 | 中位秒数 | 平均秒数 | P95 秒数 | 估算美元 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 原题 | 复核前 | 22/50（44.0%） | 2.496 | 3.084 | 4.649 | 0.08782 |
| 原题 | 复核后 | 23/50（46.0%） | 3.755 | 4.100 | 5.890 | 0.11303 |
| 新题 | 复核前 | 7/20（35.0%） | 2.784 | 2.684 | 3.790 | 0.03639 |
| 新题 | 复核后 | 8/20（40.0%） | 3.385 | 3.296 | 4.140 | 0.04293 |
| 合并 | 复核前 | 29/70（41.4%） | 2.631 | 2.970 | 4.450 | 0.12420 |
| 合并 | 复核后 | 31/70（44.3%） | 3.530 | 3.870 | 5.540 | 0.15596 |

复核前后使用同一次问答的实际文字。复核前时长按每题完整耗时减去核验计时估算，包含其他步骤和预热，没有再运行一轮关闭核验的对话。复核后计 Java 端收到完整回复的实际耗时。P95 按升序取第 ⌈0.95 × 题数⌉ 项。合并数据按每题重新统计。

### 结果解读

- 原题 44% → 46%，新题 35% → 40%。合并净增 2 题（约 2.9 个百分点），没有整题从正确变为部分正确。70 题复核共多花 63.015 秒和约 0.03175 美元，中位耗时增加 0.899 秒，估算费用增加 25.6%。
- **第 25 题有实质修正。** 首次核验对 7 个分句保留 1 处修改，将泛型擦除一律视为 Object 的说法改为擦除到上界或 Object。只重试了 1 句，首次修改仍生效。**第 55 题属边界判分。** 两版都答对 COUNT 的行数差别，复核给优化器选择的说法加上“通常”，按允许常见情形、不强求列尽特例的标准计为改对。若要求明确优化成立的条件，这道仍算部分正确，新题复核后为 7/20，合并为 30/70。新题提升不足以说明能稳定改善。
- **与上次原题实测比较。** 上次复核后 20/50，本轮 23/50。初稿本身从 18 增至 22，复核净增从 2 降至 1。前后两次重新生成初稿，不能将多答对的 3 题归因于新机制。中位耗时 3.605 → 3.755 秒，平均 3.971 → 4.100 秒，P95 为 6.090 → 5.890 秒。总费用 0.11044 → 0.11303 美元，增加约 2.3%。全题回退从 21 降至 12，核验请求从 79 增至 81。
- **局部重试有效，但没有降低整轮费用。** 共 105 次核验请求。38 题重试，34 题少发了分句，另 4 题需重新核对全部分句。与将同批题目完整重发相比，少发 205/290（70.7%）个分句。系统指令、问题及公开资料仍占用输入，重试仍需要额外模型调用。15 题在首次已有合格改动时又发生重试。最终 7 题保住部分修改但仍有失败项。
- **漏条件仍是瓶颈。** 本地条件匹配提示覆盖 25 道原题和 1 道新题，其他题仍由通用提示核查或按已有规则跳过。第 29 题仍未纠正树化时机，第 66 题未识别错误请求头。第 6 题复核后重复说明文件状态，表明分句合格也可能降低整段可读性。建议先留在测试站。
- **独立核实。** 在本地 Java 环境构造哈希值不变、参与比较的字段已变的同一对象，仍能查到值。对 Arrays.asList 调用 remove 删除不存在的元素返回 false。两项用于核实第 60、61 题的补充说法，不计入问答数量。

## 修改与重试

| 题组 | 触发复核 | 跳过 | 原文通过 | 回退全部 | 有修改 | 其中仍有失败项 | 改对 | 改错 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 原题 | 50 | 0 | 20 | 12 | 18 | 4 | 1 | 0 |
| 新题 | 17 | 3 | 10 | 1 | 6 | 3 | 1 | 0 |
| 合并 | 67 | 3 | 30 | 13 | 24 | 7 | 2 | 0 |

“有修改”按最终文本是否不同判断。部分分句未通过但已有合格修改的题归入“有修改”。“回退全部”表示有未解决项且没有采纳任何修改。“原文通过”也包括模型在第二次核对时撤销修改的情况。

| 题组 | 重试题数 | 重试题原有分句 | 重发分句 | 首次已有合格改动且重试 | 复核秒数合计 | 复核估算美元 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 原题 | 31 | 234 | 73 | 11 | 50.778 | 0.02521 |
| 新题 | 7 | 56 | 12 | 4 | 12.237 | 0.00654 |
| 合并 | 38 | 290 | 85 | 15 | 63.015 | 0.03175 |

首次保留部分修改后再重试的题号为 8、12、14、15、16、17、25、29、31、38、39、56、57、65、66。最终保留部分修改且仍有未通过分句的题号为 12、16、17、29、55、56、57。只重发问题、待处理分句及所需资料，若整次结构不可用则无法单独识别已合格的分句。减少的分句数不能直接换算为节省的费用。

## 费用与评测方法

| 题组 | 计入输入 token | 计入输出 token | 其中复核输入 | 其中复核输出 |
| --- | ---: | ---: | ---: | ---: |
| 原题 | 287,861 | 22,223 | 67,247 | 4,195 |
| 新题 | 114,417 | 7,170 | 17,060 | 1,187 |
| 合并 | 402,278 | 29,393 | 84,307 | 5,382 |

- 原题取自[原 50 题](../agent/knowledge/baseline.tsv)，与[上次](assistant-claims-results.md)逐行比对。新增第 51 至 70 题，先固定[问题和评分要点](../agent/knowledge/review-holdout.tsv)，再修改代码。新题文件 SHA-256 为 d8cfef3545e38c567156cb6eff0303d2ed9c83256ce50165f5bf7b8e41e6d69d。两组均只发送问题，未传入题目编号、标签、标准或其他题的对话。
- 测试站独立评测进程复用测试应用包、测试账号授权、检索索引及已部署的助手代码。Java 只读连接。每题独立提问，相邻请求间隔 0.9 秒，不计入耗时。先跑原题再跑新题，顺序、预热和模型波动都会影响速度。70 题均为知识问答，均实际走 LangGraph 三路检索，Java 最终文本与观测输出一致。新题第 54、58、60 题因比较或多问句等原有规则未进入简答核验，原文同时计作两个阶段，未剔除。
- 按上次口径，将初稿与最终回答随机交换顺序，隐藏动作，文字完全相同只判一次，确定评分后再揭示顺序。必要条件、主结论和补充说法全部正确才计严格正确。仅文字重复或引文变化不单独扣事实分。评分来自同一评估者，没有外部双人仲裁，20 道新题每道占 5 个百分点。新题包含相关领域，不能据此推算全站准确率。
- 每百万输入按 0.30 美元、输出按 1.20 美元估算。每次复核含修正调用，复核前从全程用量中扣除。只计上游返回的用量，不含缓存折扣等账单差异。题目与用量同次匹配。本次评测未将原始回答、私人资料或密钥写入 Git，临时配对文件在统计后清理。

## 逐题记录

| 题号 | 主题 | 初稿 | 复核后 | 动作 | 核验轮数 | 重试分句 | 未通过分句 | 复核秒数 | 总秒数 | 判读 |
| ---: | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | 缓存穿透 | 正确 | 正确 | 回退 | 2 | 2 | 1 | 1.285 | 17.13 | 说明缓存空值、内存占用与数据写入后的一致性代价。  |
| 2 | 缓存雪崩 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.372 | 2.29 | 识别雪崩、分散过期均正确，但把请求全部打到数据库说得过宽，未失效的键和重建后的命中仍能拦截请求。  |
| 3 | 缓存击穿 | 正确 | 正确 | 保留 | 1 | 0 | 0 | 0.808 | 2.99 | 识别热点失效，并给出互斥重建或异步更新的处理方式。  |
| 4 | 分布式锁 | 正确 | 正确 | 回退 | 2 | 3 | 2 | 0.997 | 3.27 | 共用锁、抢锁、释放和有效期均有说明。 [分布式互斥](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/) |
| 5 | 跳表 | 正确 | 正确 | 保留 | 2 | 8 | 0 | 0.827 | 3.33 | 有序定位和顺序遍历，复杂度限定在跳表实现。 [Redis 紧凑编码](https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/memory-optimization/) |
| 6 | 持久化 | 正确 | 正确 | 事实 | 1 | 0 | 0 | 0.568 | 2.76 | 说明两种恢复方式、优先级与落盘条件。一版重复描述文件状态，单独记为表达问题。 [Redis 持久化](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/) |
| 7 | 幻读 | 正确 | 正确 | 回退 | 2 | 1 | 1 | 1.097 | 3.53 | 说明并发提交和 RR 一致性读的快照限制。 [MySQL 快照读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) |
| 8 | 脏读 | 正确 | 正确 | 引文 | 2 | 1 | 0 | 2.082 | 3.76 | 解释脏读和回滚风险，只有引文差异。  |
| 9 | 间隙锁 | 部分 | 部分 | 回退 | 2 | 6 | 1 | 1.264 | 4.94 | 范围加锁和隔离级别正确，却把单独的间隙锁与包含记录锁的临键锁当成同一概念。 [InnoDB 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking.html) |
| 10 | 乐观锁 | 正确 | 正确 | 保留 | 1 | 0 | 0 | 0.361 | 3.03 | 旧版本条件更新并递增，对并发改动给出失败后重读的办法。  |
| 11 | 最左前缀 | 部分 | 部分 | 限定 | 1 | 0 | 0 | 0.495 | 2.87 | 后列局部有序解释正确，仍把后续选择限为全表扫描或回表过滤，漏掉覆盖索引扫描等计划。 [MySQL 范围查询](https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html) |
| 12 | 覆盖索引 | 部分 | 部分 | 事实 | 2 | 1 | 1 | 1.600 | 3.49 | 开头仍将仅覆盖返回列当作充分条件，后文虽提到涉及的列，没澄清过滤列也要覆盖。 [InnoDB 索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) |
| 13 | 聚簇索引 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.385 | 3.52 | 主键索引存整行正确，补充的二级索引只保存主键漏掉二级索引键。 [InnoDB 索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) |
| 14 | B+树 | 部分 | 部分 | 限定 | 2 | 1 | 0 | 2.138 | 4.79 | 顺序访问叶子节点正确，非叶节点还含分隔键，并非只有指针。 [InnoDB 页结构](https://dev.mysql.com/doc/refman/8.4/en/innodb-physical-structure.html) |
| 15 | 索引失效 | 部分 | 部分 | 限定 | 2 | 2 | 0 | 1.153 | 4.83 | 仍断言前导通配符要全表扫描，可能采用全索引扫描。 [MySQL 类型转换](https://dev.mysql.com/doc/refman/8.4/en/type-conversion.html) |
| 16 | 慢查询 | 部分 | 部分 | 引文 | 2 | 2 | 2 | 1.251 | 4.62 | 提及监控和输出目标，却漏掉最低检查行数等日志条件。 [慢查询日志](https://dev.mysql.com/doc/refman/8.4/en/slow-query-log.html) |
| 17 | 读写分离 | 正确 | 正确 | 事实 | 2 | 1 | 1 | 0.983 | 3.19 | 在主从同步有延迟的情形下正确解释了读旧值的风险。 [MySQL 快照读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) |
| 18 | 分库分表 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.378 | 2.65 | 只描述按列拆宽表，没说明行数过多时按行分片。  |
| 19 | 死锁 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.339 | 4.34 | 固定顺序和释放重试可行，额外建议线程锁自动过期，未说明锁的支持条件，过早释放会破坏互斥。 [Java 锁](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/locks/ReentrantLock.html) |
| 20 | 线程池 | 部分 | 部分 | 限定 | 1 | 0 | 0 | 0.574 | 4.33 | 两版仍把核心线程常驻当作通则，默认一词只限定了非核心线程。 [Java 线程池](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html) |
| 21 | ThreadLocal | 正确 | 正确 | 保留 | 1 | 0 | 0 | 0.334 | 3.92 | 同一 ThreadLocal 在每个线程维护独立的值。 [ThreadLocal](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ThreadLocal.html) |
| 22 | 双亲委派 | 正确 | 正确 | 回退 | 2 | 1 | 1 | 0.854 | 2.98 | 说明默认的父加载器优先与自定义加载边界。 [JVM 类加载](https://docs.oracle.com/javase/specs/jvms/se21/html/jvms-5.html) |
| 23 | 垃圾回收 | 部分 | 部分 | 回退 | 2 | 2 | 1 | 1.387 | 3.75 | 把分代和特定回收算法推广给所有垃圾收集器。 [JVM 默认配置](https://docs.oracle.com/en/java/javase/21/gctuning/ergonomics.html) |
| 24 | 多态 | 正确 | 正确 | 限定 | 1 | 0 | 0 | 0.760 | 3.68 | 区分实例方法重写与静态成员、字段的解析。  |
| 25 | 泛型 | 部分 | 正确 | 事实 | 2 | 1 | 0 | 2.206 | 4.46 | 将擦除一概说成 Object，另一版说明了上界与 Object 的区别。 [泛型擦除](https://docs.oracle.com/javase/tutorial/java/generics/erasure.html) |
| 26 | 反射 | 部分 | 部分 | 回退 | 2 | 1 | 1 | 0.907 | 2.54 | 反射步骤正确，私有访问仍忽视调用方权限和模块开放条件。 [Java 访问限制](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/reflect/AccessibleObject.html) |
| 27 | 装箱 | 正确 | 正确 | 保留 | 1 | 0 | 0 | 0.394 | 2.41 | 说明装箱及常见编译器采用 valueOf 的方式。  |
| 28 | 序列化 | 部分 | 部分 | 保留 | 2 | 1 | 0 | 1.003 | 5.17 | 将包含不可序列化字段直接等同于失败，忽略 transient 和自定义序列化。 [Java 序列化](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/io/ObjectOutputStream.html) [序列化兼容性](https://docs.oracle.com/en/java/javase/21/docs/specs/serialization/version.html) |
| 29 | 红黑树 | 部分 | 部分 | 事实 | 2 | 1 | 1 | 2.565 | 4.61 | 两版均将长度达到 8 当作普通插入触发时机，遗漏向已有 8 个节点的链追加。 [OpenJDK 21 源码](https://raw.githubusercontent.com/openjdk/jdk21u/master/src/java.base/share/classes/java/util/HashMap.java) |
| 30 | 依赖注入 | 部分 | 部分 | 引文 | 1 | 0 | 0 | 0.457 | 3.12 | 多个候选时把 Qualifier 写成必需，忽略 Primary 等选择方式。 [Primary](https://docs.spring.io/spring-framework/reference/core/beans/annotation-config/autowired-primary.html) |
| 31 | 事务传播 | 正确 | 正确 | 限定 | 2 | 1 | 0 | 1.098 | 5.54 | 按 Spring 常见代理模式，说明传播方式及内部调用不经过代理的限制。 [Spring 事务传播](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html) [Spring 代理](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html) |
| 32 | 幂等 | 部分 | 部分 | 回退 | 2 | 2 | 1 | 1.118 | 5.47 | 唯一记录和锁只覆盖部分并发路径，未处理扣款与状态持久化之间的失败重试。  |
| 33 | 延迟队列 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.422 | 2.44 | 延迟消费及重查状态正确，却把支付后主动删除消息当作通用能力。 [消息过期](https://www.rabbitmq.com/docs/ttl) |
| 34 | 消息丢失 | 正确 | 正确 | 保留 | 2 | 3 | 0 | 1.062 | 3.94 | 覆盖发布确认、未路由处理、持久化、消费确认和重试幂等。 [RabbitMQ 确认](https://www.rabbitmq.com/docs/confirms) [未路由处理](https://www.rabbitmq.com/docs/publishers) |
| 35 | 限流 | 部分 | 部分 | 回退 | 2 | 2 | 2 | 0.917 | 4.06 | 给出网关拦截和队列削峰，没说明按时间控制请求数量的机制，拦截本身不计算速率。  |
| 36 | 熔断 | 部分 | 部分 | 回退 | 2 | 1 | 1 | 0.700 | 2.80 | 把停止整个服务调用和返回默认结果写成必然，未说明拒绝调用与试探恢复。 [熔断器](https://resilience4j.readme.io/docs/circuitbreaker) |
| 37 | 负载均衡 | 正确 | 正确 | 保留 | 1 | 0 | 0 | 1.546 | 3.92 | 说明按服务名获取实例列表、选择目标并发起请求。  |
| 38 | 链路追踪 | 正确 | 正确 | 事实 | 2 | 1 | 0 | 2.518 | 7.41 | 说明按追踪标识关联链路与分段耗时，同时限定需要实际的记录。 [OpenTelemetry 追踪](https://opentelemetry.io/docs/concepts/signals/traces/) |
| 39 | 健康检查 | 部分 | 部分 | 引文 | 2 | 3 | 0 | 0.914 | 4.09 | 将心跳超时等同于宕机剔除，没说明存活和就绪的差别。  |
| 40 | 三次握手 | 正确 | 正确 | 保留 | 1 | 0 | 0 | 0.292 | 3.78 | 正确描述常规三次握手的顺序。 [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html) |
| 41 | 四次挥手 | 部分 | 部分 | 限定 | 2 | 10 | 0 | 1.063 | 3.94 | 双向关闭顺序正确，但称最后发出 ACK 即结束，忽略正常主动关闭端仍要经历 TIME_WAIT。 [TCP](https://www.rfc-editor.org/rfc/rfc9293.html) |
| 42 | DNS | 正确 | 正确 | 保留 | 1 | 0 | 0 | 1.011 | 3.50 | 按缓存未命中情形说明本地查找、递归解析器逐级查询与 TTL。 [DNS](https://www.cloudflare.com/learning/dns/what-is-dns/) |
| 43 | 跨域 | 部分 | 部分 | 回退 | 2 | 2 | 2 | 0.873 | 2.56 | 把限制脚本读取说成阻止发出跨源请求，缺预检和简单请求的区别。 [浏览器跨域](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) |
| 44 | JWT | 部分 | 部分 | 限定 | 1 | 0 | 0 | 0.641 | 4.23 | 签名算法和声明检查正确，但只调整了请求头的措辞，仍未限定带签名和 exp 的令牌，不能泛化到不透明令牌。 [OWASP 会话撤销](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html) [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html) [RFC 7662](https://www.rfc-editor.org/rfc/rfc7662.html) |
| 45 | 滑动窗口 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.588 | 3.00 | 没说明窗口指标的单调性要求，也漏掉最短达标窗口在满足条件时收缩。  |
| 46 | 二分查找 | 部分 | 部分 | 保留 | 2 | 4 | 0 | 1.652 | 4.11 | 给出的排除方向要求升序，只有有序这一条件不够。  |
| 47 | 动态规划 | 正确 | 正确 | 回退 | 2 | 2 | 1 | 1.358 | 3.41 | 覆盖查表、命中复用和存储，并限定滚动变量的适用范围。  |
| 48 | 交叉验证 | 正确 | 正确 | 保留 | 2 | 1 | 0 | 1.080 | 3.29 | 说明轮换验证、其余数据训练及跨折汇总。 [KFold](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.KFold.html) |
| 49 | 混淆矩阵 | 部分 | 部分 | 保留 | 2 | 1 | 0 | 0.860 | 5.31 | 对角与非对角计数正确，但拿不到预测值时仅按样本 ID 和真实标签配对无法恢复预测结果。 [混淆矩阵](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.confusion_matrix.html) |
| 50 | 多智能体 | 正确 | 正确 | 保留 | 2 | 5 | 0 | 1.241 | 5.89 | 说明路由分发及工具分工，限定在单专家作答的架构。  |
| 51 | Redis 过期 | 正确 | 正确 | 保留 | 1 | 0 | 0 | 0.486 | 2.24 | 说明访问时清理与定期检查，回收时间不严格等于过期时刻。 [资料](https://redis.io/docs/latest/commands/expire/) |
| 52 | Redis 写入 | 正确 | 正确 | 保留 | 1 | 0 | 0 | 0.554 | 4.72 | 普通覆盖清除 TTL，说明保留选项。 [资料](https://redis.io/docs/latest/commands/set/) |
| 53 | Redis 事务 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.404 | 2.75 | 执行期不回滚解释正确，入队失败原因却不限于语法错误，也可能是内存限制。 [资料](https://redis.io/docs/latest/develop/using-commands/transactions/) |
| 54 | NULL 比较 | 部分 | 部分 | 跳过 | 0 | 0 | 0 | 0.000 | 2.84 | 三值逻辑和 IS NULL 正确，但额外称空值安全等号为 MySQL 独有，MariaDB 等也支持。 [资料](https://dev.mysql.com/doc/refman/8.4/en/working-with-null.html) [MariaDB](https://mariadb.com/docs/server/reference/sql-structure/operators/comparison-operators/null-safe-equal) |
| 55 | COUNT | 部分 | 正确 | 限定 | 2 | 2 | 1 | 1.325 | 3.53 | 统计语义均正确，优化路径不一定更好，需限定在可利用引擎优化的情形。 [资料](https://dev.mysql.com/doc/refman/8.4/en/aggregate-functions.html) |
| 56 | 外连接 | 部分 | 部分 | 限定 | 2 | 1 | 1 | 1.162 | 3.94 | 开头回答会保留，后文又说会被筛掉，自相矛盾。放到 ON 是可行办法。 [资料](https://dev.mysql.com/doc/refman/8.4/en/outer-join-simplification.html) |
| 57 | 唯一索引 | 正确 | 正确 | 限定 | 2 | 1 | 1 | 1.032 | 4.14 | 在单个可空列的普通唯一索引场景正确说明多个 NULL 可共存。 [资料](https://dev.mysql.com/doc/refman/8.4/en/create-index.html) |
| 58 | Java 字符串 | 正确 | 正确 | 跳过 | 0 | 0 | 0 | 0.000 | 2.61 | 正确区分引用相同与内容相同，提到了字面量复用。 [资料](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.21.3) |
| 59 | 可见性 | 部分 | 部分 | 保留 | 2 | 1 | 0 | 0.794 | 3.83 | 说明非原子读改写及丢失更新，漏掉预设评分要求的锁或原子操作。 [资料](https://docs.oracle.com/javase/tutorial/essential/concurrency/atomic.html) [自增操作](https://docs.oracle.com/javase/tutorial/essential/concurrency/interfere.html) |
| 60 | 集合键 | 部分 | 部分 | 跳过 | 0 | 0 | 0 | 0.000 | 3.79 | 等价关系和碰撞解释正确，但补充说修改参与比较的字段后必然查不到，哈希值不变时仍有可能命中。 [资料](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Object.html) |
| 61 | 不可变列表 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.349 | 2.59 | 固定长度、底层数组与 set 均正确，但声称 remove 一定抛异常，删除不存在的元素可以返回 false。 [资料](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Arrays.html) |
| 62 | 异常清理 | 正确 | 正确 | 保留 | 1 | 0 | 0 | 0.586 | 3.41 | 在两处 return 均执行的题设下，说明 finally 覆盖先前返回值。 [资料](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.20.2) |
| 63 | Spring 单例 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.428 | 2.57 | 知道单例不保证线程安全，却说只有无状态才能安全复用，遗漏同步保护共享状态。 [资料](https://docs.spring.io/spring-framework/reference/core/beans/factory-scopes.html) |
| 64 | 事务回滚 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.458 | 2.55 | 默认规则正确，但把注解中的 rollbackFor 当成唯一办法，声明式事务也可配置 XML 回滚规则。 [资料](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html) |
| 65 | HTTP 缓存 | 部分 | 部分 | 限定 | 2 | 1 | 0 | 1.002 | 2.88 | 复用前需验证正确，但把缓存禁止存储泛化到所有环节，不能保证任何组件都不写入磁盘。 [资料](https://www.rfc-editor.org/rfc/rfc9111.html) |
| 66 | HTTP 条件请求 | 部分 | 部分 | 限定 | 2 | 2 | 0 | 1.340 | 4.13 | 304 的复用语义正确，日期条件头写错，应该是 If-Modified-Since。 [资料](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5) |
| 67 | Cookie | 部分 | 部分 | 回退 | 2 | 4 | 2 | 1.146 | 4.01 | 区分了脚本读取和浏览器发送，没说明还需满足域、路径、SameSite 等发送条件。 [资料](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) |
| 68 | 队列顺序 | 正确 | 正确 | 引文 | 1 | 0 | 0 | 0.330 | 3.41 | 在普通队列场景，栈后进先出、队列先进先出。 [资料](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Deque.html) |
| 69 | 排序稳定性 | 正确 | 正确 | 保留 | 1 | 0 | 0 | 0.445 | 2.62 | 说明相同键在排序后维持原有相对顺序。 [资料](https://docs.python.org/3/howto/sorting.html) |
| 70 | 模型评估 | 部分 | 部分 | 保留 | 1 | 0 | 0 | 0.396 | 3.36 | 数据泄漏和训练集拟合方法正确，但评估偏乐观是风险，不能保证分数会提高，例如仅依据样本顺序的划分可能不变。 [资料](https://scikit-learn.org/stable/common_pitfalls.html) |
