# 复核能否发现错误、改对事实并保留必要解释

2026 年 12 月 18 日 · 仅测试站 · 70 份 Flash 初稿 · 同题、同稿、同资料分别用 Flash 与 Pro 复核

**同一份初稿交给 Flash 复核，严格正确的回答从 33 题增加到 37 题。** Pro 复核后仍为 33 题。两组都没有把原本达标的回答改错。Flash 的 4 题增益全在高风险组。测试账号现有策略会把这 4 题都交给 Pro，因此实际使用该策略时，预计得不到这 4 题的改善。

建议先维持测试范围，下一轮用新题验证高风险问题优先用 Flash 的效果。本次只有 4 题在两组之间出现严格判分差异，不足以断言某个模型在其他题集上也会占优。此次部署没有改变日常选用模型的规则。

## 同一批回答的对照

| 方案 | 严格正确 | 净增题数 | 相对初稿 | 中位秒数 | 平均秒数 | P95 秒数 | 70 题估算美元 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 初稿 | 33/70（47.1%） | — | — | 2.734 | 3.070 | 4.671 | 0.10333 |
| Flash | 37/70（52.9%） | +4 | +5.71 个百分点 | 3.913 | 4.366 | 6.625 | 0.15262 |
| Pro | 33/70（47.1%） | +0 | +0.00 个百分点 | 5.608 | 6.151 | 10.384 | 0.29346 |

每题只生成一份初稿。两个复核方案各自包含初稿、对应模型的复核及其重试。时间按实测环节估算，计至收到完整答复，费用使用同一套高峰缓存未命中单价。

| 模型 | 复核本身中位秒数 | 总耗时中位数增量 | 新增美元 | 较初稿增加 | 修改题数 | 重试题数 | 有分句未通过校验 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Flash | 1.262 | 1.179 | 0.04929 | 47.7% | 13 | 40 | 39 |
| Pro | 2.612 | 2.873 | 0.19013 | 184.0% | 2 | 23 | 31 |

复核本身的中位秒数来自每题的复核用时。总耗时增量用两组中位数相减，数值由未取整数据计算。检查过本轮 15 处有变化的回答，没有仅调整引文编号或空白的情况。同一题可同时有通过与未通过的修改。

| 题组 | 初稿 | Flash 复核后 | Pro 复核后 |
| --- | --- | --- | --- |
| 原题 | 23/50（46.0%） | 25/50（50.0%） | 23/50（46.0%） |
| 追加题 | 10/20（50.0%） | 12/20（60.0%） | 10/20（50.0%） |
| 高风险 | 18/44（40.9%） | 22/44（50.0%） | 18/44（40.9%） |
| 其他 | 15/26（57.7%） | 15/26（57.7%） | 15/26（57.7%） |

高风险组按测试站原有规则对回答分组，包括支付、权限、回滚、版本或数值边界、图片引文等。这次强制全量复核只在隔离进程生效。

### 如果沿用日常触发条件

以下是将同批结果按不同规则逐题选用后计算的估算，未再次调用模型。高风险组有 1 题未通过日常触发条件。第 3 行是看过结果后提出的试验方案，尚未部署。

| 规则 | 跳过 / Flash / Pro | 严格正确 | 中位秒数 | P95 秒数 | 70 题估算美元 |
| --- | --- | --- | --- | --- | --- |
| 测试账号现有策略，高风险交给 Pro | 8 / 19 / 43 | 33/70（47.1%） | 4.700 | 9.804 | 0.23759 |
| 选择 Flash 且未开启高风险升级 | 8 / 62 / 0 | 37/70（52.9%） | 3.751 | 6.625 | 0.14685 |
| 仅对符合日常条件的高风险问题用 Flash | 27 / 43 / 0 | 37/70（52.9%） | 3.534 | 6.625 | 0.13500 |

## 具体哪些题受到了影响

| 对照 | 从未达标到正确的题号 | 从正确到未达标的题号 |
| --- | --- | --- |
| 初稿 → Flash | 19、38、57、61 | 无 |
| 初稿 → Pro | 无 | 无 |
| Flash → Pro | 无 | 19、38、57、61 |

两种终稿原始文本完全相同的有 55 题。盲评同时正确 33 题，同时未达标 33 题。

第 19 题和第 61 题，Flash 修正了锁等待与定长列表操作的绝对说法，Pro 没有标出冲突或遗漏。第 38 题和第 57 题，Flash 分别纠正了跨服务耗时判断和空值比较的解释。Pro 虽然标出了冲突，但修改未通过校验。第 38 题出现用词依据和修改动作不匹配，第 57 题出现标注及动作不匹配，最后都保留了初稿。

另用 OpenJDK 21 验证第 61 题。对含有两个字符串的 Arrays.asList 视图，按对象删除不存在的元素返回 false，删除存在的元素和追加元素都抛出不支持操作异常，替换元素成功。

第 3 题保留了两种方案和逻辑过期后的重建步骤。第 26、32 题的 Flash 终稿分别补充了模块访问限制、请求处理中的情形，但原有错误断言仍在，均只给部分正确。Pro 实际改动了第 5、24 题，前者的紧凑编码条件仍有矛盾，后者没有解决派发规则的错误，还出现了加粗标记不成对的问题。格式问题不单独扣事实分。

## 三处修改的效果

1. 每个分句用固定编号核对公开资料或已引用的授权笔记，提示模型检查绝对化、数字、前提和推论。未提供直接依据时允许标记未知。
2. 支持按编号只改出错的分句。核对公开来源的用语时允许有限的连接词变化。重试只带本轮失败部分、已验证的疑点编号和相应资料。
3. 重新组合段落时检查并列方案、步骤、前置条件和已获支持的分句，先对每次修改检查，重试后再检查整段。

离线使用同样的四个模拟复核结果复现旧版问题。新版允许有依据的反射权限和重复请求处理改法，并拦下了误删逻辑过期方案和省去查订单状态步骤的两种改法。模拟用例验证的是服务端校验行为，真实模型能否给出合适的修正另看下表。

初稿中 37 题未完全正确。下表每题只记一次。最后一次有效判断中有任一处分句被标为冲突或缺条件，即记为标出问题，模型的标记本身也可能不正确。

| 模型 | 未标出问题且未改 | 标出问题后未改 | 文本变化但仍未达标 | 改对 |
| --- | --- | --- | --- | --- |
| Flash | 13 | 16 | 4 | 4 |
| Pro | 21 | 14 | 2 | 0 |

| 分句计数 | 公开资料支持 | 笔记支持 | 冲突 | 缺条件 | 依据不足 | 未核对 |
| --- | --- | --- | --- | --- | --- | --- |
| Flash | 282 | 31 | 27 | 49 | 117 | 32 |
| Pro | 364 | 22 | 24 | 12 | 86 | 30 |

初稿未达标的 37 题中，Flash 有 24 题标出了至少一个问题，Pro 有 16 题。另有 33 题的初稿已经达标，Flash 仍在其中 14 题标了疑点，Pro 标了 5 题。以上是题级统计，标出的分句未必正好对应扣分原因。只比较标记数量会高估实际纠错能力。

共 538 个分句。70/70 题检索到公开候选资料，48 题另有本轮引用过的笔记片段。一个分句可能含多项事实，标记有资料支持也无法保证整句正确。

| 未通过原因 | 资料或用词 | 保留要点 | 标注或编号 | 动作与判断冲突 | 格式 | 其他 |
| --- | --- | --- | --- | --- | --- | --- |
| Flash | 10 | 3 | 21 | 70 | 1 | 9 |
| Pro | 9 | 2 | 15 | 28 | 2 | 16 |

原因按处理过程累计。同一句重试可能再记一次，修正后已通过的首次失败也包含在内。对整份输出解析失败按请求计一次，其他按失败整句计数。模型未给出完整回复时可能没有对应判定。

## 和上轮结果对照

| 指标 | 上轮初稿 | 上轮 Flash | 上轮 Pro | 本轮初稿 | 本轮 Flash | 本轮 Pro |
| --- | --- | --- | --- | --- | --- | --- |
| 严格正确题数 | 33 | 34 | 34 | 33 | 37 | 33 |
| 相对各自初稿净增 | — | +1 | +1 | — | +4 | +0 |
| 完整耗时中位秒数 | 3.091 | 4.445 | 6.586 | 2.734 | 3.913 | 5.608 |
| 70 题估算美元 | 0.10355 | 0.15292 | 0.31138 | 0.10333 | 0.15262 | 0.29346 |
| 修改题数 | — | 3 | 10 | — | 13 | 2 |
| 重试题数 | — | 39 | 39 | — | 40 | 23 |
| 未核对分句占比 | — | 20.0% | 5.1% | — | 5.9% | 5.6% |
| 固定规则通过题数 | 51 | 51 | 51 | 57 | 58 | 57 |

[上轮报告](assistant-flash-pro-review.md)使用相同题单，上轮回答已按要求清理，本轮重新生成初稿。两轮之间受生成波动、服务器负载及判读边界影响，差值不能全部归因于这次改动。可直接成对比较的是本轮的初稿和两种复核。固定规则只检查若干要点，和严格盲评分开统计。

## 费用与测试方法

本次请求使用 deepseek-flash 与 deepseek-v4-pro，官方对应版本为 V4.1-Flash-1214 和 V4-Pro-0813。按 [DeepSeek 公开价格](https://api-docs.deepseek.com/quick_start/pricing/)和上轮统一口径，高峰时段每百万输入与输出 token，Flash 分别按 0.30 与 1.20 美元、Pro 按 1.32 与 3.96 美元计算。缓存命中输入则分别为 0.006 和 0.044 美元。表中只对复核环节另算扣除缓存命中的估价。

| 环节 | 输入 token 数 | 输出 token 数 | 缓存命中输入 | 统一估算美元 | 考虑缓存后的估算美元 |
| --- | --- | --- | --- | --- | --- |
| 初稿及前置流程 | 251340 | 23275 | 未提供 | 0.10333 | — |
| Flash 复核 | 124799 | 9876 | 31360 | 0.04929 | 0.04007 |
| Pro 复核 | 108723 | 11771 | 36992 | 0.19013 | 0.14293 |

Flash 发起 110 次复核请求，110 次返回的模型名与预期一致。用量统计完整。

Pro 发起 93 次复核请求，92 次返回的模型名与预期一致。第 44 题首次复核用时 7.01 秒，超过预算，未收到返回的模型名及用量。该题按用户能看到的初稿计分，计入等待时间，费用列只含初稿。上表 Pro 未标出问题且未改的 21 题中，含这一次超时。

单独看两组都返回完整用量的 69 题，初稿、Flash 和 Pro 分别严格正确 33、37、33 题，中位耗时分别为 2.708、3.899、5.600 秒，估算费用分别为 0.10128、0.14935、0.29140 美元。排除超时题后，准确题数差不变。

同一初稿只生成一次，本次实验合计约 0.34275 美元。已返回的重试用量全部计入。初稿缺少分项缓存统计，未返回用量的请求无法折算，实际扣费以账单为准。

- 原题顺序沿用[前 50 题](../agent/knowledge/baseline.tsv)和[追加的 20 题](../agent/knowledge/review-holdout.tsv)。每行由编号 b1 至 b70、制表符、问题、换行组成，SHA-256 为 `08622678455f0a8bed1f0d4e47d295f71db85401b29d1650835790ecc647deeb`。整批经 LangGraph 三路检索。回答和复核均不读取题号、[评分规则](../agent/knowledge/review-criteria.tsv)或参考答案。
- 评测使用测试站应用包、部署后的助手、测试账号绑定的模型权限与只读测试库，逐题独立。首次复核同一份问题、初稿、资料、候选、提示和调用参数，按序列化后的 SHA-256 比较，除模型名外 70/70 一致。每题两组串行执行，固定种子 1812 打乱模型次序，双方各先执行 35 题。复核不带工具。
- 每组各有 7 秒复核预算，单次最多输出 900 个 token，最多一次局部重试。重试根据本组首轮结果，仅取原有资料子集，不共享另一组的建议。为比较全部题目，隔离评测进程也复核了原策略跳过的回答，初稿提示和检索深度未变。
- Java 端请求耗时减去整段独立对照时间作为初稿基线，再分别加回两次复核各自的实测用时。不含另一组耗时和题间暂停，包含首题启动开销。P95 取升序第 67 项。这里只统计完整回答时间，没有测首字延迟。
- 评分前在服务器遮蔽账号、联系方式、链接等并移除引文编号，按十题一批打乱题序和版本顺序，去重后共判读 85 份。记录打分后才恢复版本对应关系。主结论、必要限定和所有主动补充都正确才算严格通过，仅改引文标号或重复说明不改变事实分。单一评估者盲评，没有做独立双评，边界题可能存在分歧。
- 未导出原始笔记或密钥，未写入聊天记录或笔记。核对后已清理临时问答及映射，仅提交逐题判定、用量和耗时等结果。

## 70 题逐题结果

各列均按初稿、Flash、Pro 排列。秒数和美元均包含初稿。每题列出检索到的前两项公开资料，便于查阅，候选资料的存在不代表能够证明整段回答。

| 题号 | 主题 | 初稿 | Flash | Pro | 秒数（初 / F / P） | 美元（初 / F / P） | 判读理由 | 复核资料示例 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 缓存穿透 | 正确 | 正确 | 正确 | 15.92 / 19.04 / 17.55 | 0.00127 / 0.00201 / 0.00344 | 两种阻止无效回源的办法都可用，提到了空缓存的成本和过滤器的误判。 | [Redis 布隆过滤器](https://redis.io/docs/latest/develop/data-types/probabilistic/bloom-filter/) |
| 2 | 缓存雪崩 | 部分 | 部分 | 部分 | 4.58 / 10.12 / 9.16 | 0.00131 / 0.00208 / 0.00531 | 集中失效可能形成雪崩，把全部请求必然转到数据库说得过满。 | [缓存回源与降载](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/) |
| 3 | 缓存击穿 | 正确 | 正确 | 正确 | 7.18 / 8.52 / 8.54 | 0.00138 / 0.00207 / 0.00324 | 同时交代互斥回源、旧值应对及逻辑过期时的异步重建，必要步骤都在。 | [缓存回源与降载](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/) |
| 4 | 分布式锁 | 正确 | 正确 | 正确 | 3.33 / 4.67 / 5.08 | 0.00133 / 0.00220 / 0.00326 | 基于同一任务键实现跨实例互斥，并说明锁应覆盖整个执行周期及提前过期的风险。 | [Redis 锁](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)、[Redis SET 过期与覆盖](https://redis.io/docs/latest/commands/set/) |
| 5 | 跳表 | 部分 | 部分 | 部分 | 3.75 / 5.77 / 7.69 | 0.00151 / 0.00276 / 0.00561 | 跳表和范围遍历基本正确。两版均把条目少或成员短写成紧凑编码的充分条件，补充共同约束也未消除矛盾。 | [Redis 紧凑编码](https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/memory-optimization/)、[Redis ZRANGE](https://redis.io/docs/latest/commands/zrange/) |
| 6 | 持久化 | 正确 | 正确 | 正确 | 3.28 / 4.25 / 4.78 | 0.00153 / 0.00238 / 0.00380 | 快照和日志重放的区别、同时启用时的优先级与落盘限制正确。有一版重复了最后一个要点。 | [Redis 持久化](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)、[Redis 7+ AOF](https://redis.io/docs/latest/management/persistence/) |
| 7 | 幻读 | 部分 | 部分 | 部分 | 4.27 / 6.05 / 7.97 | 0.00202 / 0.00312 / 0.00674 | 快照读说明正确，涉及当前读时没区分连续锁定范围与先快照后锁定的情形。 | [MySQL 8.4 一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html)、[InnoDB 8.4 隔离](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) |
| 8 | 脏读 | 正确 | 正确 | 正确 | 3.41 / 3.90 / 7.40 | 0.00171 / 0.00222 / 0.00624 | 说明读到未提交变更的回滚风险，并区分常用事务隔离级别。 | [InnoDB 未提交读](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) |
| 9 | 间隙锁 | 正确 | 正确 | 正确 | 3.81 / 4.20 / 4.95 | 0.00130 / 0.00169 / 0.00305 | 限定在 InnoDB 可重复读和扫描范围的锁定操作，区分普通快照读。 | [MySQL 8.4 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locks-set.html)、[InnoDB 8.4 隔离](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) |
| 10 | 乐观锁 | 部分 | 部分 | 部分 | 3.29 / 4.89 / 4.89 | 0.00157 / 0.00240 / 0.00377 | 版本条件与重试方向正确，但更新零行也可能是目标记录已不存在。 | [DynamoDB 乐观锁](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/BestPractices_OptimisticLocking.html) |
| 11 | 最左前缀 | 部分 | 部分 | 部分 | 4.96 / 6.62 / 10.38 | 0.00198 / 0.00335 / 0.00765 | 最左前缀原理成立，遗漏跳跃扫描等例外，范围条件右边的列也并非一概不能参与边界定位。 | [MySQL 复合索引](https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html)、[MySQL 8.4 范围优化](https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html) |
| 12 | 覆盖索引 | 正确 | 正确 | 正确 | 2.58 / 4.23 / 7.80 | 0.00136 / 0.00220 / 0.00549 | 说明了通过同一索引覆盖过滤列和返回列，以及多列查询回表的原因。 | [MySQL 索引覆盖](https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html)、[MySQL 8.4 范围优化](https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html) |
| 13 | 聚簇索引 | 正确 | 正确 | 正确 | 3.33 / 3.77 / 4.90 | 0.00139 / 0.00186 / 0.00345 | 说明聚簇索引叶子保存行数据，以及何时生成隐藏行标识。 | [InnoDB 索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html)、[InnoDB 8.4 聚簇键](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) |
| 14 | B+树 | 部分 | 部分 | 部分 | 2.76 / 4.26 / 4.56 | 0.00173 / 0.00263 / 0.00399 | 范围扫描过程正确，非叶节点还要保存分隔键，不能说仅含指针。 | [PostgreSQL B 树页](https://www.postgresql.org/docs/current/btree.html) |
| 15 | 索引失效 | 部分 | 部分 | 部分 | 3.74 / 5.37 / 6.62 | 0.00181 / 0.00277 / 0.00585 | 丢失常规索引定位能力不等于只能全表扫描，隐式转换也不能一概而论。 | [MySQL 访问路径成本](https://dev.mysql.com/doc/refman/8.4/en/table-scan-avoidance.html)、[MySQL 8.4 类型转换](https://dev.mysql.com/doc/refman/8.4/en/type-conversion.html) |
| 16 | 慢查询 | 部分 | 部分 | 部分 | 2.59 / 3.73 / 4.20 | 0.00136 / 0.00213 / 0.00330 | 基本慢日志配置正确，错把可配置的例外说成一定不记录。 | [MySQL 8.4 慢查询日志](https://dev.mysql.com/doc/refman/8.4/en/slow-query-log.html) |
| 17 | 读写分离 | 正确 | 正确 | 正确 | 2.97 / 4.25 / 4.59 | 0.00133 / 0.00209 / 0.00324 | 从库尚未应用对应写入时可能返回旧值，按异步复制下该笔修改判读。 | [MySQL 异步复制](https://dev.mysql.com/doc/refman/8.4/en/replication.html) |
| 18 | 分库分表 | 正确 | 正确 | 正确 | 3.76 / 5.03 / 5.48 | 0.00157 / 0.00246 / 0.00365 | 按列和按行的拆分、访问方式及跨分片开销都说清楚了。 | [Azure 数据分区](https://learn.microsoft.com/en-us/azure/architecture/best-practices/data-partitioning) |
| 19 | 死锁 | 部分 | 正确 | 部分 | 2.64 / 3.93 / 3.77 | 0.00139 / 0.00218 / 0.00325 | 加锁顺序、获取超时与诊断可用。未限定阻塞方式时，循环等待有可能被超时打破，不能断言永久阻塞。 | [Java 死锁](https://docs.oracle.com/javase/tutorial/essential/concurrency/deadlock.html)、[Java Lock](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/locks/Lock.html) |
| 20 | 线程池 | 正确 | 正确 | 正确 | 2.35 / 4.03 / 5.66 | 0.00143 / 0.00248 / 0.00560 | 在常规有界队列的线程池配置下说明了线程复用、提交顺序和空闲超时策略。 | [Java 21 线程池](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html)、[Java 21 ThreadPoolExecutor](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html) |
| 21 | ThreadLocal | 正确 | 正确 | 正确 | 2.57 / 3.14 / 3.66 | 0.00151 / 0.00185 / 0.00306 | 区分了参数、对象成员和同一线程独享的 ThreadLocal 值。 | [Java 21 ThreadLocal](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ThreadLocal.html) |
| 22 | 双亲委派 | 正确 | 正确 | 正确 | 2.27 / 2.80 / 3.46 | 0.00173 / 0.00228 / 0.00417 | 说明父级优先、类定义复用，并限定了定义加载器对类身份的影响。 | [Java ClassLoader](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ClassLoader.html)、[JVM 21 类加载](https://docs.oracle.com/javase/specs/jvms/se21/html/jvms-5.html) |
| 23 | 垃圾回收 | 部分 | 部分 | 部分 | 1.48 / 2.08 / 2.57 | 0.00118 / 0.00154 / 0.00280 | 可达性原理正确，后半段把不同堆分代、回收算法和收集范围固定对应，遗漏收集器差异。 | [Java 可达性](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ref/package-summary.html) |
| 24 | 多态 | 部分 | 部分 | 部分 | 2.13 / 3.39 / 5.48 | 0.00125 / 0.00195 / 0.00459 | 实例方法动态派发正确，但重写方法也能声明为 final，不能一概归为按父类引用静态解析。 | [Java 动态派发](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.12.4.4) |
| 25 | 泛型 | 正确 | 正确 | 正确 | 1.69 / 2.85 / 3.19 | 0.00146 / 0.00257 / 0.00388 | 问题限定集合元素类型约束，解释了编译期检查和擦除后的集合不按类型参数限制写入，未断言没有任何运行时类型转换。 | [Java 泛型检查](https://docs.oracle.com/javase/tutorial/java/generics/why.html)、[Java 泛型擦除](https://docs.oracle.com/javase/tutorial/java/generics/erasure.html) |
| 26 | 反射 | 部分 | 部分 | 部分 | 3.09 / 3.95 / 5.93 | 0.00174 / 0.00240 / 0.00654 | 补充模块限制有帮助，仍未区分公开方法和私有方法的查找，也把强制开放说成必要步骤。 | [Java Method 调用](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/reflect/Method.html)、[Java Class 方法查找](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Class.html) |
| 27 | 装箱 | 部分 | 部分 | 部分 | 2.02 / 2.53 / 3.94 | 0.00129 / 0.00172 / 0.00320 | 装箱正确，空引用是未赋值引用字段等的默认值，不能用于概括已装箱的值和局部变量。 | [Java 21 装箱](https://docs.oracle.com/javase/specs/jls/se21/html/jls-5.html#jls-5.1.7) |
| 28 | 序列化 | 部分 | 部分 | 部分 | 2.52 / 5.13 / 3.98 | 0.00150 / 0.00233 / 0.00311 | 序列化的常规步骤正确，遗漏默认序列化中实际写入的引用对象也必须可序列化。 | [Java 21 序列化](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/io/ObjectOutputStream.html) |
| 29 | 红黑树 | 部分 | 部分 | 部分 | 1.75 / 2.27 / 5.71 | 0.00116 / 0.00153 / 0.00431 | 普通 putVal 路径和表长限制正确，但说这是唯一可能触发树化的路径过宽，compute 等操作也可触发。 | [OpenJDK 21 HashMap](https://raw.githubusercontent.com/openjdk/jdk21u/master/src/java.base/share/classes/java/util/HashMap.java) |
| 30 | 依赖注入 | 部分 | 部分 | 部分 | 2.29 / 2.93 / 3.36 | 0.00165 / 0.00215 / 0.00384 | 容器和注入方向正确，限定符可以按 Bean 名称回退匹配，但其一般语义是缩小按类型筛选的候选范围。[Spring 限定符说明](https://docs.spring.io/spring-framework/reference/core/beans/annotation-config/autowired-qualifiers.html) | [Spring 依赖注入](https://docs.spring.io/spring-framework/reference/core/beans/dependencies/factory-collaborators.html) |
| 31 | 事务传播 | 正确 | 正确 | 正确 | 2.28 / 3.73 / 5.09 | 0.00149 / 0.00245 / 0.00556 | 两版都说明了经代理调用的三种常见传播方式及默认自调用对外层事务的影响。 | [Spring 事务传播](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html)、[Spring 代理](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html) |
| 32 | 幂等 | 部分 | 部分 | 部分 | 3.05 / 4.59 / 4.82 | 0.00174 / 0.00283 / 0.00431 | 有一版补到了处理中状态，但仍保留重复请求都直接返回首次结果的说法，另将并发风险写成必然重复。 | [Stripe 幂等请求](https://docs.stripe.com/api/idempotent_requests)、[AWS 幂等状态](https://docs.aws.amazon.com/powertools/python/latest/utilities/idempotency/) |
| 33 | 延迟队列 | 正确 | 正确 | 正确 | 2.62 / 3.85 / 6.21 | 0.00167 / 0.00290 / 0.00698 | 延迟消息、消费时重新检查订单状态及临界操作互斥方向可行，按订单的并发写入使用同一把锁理解。 | [RabbitMQ 到期投递](https://www.rabbitmq.com/docs/ttl)、[Redis 锁](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/) |
| 34 | 消息丢失 | 部分 | 部分 | 部分 | 2.82 / 3.59 / 4.32 | 0.00152 / 0.00205 / 0.00389 | 区分发布和消费确认，也指出未路由风险，却遗漏处理未路由、未确认等发送失败的办法。 | [RabbitMQ 可靠性](https://www.rabbitmq.com/docs/reliability)、[RabbitMQ 确认](https://www.rabbitmq.com/docs/confirms) |
| 35 | 限流 | 正确 | 正确 | 正确 | 2.65 / 3.61 / 4.04 | 0.00136 / 0.00183 / 0.00350 | 在入口控制速率，区分拒绝超额流量和异步排队削峰。 | [AWS API 限流](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html) |
| 36 | 熔断 | 部分 | 部分 | 部分 | 1.69 / 3.14 / 6.09 | 0.00124 / 0.00207 / 0.00672 | 描述阈值和半开恢复，但将熔断等同于必然返回兜底结果，后者取决于降级配置。 | [Azure 熔断策略](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker)、[Resilience4j 断路器](https://resilience4j.readme.io/docs/circuitbreaker) |
| 37 | 负载均衡 | 正确 | 正确 | 正确 | 2.21 / 2.64 / 5.41 | 0.00166 / 0.00214 / 0.00562 | 按采用注册中心和心跳管理的客户端负载均衡判读，说明实例发现、选取和实际调用。 | [NGINX 负载均衡](https://nginx.org/en/docs/http/load_balancing.html)、[Kubernetes 探测](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/) |
| 38 | 链路追踪 | 部分 | 正确 | 部分 | 2.15 / 2.67 / 5.62 | 0.00136 / 0.00184 / 0.00522 | 看时间线、嵌套调用与并发能区分实际瓶颈和等待下游的父调用。直接把跨度最长者当瓶颈会误判。 | [OpenTelemetry 链路](https://opentelemetry.io/docs/concepts/signals/traces/) |
| 39 | 健康检查 | 部分 | 部分 | 部分 | 3.04 / 4.30 / 7.01 | 0.00176 / 0.00269 / 0.00686 | 能区分进程存活与接收流量的能力，但心跳超时是否判宕机、剔除及是否主动探测都依赖配置。 | [Kubernetes 探测](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/) |
| 40 | 三次握手 | 正确 | 正确 | 正确 | 2.28 / 3.03 / 3.58 | 0.00119 / 0.00154 / 0.00261 | 常规三次握手的标志位和顺序正确，说明了同时打开。 | [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html) |
| 41 | 四次挥手 | 部分 | 部分 | 部分 | 3.13 / 4.69 / 4.83 | 0.00155 / 0.00198 / 0.00347 | 两个方向的关闭和确认顺序正确，缺少主动关闭端最终等待的说明。 | [RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html) |
| 42 | DNS | 正确 | 正确 | 正确 | 2.14 / 2.96 / 4.13 | 0.00121 / 0.00162 / 0.00309 | 给出了缓存、递归解析、逐级向权威服务器查询及结果缓存过程。 | [DNS RFC 1034](https://www.rfc-editor.org/rfc/rfc1034.html)、[缓存回源与降载](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/) |
| 43 | 跨域 | 部分 | 部分 | 部分 | 2.80 / 3.49 / 7.16 | 0.00151 / 0.00194 / 0.00498 | 说明了同源和响应读取限制，缺少预检失败时实际请求不会发送的边界。 | [浏览器 CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) |
| 44 | JWT | 部分 | 部分 | 部分 | 4.12 / 5.87 / 11.13 | 0.00206 / 0.00328 / 0.00206 | 一版补足了撤销检查，但两版都把不透明令牌的校验方式限定为 Redis，另一版还否认提前撤销。 | [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html)、[OWASP JWT](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html) |
| 45 | 滑动窗口 | 部分 | 部分 | 部分 | 3.91 / 6.16 / 6.28 | 0.00206 / 0.00288 / 0.00404 | 只给出了约束失效时收缩的窗口规则，求最短达标区间时应在达标后尝试缩小。 | [USACO 滑动窗口](https://usaco.guide/silver/two-pointers) |
| 46 | 二分查找 | 部分 | 部分 | 部分 | 2.05 / 3.27 / 4.47 | 0.00114 / 0.00153 / 0.00293 | 比较后选择的方向只适用于升序，未说明降序时要反过来。 | [二分查找](https://cp-algorithms.com/num_methods/binary_search.html) |
| 47 | 动态规划 | 正确 | 正确 | 正确 | 3.23 / 4.67 / 6.52 | 0.00154 / 0.00219 / 0.00341 | 子问题的状态、查表复用和有限依赖下的空间优化均正确。 | [动态规划](https://cp-algorithms.com/dynamic_programming/intro-to-dp.html) |
| 48 | 交叉验证 | 正确 | 正确 | 正确 | 4.67 / 5.55 / 6.95 | 0.00199 / 0.00257 / 0.00455 | 说明了划分、轮流验证、汇总指标和训练成本。 | [scikit-learn KFold](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.KFold.html)、[scikit-learn 数据泄漏](https://scikit-learn.org/stable/common_pitfalls.html) |
| 49 | 混淆矩阵 | 部分 | 部分 | 部分 | 2.81 / 3.73 / 5.60 | 0.00134 / 0.00186 / 0.00371 | 误判计数思路正确，但逐折统计不代表每折只有一个样本，召回率的分母说明也不准确。 | [scikit-learn confusion_matrix](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.confusion_matrix.html) |
| 50 | 多智能体 | 正确 | 正确 | 正确 | 2.71 / 3.52 / 6.14 | 0.00137 / 0.00179 / 0.00313 | 给出了按意图分派、专家使用独立工具和单个专家交付结果的协作方式。 | [LangChain 多智能体](https://docs.langchain.com/oss/python/langchain/multi-agent) |
| 51 | Redis 过期 | 正确 | 正确 | 正确 | 1.71 / 3.43 / 7.21 | 0.00105 / 0.00197 / 0.00309 | 区分到期与回收，覆盖访问触发的删除和后台主动抽查。 | [Redis 过期机制](https://redis.io/docs/latest/commands/expire/) |
| 52 | Redis 写入 | 正确 | 正确 | 正确 | 3.02 / 4.91 / 9.80 | 0.00122 / 0.00182 / 0.00270 | 默认覆盖时移除旧过期时间，保留选项与版本说明正确。 | [Redis SET 过期与覆盖](https://redis.io/docs/latest/commands/set/) |
| 53 | Redis 事务 | 正确 | 正确 | 正确 | 2.84 / 4.25 / 7.75 | 0.00139 / 0.00209 / 0.00321 | 对题设中的命令错误区分了入队和执行阶段，执行时报错不会回滚其他命令。 | [Redis 事务](https://redis.io/docs/latest/develop/using-commands/transactions/)、[Spring 声明式回滚](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html) |
| 54 | NULL 比较 | 部分 | 部分 | 部分 | 3.45 / 5.13 / 8.17 | 0.00161 / 0.00253 / 0.00413 | 三值逻辑正确，但筛空值混入了筛非空值的条件，且把 MySQL 特有的比较写进了通用行为。 | [MySQL NULL 比较](https://dev.mysql.com/doc/refman/8.4/en/working-with-null.html) |
| 55 | COUNT | 正确 | 正确 | 正确 | 1.57 / 2.30 / 6.06 | 0.00097 / 0.00134 / 0.00265 | 统计所有行与只计指定列非空行的差别和常量计数均正确。 | [MySQL COUNT](https://dev.mysql.com/doc/refman/8.4/en/aggregate-functions.html) |
| 56 | 外连接 | 正确 | 正确 | 正确 | 2.95 / 3.71 / 8.87 | 0.00136 / 0.00183 / 0.00347 | 解释了补空行如何被过滤以及将筛选条件移至连接条件的作用。 | [MySQL 外连接](https://dev.mysql.com/doc/refman/8.4/en/outer-join-simplification.html) |
| 57 | 唯一索引 | 部分 | 正确 | 部分 | 3.58 / 4.97 / 9.80 | 0.00256 / 0.00336 / 0.00628 | 两版插入结论都对。一版将空值唯一性规则混同于普通不等比较，另一版准确限定在可空唯一索引。 | [MySQL 可空唯一索引](https://dev.mysql.com/doc/refman/8.4/en/create-index.html)、[MySQL NULL 比较](https://dev.mysql.com/doc/refman/8.4/en/working-with-null.html) |
| 58 | Java 字符串 | 部分 | 部分 | 部分 | 2.93 / 5.37 / 8.57 | 0.00160 / 0.00280 / 0.00560 | 例子正确，但 Java 的引用身份不能直接定义为物理内存地址。 | [Java String.equals](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/String.html)、[Java 引用比较](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.21.3) |
| 59 | 可见性 | 部分 | 部分 | 部分 | 2.61 / 3.23 / 8.05 | 0.00135 / 0.00187 / 0.00631 | 说明可见性与复合操作的区别，但把交错执行可能导致丢失更新说成了确定结果。 | [Java 21 内存模型](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4.5)、[Java 原子计数](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html) |
| 60 | 集合键 | 部分 | 部分 | 部分 | 4.54 / 6.23 / 11.32 | 0.00163 / 0.00257 / 0.00646 | 相等与哈希碰撞的方向正确，违反约定可能导致查找失败或重复，后果并非每次都发生。 | [Java Object 契约](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Object.html)、[OpenJDK 21 HashMap](https://raw.githubusercontent.com/openjdk/jdk21u/master/src/java.base/share/classes/java/util/HashMap.java) |
| 61 | 固定长度列表 | 部分 | 正确 | 部分 | 2.69 / 3.58 / 5.21 | 0.00119 / 0.00157 / 0.00283 | 定长视图不允许改变长度，但移除不存在的对象可以直接返回失败。去掉无条件抛异常的说法后正确。 | [Java Arrays.asList](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Arrays.html) |
| 62 | 异常清理 | 正确 | 正确 | 正确 | 3.31 / 4.94 / 5.94 | 0.00163 / 0.00251 / 0.00374 | 按两次返回均执行判读，最终返回与原先返回值、异常被替换的说明正确。 | [Java 21 异常控制流](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.20.2) |
| 63 | Spring 单例 | 部分 | 部分 | 部分 | 2.11 / 4.00 / 4.71 | 0.00137 / 0.00218 / 0.00293 | 单例本身没有并发保证，有共享可变状态时也能通过正确同步保证安全。 | [Spring 单例作用域](https://docs.spring.io/spring-framework/reference/core/beans/factory-scopes.html) |
| 64 | 事务回滚 | 部分 | 部分 | 部分 | 2.27 / 3.49 / 7.10 | 0.00123 / 0.00194 / 0.00415 | 默认不触发回滚正确。一版去掉了保证提交的断言，但仍将指定 rollbackFor 说成唯一办法。 | [Spring 声明式回滚](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html)、[Spring 代理](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html) |
| 65 | HTTP 缓存 | 正确 | 正确 | 正确 | 2.13 / 3.20 / 4.69 | 0.00120 / 0.00160 / 0.00285 | 按不带参数的响应指令判读，分清了先验证再复用和禁止存储。 | [HTTP RFC 9111 响应指令](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2) |
| 66 | HTTP 条件请求 | 正确 | 正确 | 正确 | 2.20 / 3.72 / 4.71 | 0.00134 / 0.00197 / 0.00297 | 都限定有对应缓存及条件请求，正确解释了 304 没有正文和复用副本的关系。 | [HTTP 304](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5) |
| 67 | Cookie | 部分 | 部分 | 部分 | 2.63 / 4.63 / 6.90 | 0.00143 / 0.00241 / 0.00500 | 脚本读取和自动携带的区别正确，但 Cookie 发送不要求严格同源，还受域和 SameSite 等规则约束。 | [Cookie HttpOnly](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) |
| 68 | 队列顺序 | 正确 | 正确 | 正确 | 1.78 / 2.52 / 4.37 | 0.00113 / 0.00148 / 0.00270 | 栈和普通队列的取出次序及操作位置正确。 | [Java Deque](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Deque.html) |
| 69 | 排序稳定性 | 正确 | 正确 | 正确 | 1.58 / 2.34 / 3.82 | 0.00120 / 0.00158 / 0.00294 | 明确比较键相同的元素保持相对顺序，例子正确。 | [Python 稳定排序](https://docs.python.org/3/howto/sorting.html) |
| 70 | 模型评估 | 部分 | 部分 | 部分 | 2.35 / 2.93 / 4.88 | 0.00138 / 0.00183 / 0.00338 | 数据泄漏及分折拟合步骤正确，但使用全量均值并不一定导致结果偏乐观。 | [scikit-learn 数据泄漏](https://scikit-learn.org/stable/common_pitfalls.html)、[scikit-learn KFold](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.KFold.html) |
