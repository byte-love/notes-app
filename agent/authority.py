"""Public documentation extracts for generation and review. Local matching only."""
from collections import Counter
import math
import re
import unicodedata

# Topic, scope, independently paraphrased constraint, traceable public source.
SOURCES = (
    (r"\bagent\s*skills?\b|\bskill\.md\b|(?:大模型|智能体|提示词|\bai\b|\bllm\b).{0,12}\bskills?\b|\bskills?\b.{0,12}(?:提示词|智能体|大模型)",
     "Agent Skills 开放规范",
     "采用该规范的技能以 SKILL.md 为核心，可附脚本、参考资料或模板。智能体启动时通常已加载名称和简介，尚未启用技能也会占用少量上下文。选中技能后才加载完整任务指令，其他资源按需读取。任务可能依赖外部服务、权限或运行环境。口语泛称的技能没有统一格式，不推测各含义的使用人数。",
     "https://agentskills.io/specification"),
    (r"zset|有序集合|listpack|ziplist", "Redis 紧凑编码",
     "有序集合的紧凑编码受条目数、成员长度和配置共同约束，具体编码依版本。",
     "https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/memory-optimization/"),
    (r"一致性读|可重复读|幻读|快照读|隔离级别|重复查询", "MySQL 8.4 一致性读",
     "同一事务重复查询，因其他事务插入并提交而多出匹配行，是幻读的一种表现。InnoDB 的读已提交（RC）与可重复读（RR）不同。RC 每次一致性读取新快照，可看到中间提交的行。RR 通常沿用首个快照，自己的改动可见。锁定读与 DML 另论。",
     "https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html"),
    (r"间隙锁|临键锁|next.key|锁定读|范围插入|幻读", "MySQL 8.4 锁",
     "InnoDB 可重复读（RR）下，范围锁定读、更新或删除通常通过间隙锁或临键锁阻止向扫描的索引区间插入。完整唯一键等值命中通常只锁记录，范围或未命中不能照搬。普通快照读本身不阻止插入。",
     "https://dev.mysql.com/doc/refman/8.4/en/innodb-locks-set.html"),
    (r"联合索引|组合索引|最左前缀|跳跃扫描|skip scan", "MySQL 8.4 范围优化",
     "常规范围定位依赖有序前缀。特定覆盖查询可用跳跃扫描，缺失前缀不等于绝对不能利用索引。",
     "https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html"),
    (r"全表扫描|隐式转换|索引失效", "MySQL 8.4 类型转换",
     "字符串列和数值比较可使该字符串索引无法做快速定位，不能泛化到所有类型转换。",
     "https://dev.mysql.com/doc/refman/8.4/en/type-conversion.html"),
    (r"慢查询|慢日志|慢sql|耗时.{0,6}sql|slow.query", "MySQL 8.4 慢查询日志",
     "定位慢 SQL 可开启慢查询日志，核对 log_output 输出目标，按耗时和检查行数筛查语句。通常要达到 long_query_time 时间阈值和 min_examined_row_limit 行数门槛。还可配置记录未用索引查找行的查询，文件日志可用 mysqldumpslow 汇总。",
     "https://dev.mysql.com/doc/refman/8.4/en/slow-query-log.html"),
    (r"线程池|ThreadPoolExecutor|工作线程", "Java 21 ThreadPoolExecutor",
     "ThreadPoolExecutor 将任务交给工作线程，线程完成任务后可继续从队列取任务，复用线程以减少创建开销。通常少于核心数先建线程，否则先尝试入队，入队失败再尝试扩充到上限，饱和或已关闭时按策略拒绝。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html"),
    (r"类加载器|双亲委派|classloader", "JVM 21 类加载",
     "类身份由二进制名和定义它的加载器共同决定，委派可复用定义，不能保证全局无重名类。",
     "https://docs.oracle.com/javase/specs/jvms/se21/html/jvms-5.html"),
    (r"泛型|类型擦除|类型参数", "Java 泛型擦除",
     "类型参数擦除为上界或 Object，可插入转换和桥接方法。约束主要在编译期，勿推断所有泛型信息都消失。",
     "https://docs.oracle.com/javase/tutorial/java/generics/erasure.html"),
    (r"hashmap|树化", "OpenJDK 21 HashMap",
     "OpenJDK 21 HashMap 的桶可从链表转成红黑树。普通 putVal 向已有八个节点的链追加新节点才尝试树化，表长小于 64 时先扩容。不要推广到覆盖旧值或所有写入路径。",
     "https://raw.githubusercontent.com/openjdk/jdk21u/master/src/java.base/share/classes/java/util/HashMap.java"),
    (r"事务传播|传播行为|required_new|requires_new|事务方法", "Spring 事务传播",
     "事务拦截生效时，REQUIRED 加入当前事务或新建。REQUIRES_NEW 开启独立物理事务，外层回滚不会撤销已提交的内层事务。NESTED 依赖保存点支持。",
     "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html"),
    (r"rabbitmq|消费者确认|可靠.{0,6}消费者|发布确认|publisher confirm", "RabbitMQ 确认",
     "发布确认和消费确认相互独立，前者不证明消费者已处理。未路由到队列也可能收到发布确认，发布时可设 mandatory 并处理 basic.return 检测退回。重试须防重复处理。",
     "https://www.rabbitmq.com/docs/confirms"),
    (r"jwt|令牌撤销", "OWASP JWT",
     "令牌未过期也可能已撤销，需按业务检查撤销状态，不能仅凭签名断定会话有效。",
     "https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html"),
    (r"k.?fold|交叉验证|折验证", "scikit-learn KFold",
     "KFold 把样本分为若干折，每折轮流用于验证，其余用于训练，可汇总各折得分并报告平均值。默认不打乱，设 shuffle=True 可在分折前打乱。折大小可差一个样本，不保证分层。",
     "https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.KFold.html"),
    (r"混淆矩阵|confusion.matrix", "scikit-learn confusion_matrix",
     "混淆矩阵默认按真实类别为行、预测类别为列统计样本数。对角线统计预测正确的样本，非对角线显示各类之间的误分。可指定标签顺序或归一化，其他工具的轴约定可能不同。",
     "https://scikit-learn.org/stable/modules/generated/sklearn.metrics.confusion_matrix.html"),
    (r"jwt|令牌校验|签名验证", "RFC 8725",
     "验证签名型 JWT 时须限定算法、验签并核对可信签发者、目标受众等声明。按业务要求检查有效期，若有 exp 须校验过期时间。支持提前撤销时还须核对撤销状态，未过期不代表会话仍有效。",
     "https://www.rfc-editor.org/rfc/rfc8725.html"),
    (r"tcp|三次握手|四次挥手", "RFC 9293",
     "TCP 常规三次握手用 SYN、SYN+ACK、ACK 同步双方初始序号。正常关闭时双方各发 FIN 结束本方向发送，对方用 ACK 确认。可半关闭，ACK 与 FIN 可合发，不一定分四个报文。主动关闭方通常进入 TIME-WAIT 等待 2MSL，可重发最后的 ACK。同时打开、同时关闭和复位要分开看。",
     "https://www.rfc-editor.org/rfc/rfc9293.html"),
    (r"事务传播|事务方法|事务失效|@transactional", "Spring 代理",
     "默认代理模式需调用经过代理，同对象内部直接调用不会再次触发事务拦截，原有事务可能仍然有效。",
     "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html"),
    (r"redis.{0,10}(?:持久化|重启|恢复)|\b(?:rdb|aof)\b", "Redis 持久化",
     "Redis 的 RDB 保存时点快照，AOF 记录写操作。重启时可加载快照或重放日志重建数据，两种持久化同时启用时优先用 AOF。能恢复到何时取决于落盘和文件状态。",
     "https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/"),
    (r"threadlocal|线程局部", "Java 21 ThreadLocal",
     "同一 ThreadLocal 在不同线程有各自的值，remove 只清除当前线程对应的值。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ThreadLocal.html"),
)


def references(text):
    # Never rank the first answer against history, private excerpts or a draft.
    return review_references(text, "")[:3]


def guidance(rows):
    """Render complete, bounded catalogue entries. Never interpolate user material here."""
    if not rows:
        return ""
    return (
        "\n【本地公开资料】仅限标题所指的技术和版本，没有笔记编号，未实时联网。"
        "先排除不适用的资料。按所问逐项找直接依据，连同适用条件、例外一起读。"
        "先给结论，再解释必要机制和边界。不要把‘可以’写成‘只能’，也不要从‘默认不触发’推出相反结果必然发生。"
        "不把举例当保证，不从相邻主题推断额外细节。资料不足的部分说清不确定性，不猜具体值或唯一做法。"
        "不输出核对过程或内部标记。\n" + "\n".join(rows)
    )


REVIEW_SOURCES = (
    (r"分布式锁|锁租约|锁过期|锁续期", "Redis 锁",
     "分布式锁的互斥只在锁有效期内成立，任务超时要安全续期或停止。每次加锁用唯一持有者标识。释放时原子比较标识并仅在相同时删除，过期后直接 DEL 可能误删新持有者的锁。单凭加锁不能保证恰好执行一次。",
     "https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/"),
    (r"回表|覆盖索引|二级索引|聚[集簇]索引", "MySQL 索引覆盖",
     "覆盖索引需要包含查询所需的全部列，包括过滤条件和返回列。覆盖时可直接从索引取值。",
     "https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html"),
    (r"二级索引|聚[集簇]索引|主键索引", "InnoDB 索引",
     "InnoDB 通常以主键作为聚簇索引，叶子页保存行数据。二级索引记录包含二级索引列和对应的主键列，可据此回到聚簇索引找行。",
     "https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html"),
    (r"线程池|核心线程|工作线程", "Java 21 线程池",
     "默认仅非核心线程会因空闲超过 keepAliveTime 退出。启用 allowCoreThreadTimeOut 时，空闲时间上限必须大于零，核心线程也可超时退出。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html"),
    (r"反射|setAccessible|getDeclaredMethod|私有方法", "Java 21 反射",
     "调用者已有权限时不需要强制开放访问。跨模块访问私有成员受模块开放限制，setAccessible 可能失败。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/reflect/AccessibleObject.html"),
    (r"Serializable|ObjectOutputStream|Java.{0,10}序列化|transient", "Java 21 序列化",
     "Java 原生序列化可用 ObjectOutputStream 的 writeObject 把对象图写成字节流。默认写入的引用对象也要可序列化，共享引用只保留对象身份，不能豁免此限制。可用 transient 排除字段或自定义序列化。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/io/ObjectOutputStream.html"),
    (r"熔断|CircuitBreaker", "Resilience4j 断路器",
     "打开时拒绝调用，冷却后半开试探。兜底返回值是可选的降级策略。",
     "https://resilience4j.readme.io/docs/circuitbreaker"),
    (r"心跳|健康检查|就绪探测|readiness", "Kubernetes 探测",
     "健康检查要区分存活和就绪。就绪探针检查实例能否接收流量，失败时通常停止向它分发新请求。存活探针用于判断容器是否需要重启，达到失败阈值后按重启策略处理。存活不代表业务已就绪。",
     "https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/"),
    (r"跨域|同源策略|\bCORS\b", "浏览器 CORS",
     "浏览器同源策略限制脚本读取跨源响应，服务器可用 CORS 响应头授权。简单请求可能已发出但脚本无法读取响应。跨源 PUT 等需要预检，通常先发 OPTIONS，预检失败则不发实际请求。",
     "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS"),
)


# Historical group names keep the source identifiers stable for offline reports.
CHECK_ONLY = (
    (r"\baof\b|appendonly|持久化.{0,8}文件", "Redis 7+ AOF",
     "Redis 7 起 AOF 可由基础文件和多份增量文件组成，清单记录当前使用的文件。文件名和存放目录取决于配置。",
     "https://redis.io/docs/latest/management/persistence/"),
    (r"redis.{0,14}(?:事务|回滚)|\bmulti\b|\bexec\b", "Redis 事务",
     "Redis 事务不支持回滚。入队阶段的错误可导致 EXEC 拒绝执行整个事务。执行阶段单条命令出错，其余已入队的命令仍会继续执行。",
     "https://redis.io/docs/latest/develop/using-commands/transactions/"),
    (r"redis.{0,12}(?:过期|ttl|expire)|过期键|过期删除", "Redis 过期机制",
     "过期键可在访问时被动删除，也会由后台主动抽样检查。过期时刻与实际删除时刻可能不同。",
     "https://redis.io/docs/latest/commands/expire/"),
    (r"一致性读|快照读|锁定读|当前读|范围锁|隔离级别|幻读", "InnoDB 8.4 隔离",
     "可重复读下锁定读使用较新的状态，可能看到同一事务先前快照中没有的记录。先做普通查询不等于已对该范围加锁。",
     "https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html"),
    (r"聚[集簇]索引|InnoDB.{0,10}主键|隐藏主键", "InnoDB 8.4 聚簇键",
     "优先用主键，没有主键时使用第一个所有列都非空的唯一索引。两者都没有时才生成隐藏聚簇索引。",
     "https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html"),
    (r"自动装箱|拆箱|包装类型|boxing|IntegerCache", "Java 21 装箱",
     "装箱把基本类型的值转成对应包装类型的引用，如 int 转为 Integer。值在 -128 到 127 的 int 常量表达式重复装箱保证得到相同引用，不要笼统依赖包装对象身份。对 null 拆箱会抛出 NullPointerException。",
     "https://docs.oracle.com/javase/specs/jls/se21/html/jls-5.html#jls-5.1.7"),
    (r"\bvolatile\b|可见性|内存屏障", "Java 21 内存模型",
     "对 volatile 变量的写入先行发生于后续对它的读取。自增包含读、改、写多个步骤，volatile 保证可见性和相应的有序性，不能保证整个自增操作原子执行。并发计数可用锁或 AtomicInteger。",
     "https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4.5"),
    (r"自增|增量操作|[a-z]\+\+", "Java 21 自增",
     "后缀自增涉及读取原值、加一和写回，表达式的值为修改前的值。",
     "https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.14.2"),
    (r"\bfinally\b", "Java 21 异常控制流",
     "若 finally 正常完成，原有返回或异常继续传递。若 finally 自身通过 return 或抛异常退出，它会取代先前的返回或异常。",
     "https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.20.2"),
    (r"事务.{0,8}回滚|受检异常|rollbackFor|transactional", "Spring 声明式回滚",
     "Spring 默认对传播出事务方法的 RuntimeException 和 Error 回滚，受检异常默认不触发回滚，不能据此保证最终提交。可按异常类型或名称模式配置回滚规则，rollbackFor 是其中一种方式。",
     "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html"),
    (r"rabbitmq|消息.{0,10}(?:可靠|丢失|投递|确认)|消费者确认|发布确认", "RabbitMQ 可靠性",
     "需要跨重启保留消息时应使用持久化队列和持久化消息。处理完成后再确认，未收到确认的消息重发可能重复，消费者需处理重复投递。",
     "https://www.rabbitmq.com/docs/reliability"),
    (r"no-cache|no-store|cache-control|http.{0,4}缓存", "HTTP RFC 9111 响应指令",
     "不带参数的 no-cache 允许存储，复用前须验证成功。no-store 禁止缓存保存本次请求和响应，并不负责清除之前存储的副本。",
     "https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2"),
)


# Topic patterns are independent of the test bank.
REVIEW_GUIDES = (
    (r"缓存穿透|缓存击穿|缓存雪崩|负缓存|回源|热[点门].{0,8}(?:键|缓存)|缓存.{0,15}(?:并发|过期|失效|不存在)|cache[ -]?(?:miss|stampede)|请求合并", "缓存回源与降载",
     "缓存大量失效或不可用时，回源流量可能压垮后端。热点键失效后可合并并发请求，只让一个请求加载，其余等待。不存在的结果可短暂缓存，注意区分无数据与后端故障。",
     "https://aws.amazon.com/builders-library/caching-challenges-and-strategies/"),
    (r"布隆|bloom.?filter|缓存穿透|不存在.{0,16}(?:缓存|数据库)", "Redis 布隆过滤器",
     "布隆过滤器可以排除确定不存在的成员。阳性可能误报，仍须查权威数据源确认是否存在。用于挡住无效查询时要保证有效键已加入过滤器。",
     "https://redis.io/docs/latest/develop/data-types/probabilistic/bloom-filter/"),
    (r"keepttl|setex|setnx|(?:redis|ttl|过期).{0,18}\bset\b|\bset\b.{0,16}(?:过期|覆盖|ttl|有效期)|覆盖.{0,12}过期", "Redis SET 过期与覆盖",
     "普通 SET 成功覆盖会清除旧过期时间。可设新过期时间，Redis 6 起可用 KEEPTTL 保留原期限。NX 仅在键不存在时写入，因键已存在而失败时，旧值和过期时间不变，原 TTL 仍继续倒计时。",
     "https://redis.io/docs/latest/commands/set/"),
    (r"有序集合|zset|zrange|zrevrange|按分值", "Redis ZRANGE",
     "有序集合按分值排序，同分按成员字节的字典序排列。ZRANGE 可取排名或分值区间。LIMIT 使用很大的偏移量时也会增加遍历开销。",
     "https://redis.io/docs/latest/commands/zrange/"),
    (r"is\s+(?:not\s+)?null|[=<>]\s*null|(?:比较|等号|判空).{0,10}null|null.{0,10}(?:比较|等号|空值)|空值判断", "MySQL NULL 比较",
     "用等号或不等号与 NULL 做普通比较得到未知，WHERE 只保留结果为真的行。判断空值用 IS NULL，空字符串不等于 NULL。",
     "https://dev.mysql.com/doc/refman/8.4/en/working-with-null.html"),
    (r"count\s*\(|count.{0,8}(?:空值|null)|行数.{0,8}(?:列|统计)", "MySQL COUNT",
     "COUNT(*) 统计结果集所有行，包括含 NULL 的行。COUNT(表达式) 只计表达式结果非 NULL 的行，COUNT(DISTINCT 表达式) 还要去重。",
     "https://dev.mysql.com/doc/refman/8.4/en/aggregate-functions.html"),
    (r"left\s+(?:outer\s+)?join|右表.{0,18}(?:where|空值|条件)|外连接|左连接|左联(?:接|结)|空值拒绝", "MySQL 外连接",
     "左连接未匹配的行用 NULL 补右表列。在 WHERE 中要求右表列等于一个非空常量会排除这些行。只想限制匹配又保留左行，可把该条件放在 ON 中。",
     "https://dev.mysql.com/doc/refman/8.4/en/outer-join-simplification.html"),
    (r"唯一(?:键|索引|约束).{0,18}(?:空|null)|(?:可空|null).{0,18}(?:unique|唯一)|unique.{0,12}null", "MySQL 可空唯一索引",
     "在 InnoDB 中，可空列的唯一索引允许多个 NULL。NOT NULL、主键和其他约束仍可能阻止插入。",
     "https://dev.mysql.com/doc/refman/8.4/en/create-index.html"),
    (r"脏读|未提交读|读未提交|没有提交|尚未提交|read[ _-]uncommitted", "InnoDB 未提交读",
     "读未提交可能读到其他事务尚未提交的改动，若对方回滚，读到的值就未曾提交。InnoDB 的读已提交避免这种脏读。",
     "https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html"),
    (r"主从(?:同步|复制)|异步复制|主库.{0,20}(?:从库|副本)|从库.{0,10}(?:同步|延迟|读取)|复制延迟|读写分离", "MySQL 异步复制",
     "异步复制时副本独立拉取并应用变更，主库提交后从库可能暂时返回旧值。写后需要立即读到结果时可读主库。",
     "https://dev.mysql.com/doc/refman/8.4/en/replication.html"),
    (r"分库|分表|垂直拆分|水平拆分|分片键|数据分片|分区键|sharding|单表.{0,12}(?:拆分|存储)", "Azure 数据分区",
     "水平分区按分片键将不同行路由到不同分区，垂直分区把不同列组分开存放。选择分区键要顾及数据倾斜、访问模式与跨分区查询。",
     "https://learn.microsoft.com/en-us/azure/architecture/best-practices/data-partitioning"),
    (r"全表扫描|选择性|区分度|回表成本|优化器.{0,12}索引|索引失效", "MySQL 访问路径成本",
     "优化器会比较访问成本。表小、条件命中行数多或索引选择性低时，全表扫描可能比走索引更便宜。可用 EXPLAIN 查看实际选择的计划。",
     "https://dev.mysql.com/doc/refman/8.4/en/table-scan-avoidance.html"),
    (r"组合索引|联合索引|复合索引|最左(?:列|匹配|前缀)|多列索引", "MySQL 复合索引",
     "联合索引按列的先后顺序组织组合键。常规查找可用首列或连续最左前缀。跳过前列时，后列的值可能分散在多个区间。",
     "https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html"),
    (r"b\s*\+?\s*(?:树|tree)|索引.{0,12}范围扫描|叶子(?:页|节点).{0,10}(?:链|顺序)", "PostgreSQL B 树页",
     "B 树索引的内部页指向下一层，叶子页中的键有序排列。PostgreSQL 同层页面双向链接，定位范围起点后可沿相邻叶子页顺序扫描，直到越过范围边界。",
     "https://www.postgresql.org/docs/current/btree.html"),
    (r"乐观锁|版本号.{0,12}(?:更新|并发|冲突)|optimistic.?lock|条件写入", "DynamoDB 乐观锁",
     "乐观锁先读取版本号，写入时将版本匹配作为原子更新条件，成功时递增版本。版本不符表示冲突，可重新读取再决定重试或返回冲突。",
     "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/BestPractices_OptimisticLocking.html"),
    (r"死锁|deadlock|循环等待|互相等|相互等待|锁顺序", "Java 死锁",
     "线程各自持有对方所需资源并形成循环等待时，可能发生死锁，普通等待不一定是死锁。可用 tryLock 尝试获取所需锁，失败就释放本次已获取的锁，再决定是否重试。超时不会替线程解锁。",
     "https://docs.oracle.com/javase/tutorial/essential/concurrency/deadlock.html"),
    (r"trylock|限时(?:加锁|获取)|超时获取锁|java.{0,12}死锁", "Java Lock",
     "tryLock 可尝试限时获取锁，失败后应释放已获得的相关锁再决定是否重试。只有成功获取的锁才应在 finally 中释放。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/locks/Lock.html"),
    (r"垃圾回收|垃圾收集|可达性|gc.?roots?|不可达|强引用|弱引用|jvm.{0,12}(?:对象|回收)", "Java 可达性",
     "强可达的对象不会被当作垃圾回收。没有来自存活线程等根的可达路径时，循环引用本身不能让对象存活。具备回收条件不代表立即释放内存。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ref/package-summary.html"),
    (r"动态(?:派发|绑定|分派)|多态|重写.{0,8}方法|父类.{0,15}子类|override", "Java 动态派发",
     "可重写实例方法的重载签名在编译期确定，调用时从实际运行时类型查找重写实现。静态方法不按这种方式动态分派。",
     "https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.12.4.4"),
    (r"双亲委派|父加载器|类加载器|classloader", "Java ClassLoader",
     "ClassLoader 默认先检查是否已经加载，再委托父加载器，父方未找到时再调用 findClass。子类可以改写委派策略。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ClassLoader.html"),
    (r"泛型|类型参数|类型擦除|编译.{0,12}(?:元素|类型)|generics?", "Java 泛型检查",
     "泛型在编译阶段检查类型，减少显式强制转换。使用原始类型或未经检查的转换仍可能绕过部分检查。",
     "https://docs.oracle.com/javase/tutorial/java/generics/why.html"),
    (r"反射|class\.forname|get(?:declared)?method|类名.{0,12}方法", "Java Class 方法查找",
     "可用 Class.forName 取得 Class。getMethod 查找公开方法，含继承的方法。getDeclaredMethod 查找本类声明的方法，不含继承方法。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Class.html"),
    (r"method\.invoke|反射调用|(?:反射|类名).{0,20}调用", "Java Method 调用",
     "Method.invoke 调用实例方法需要合适的接收对象和实参，静态方法忽略接收对象。目标方法自身抛出的异常由 InvocationTargetException 包装，可用 getCause 取得原始异常。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/reflect/Method.html"),
    (r"(?:字符串|string|引用).{0,20}(?:==|双等号|equals)|(?:==|双等号).{0,12}equals", "Java 引用比较",
     "两个对象引用用 == 比较时，引用同一对象或两者均为 null 才相等。两个内容相同的字符串可以是不同对象。",
     "https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.21.3"),
    (r"(?:字符串|string).{0,24}(?:==|双等号|equals)|equals.{0,10}(?:字符串|string)", "Java String.equals",
     "String.equals 比较对方是否为具有相同字符序列的字符串。字符串驻留可能使内容相同的引用指向同一对象。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/String.html"),
    (r"hashcode|哈希码|散列码|equals.{0,16}(?:哈希|hash)", "Java Object 契约",
     "按 equals 相等的对象必须拥有相同的 hashCode。不同对象可以发生哈希碰撞，相同哈希值不能推出 equals 相等。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Object.html"),
    (r"arrays\s*\.\s*aslist|数组.{0,12}固定大小|aslist\s*\(", "Java Arrays.asList",
     "Arrays.asList 返回由原数组支持的固定大小列表。不能用 add 改变长度，但可以用 set 替换元素，修改会反映到原数组。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Arrays.html"),
    (r"atomicinteger|原子自增|原子计数|计数器.{0,12}(?:自增|volatile)|volatile.{0,14}自增", "Java 原子计数",
     "AtomicInteger 的 incrementAndGet 原子地加一并返回新值。getAndIncrement 也原子递增，但返回原值。多个独立调用组成的业务步骤仍需单独保证原子性。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html"),
    (r"依赖注入|构造器注入|注入依赖|@autowired|控制反转|spring.{0,16}(?:对象|依赖)", "Spring 依赖注入",
     "对象通过构造器、工厂方法参数或属性声明所需依赖。Spring 容器创建 Bean 时解析依赖并注入，可注入已有对象，不要求每次都新建。",
     "https://docs.spring.io/spring-framework/reference/core/beans/dependencies/factory-collaborators.html"),
    (r"单例.{0,10}(?:bean|线程|共享)|singleton|bean.{0,10}(?:线程安全|作用域)|spring.{0,12}单例", "Spring 单例作用域",
     "Spring 单例按容器和 Bean 定义共享实例，不同容器中的同名单例不保证是同一对象。单例不保证线程安全，共享可变状态需妥善同步，也可设计为无状态。",
     "https://docs.spring.io/spring-framework/reference/core/beans/factory-scopes.html"),
    (r"幂等|重复扣款|重复支付|防重|重复提交|idempoten|重复执行", "AWS 幂等状态",
     "每个业务操作使用唯一幂等键，同一操作重试复用原键。用条件写入等机制原子登记处理中状态，再执行业务并保存结果。并发重复请求遇到处理中状态不能当作已经完成，可返回处理中并让调用方稍后查询。",
     "https://docs.aws.amazon.com/powertools/python/latest/utilities/idempotency/"),
    (r"重复扣款|扣款.{0,12}重试|支付.{0,10}(?:幂等|重试)|幂等键|idempotency.?key", "Stripe 幂等请求",
     "同一笔扣款重试应复用相同的幂等键，参数保持一致。Stripe API v1 的键仍有效时，更改金额等参数再用原键会被拒绝。并发冲突、参数校验失败时可能尚未保存结果。键有保留期限。",
     "https://docs.stripe.com/api/idempotent_requests"),
    (r"延迟(?:消息|队列|投递)|定时消息|订单.{0,12}(?:超时|取消)|死信|消息过期", "RabbitMQ 到期投递",
     "消息 TTL 配合死信交换机可实现延迟处理。过期消息可能到队首才被移除或转发，不能依赖精确定时。订单超时取消时，应用可把已到期且仍待支付作为原子更新条件，避免重复投递或支付并发时误取消。",
     "https://www.rabbitmq.com/docs/ttl"),
    (r"死信|dead.?letter|\bdlx\b|延迟队列", "RabbitMQ 死信",
     "消息过期或被拒绝且不重新入队时，可通过已配置的死信交换机转发。还要能路由到可用的目标队列。未配置死信交换机时消息可能被丢弃，转发本身也可能失败。",
     "https://www.rabbitmq.com/docs/dlx"),
    (r"限流|令牌桶|限制.{0,8}(?:速率|频率)|请求速率|throttl|rate.?limit", "AWS API 限流",
     "令牌桶按速率补充令牌，桶容量决定允许的突发量。请求消耗令牌，超过限额时服务可以拒绝并返回 429。限流目标不等于精确的硬上限。",
     "https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html"),
    (r"断路器|熔断|持续失败|circuit.?breaker", "Azure 熔断策略",
     "熔断器对受保护的调用路径生效，故障达到阈值后快速拒绝该路径的请求。半开状态允许有限试探，成功可恢复，失败可再次打开。调用方可选择降级。",
     "https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker"),
    (r"负载均衡|轮询|最少连接|加权轮询|load.?balanc|分配.{0,8}(?:实例|服务器)", "NGINX 负载均衡",
     "负载均衡可以按轮询、权重、最少连接或客户端地址哈希选择可用上游。不同请求的处理时间不同，轮询不保证各实例负载相同。",
     "https://nginx.org/en/docs/http/load_balancing.html"),
    (r"链路追踪|链路跟踪|调用链|trace.?id|span.?id|跨服务.{0,14}(?:调用|耗时)|分布式追踪", "OpenTelemetry 链路",
     "同一条 Trace 的多个 Span 共享 Trace ID，各自记录起止时间和父子关系。定位慢调用需看时间线与嵌套、并发情况，父 Span 耗时可能包含下游等待。",
     "https://opentelemetry.io/docs/concepts/signals/traces/"),
    (r"域名解析|解析域名|\bdns\b|域名.{0,15}(?:ip|解析)|递归解析", "DNS RFC 1034",
     "递归解析器先看缓存，未命中时可沿委派逐级查询权威服务器。A 记录给出 IPv4 地址，AAAA 记录给出 IPv6 地址，遇到别名可继续解析目标域名。缓存有效期受 TTL 限制，不必每次从根查起。",
     "https://www.rfc-editor.org/rfc/rfc1034.html"),
    (r"(?:http|响应|状态码).{0,10}304|304.{0,10}(?:响应|缓存)|not.?modified|if-none-match|if-modified-since", "HTTP 304",
     "条件 GET 或 HEAD 判定资源未修改时可返回 304，不携带资源正文。有相应缓存表示时可更新元数据后复用已有内容。",
     "https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5"),
    (r"httponly|http.only|document\.cookie|cookie.{0,12}(?:脚本|发送|携带)", "Cookie HttpOnly",
     "HttpOnly 限制脚本直接读取 Cookie。满足域、路径、Secure、SameSite 等条件时，浏览器仍可在请求中携带，包括由脚本发起的请求。",
     "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie"),
    (r"多智能体|多个.{0,8}(?:助手|智能体)|multi.?agent|子智能体|路由智能体", "LangChain 多智能体",
     "主管可按职责拆分任务，分配给专门的子智能体并整合结果。也可由路由选择处理者，或在智能体之间交接。独立子任务可并行，有依赖的任务需先取得上游结果。",
     "https://docs.langchain.com/oss/python/langchain/multi-agent"),
    (r"数据泄漏|数据泄露|测试集|训练集.{0,16}(?:拟合|标准化)|标准化.{0,12}拆|standardscaler", "scikit-learn 数据泄漏",
     "先划分训练集和测试集。需要学习参数的预处理只在训练集拟合，再用同一变换处理测试集。交叉验证时也要在各折训练部分内拟合，避免测试信息泄漏。",
     "https://scikit-learn.org/stable/common_pitfalls.html"),
    (r"双端队列|先进先出|后进先出|\b(?:fifo|lifo|deque)\b|栈.{0,8}队列|队列.{0,8}栈", "Java Deque",
     "普通 FIFO 队列先进先出。Java Deque 可用 addLast 从队尾加入、removeFirst 从队头取出。栈在同一端压入和弹出，后进先出，可用 push 和 pop。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Deque.html"),
    (r"滑动窗口|滑窗|连续子数组|双指针|sliding.?window", "USACO 滑动窗口",
     "滑动窗口用左右边界维护连续区间，按题目约束扩大或收缩。按区间和超限就缩小的常见方法依赖单调性，含负数时未必成立。",
     "https://usaco.guide/silver/two-pointers"),
    (r"二分(?:查找|搜索|答案)|有序数组|折半(?:查找|搜索)|binary.?search", "二分查找",
     "二分查找利用有序性或单调判定比较中点，排除不可能的一半。降序数组中，目标大于中间值就只查中点左侧，小于则查右侧，升序时相反。每轮缩小区间，边界更新与区间开闭约定一致。",
     "https://cp-algorithms.com/num_methods/binary_search.html"),
    (r"动态规划|记忆化|重叠子问题|子问题.{0,12}(?:重复|保存|缓存)|状态转移|memoization", "动态规划",
     "动态规划定义状态和边界，按依赖关系转移并复用已解的子问题。可以自顶向下记忆化，也可以自底向上填表。",
     "https://cp-algorithms.com/dynamic_programming/intro-to-dp.html"),
    (r"稳定排序|排序.{0,14}稳定|稳定性.{0,8}排序|stable.?sort", "Python 稳定排序",
     "排序稳定性指排序键相等的元素在结果中保持原来的相对顺序。比较的是排序键，不要求整条记录相同。",
     "https://docs.python.org/3/howto/sorting.html"),
    (r"有序集合|zset|sorted.?set|跳表|skiplist", "Redis 有序集合",
     "Redis 有序集合常用哈希表按成员定位，使用跳表按分值有序排列。范围查询可先定位起点再顺序遍历，不能把跳表结构推广到所有编码。",
     "https://redis.io/docs/latest/develop/data-types/sorted-sets/"),
)

# Qualify overloaded terms for both stages.
REVIEW_PATTERNS = {
    "MySQL 索引覆盖": r"回表|覆盖索引|索引覆盖|covering.?index",
    "MySQL 8.4 类型转换": r"隐式转换|类型转换|字符串.{0,16}(?:数字|数值)|索引失效",
    "MySQL 8.4 一致性读": r"一致性读|可重复读|幻读|快照读|隔离级别|事务.{0,12}重复查",
    "Java 21 自增": r"自增|增量操作|(?:java|volatile|atomicinteger).{0,30}\+\+",
}

# Alternate names used for retrieval, never sent as factual material.
ALIASES = {
    "Redis 紧凑编码": r"sorted.?set|(?:zset|有序集合).{0,10}紧凑编码",
    "Redis 持久化": r"redis.{0,12}(?:备份|快照|落盘|重放)",
    "Redis 锁": r"锁有效期|分布式互斥|锁租约|多(?:个)?(?:实例|服务).{0,16}(?:互斥|执行一次)|redlock",
    "MySQL 8.4 锁": r"范围.{0,10}插入|索引区间|gap.?lock|临键|更新锁|唯一(?:键|索引).{0,16}锁|锁.{0,12}唯一(?:键|索引)",
    "MySQL 8.4 一致性读": r"读已提交|read.?committed|repeatable.?read|普通查询.{0,10}快照",
    "InnoDB 索引": r"主键.{0,10}叶子|clustered.?index",
    "MySQL 8.4 慢查询日志": r"long_query_time|min_examined_row_limit|耗时.{0,12}\bsql\b",
    "Java 21 ThreadLocal": r"线程.{0,12}(?:自己的变量|独立副本|局部变量)|thread.?local",
    "Java 21 线程池": r"threadpoolexecutor|队列.{0,8}满",
    "Java 21 装箱": r"基本类型.{0,10}包装|integer\.valueof|unboxing|(?:\bnull\b.{0,12}integer|integer.{0,12}\bnull\b).{0,15}\bint\b",
    "Java 21 反射": r"类名.{0,15}方法|method\.invoke|trysetaccessible",
    "Spring 代理": r"自调用|自身调用|同类调用|本类.{0,12}(?:事务|requires_new)|代理模式",
    "Java 21 序列化": r"java.{0,12}字节流|对象流",
    "Java 21 内存模型": r"happens.before|先行发生",
    "Spring 声明式回滚": r"checked.?exception|runtimeexception",
    "RabbitMQ 可靠性": r"消息.{0,12}(?:重发|送达)|消费者.{0,8}(?:重试|重复)",
    "RFC 8725": r"令牌.{0,10}(?:身份|登录)|json web token",
    "RFC 9293": r"半关闭|time_wait|syn.?.?ack",
    "浏览器 CORS": r"不同源|预检|跨源|access-control-allow-origin",
    "Kubernetes 探测": r"服务.{0,12}(?:可用|正常处理)|liveness|(?:readiness|startup).?probe|(?:就绪|存活|启动)(?:检查|探测|探针)",
    "scikit-learn KFold": r"轮流.{0,6}(?:验证|评估)|k.?折|分折|交叉检验",
    "scikit-learn confusion_matrix": r"类别.{0,6}(?:错|误)|假阳性|假阴性",
}


def _tokens(text):
    """English identifiers and Chinese bigrams. Do not cache private input."""
    words = set(re.findall(r"[a-z][a-z0-9_]+", text))
    for run in re.findall(r"[\u4e00-\u9fff]+", text):
        words.update(run[i:i+2] for i in range(len(run)-1))
    return words


def _catalogue():
    for pattern, title, note, _ in REVIEW_SOURCES + SOURCES + CHECK_ONLY + REVIEW_GUIDES:
        pattern = REVIEW_PATTERNS.get(title, pattern)
        if title in ALIASES:
            pattern += "|" + ALIASES[title]
        topic = re.compile(pattern, re.I | re.ASCII)
        yield title, title + "　" + note, topic, _tokens((title + " " + note).lower())


_CATALOGUE = tuple(_catalogue())
_TOPICS = {row: topic for _, row, topic, _ in _CATALOGUE}
_FREQUENCY = Counter(term for *_, terms in _CATALOGUE for term in terms)
_WEIGHT = {term: math.log((len(_CATALOGUE)+1)/(count+1)) for term, count in _FREQUENCY.items()}


def _normalize(text):
    return unicodedata.normalize("NFKC", text).lower()


def public_topic_matches(sentence, row):
    # Reuse the same aliases for eligibility when a sentence is paraphrased.
    topic = _TOPICS.get(row)
    return bool(topic and topic.search(_normalize(sentence)))


def review_references(question, draft):
    """Rank only topic-matched documents; diversify across the draft's sentences."""
    q = _normalize(question[:4096])
    d = _normalize(draft[:1200])
    q_terms = _tokens(q)
    d_terms = _tokens(d)
    redis = re.search(r"redis|有序集合|\bzset\b", q, re.ASCII)
    mysql = re.search(r"mysql|innodb", q)
    sql = mysql or re.search(r"\bsql\b", q, re.ASCII)
    postgres = re.search(r"postgres|\bpgsql\b", q, re.ASCII)
    spring = re.search(r"spring|transactional|rollbackfor|受检异常|requires_new", q)
    # A familiar keyword in a different stack (e.g. JavaScript finally) is
    # insufficient. Keep explicit cross-technology comparisons eligible.
    other_runtime = (re.search(r"\b(?:python\d*|go|golang|ruby|rust|php|javascript|typescript|js|node\.js|swift|dotnet)\b|c\+\+|c#", q, re.ASCII)
                     and not re.search(r"\b(?:java\d*|jvm|jdk\d*|openjdk|kotlin|scala)\b", q, re.ASCII) and not spring)
    other_broker = re.search(r"kafka|rocketmq|pulsar|activemq|redis.?streams?", q) and "rabbitmq" not in q
    rc_only = (re.search(r"读已提交|read.?committed|\brc\b", q, re.ASCII)
               and not re.search(r"可重复读|repeatable.?read|\brr\b", q, re.ASCII))
    redis_versions = {int(v) for v in re.findall(r"redis\s*(?:版本|v)?\s*(\d{1,2})(?!\d)", q)}
    sentences = [s for s in re.split(r"[。；！？\n]", d) if s.strip()]
    candidates = []
    for title, row, topic, terms in _CATALOGUE:
        if redis and not sql and not postgres and title.startswith(("MySQL", "InnoDB", "PostgreSQL")):
            continue
        if (sql or postgres) and not redis and title.startswith("Redis"):
            continue
        if postgres and not mysql and title.startswith(("MySQL", "InnoDB")):
            continue
        if mysql and not postgres and title.startswith("PostgreSQL"):
            continue
        if (redis or sql or postgres) and not spring and title.startswith("Spring"):
            continue
        if other_runtime and title.startswith(("Java ", "JVM ", "OpenJDK ", "Spring ")):
            continue
        if other_broker and title.startswith("RabbitMQ"):
            continue
        # An RR-only example cannot establish RC behaviour. Comparisons keep both.
        if rc_only and title in {"InnoDB 8.4 隔离", "MySQL 8.4 锁"}:
            continue
        if title == "Redis 7+ AOF" and redis_versions and max(redis_versions) < 7:
            continue
        if title == "Redis 紧凑编码" and re.search(r"同分|分[值数]相同|排名", q) and not re.search(
                r"编码|listpack|ziplist|紧凑|内存", q + d):
            continue
        if title == "RabbitMQ 确认" and re.search(r"死信|dead.?letter|\bdlx\b", q, re.ASCII) and not re.search(
                r"确认|ack|confirm", q + d):
            continue
        if title == "USACO 滑动窗口" and re.search(r"限流|请求速率|rate.?limit", q):
            continue
        if title == "Redis 过期机制" and re.search(r"锁.{0,6}过期|锁租约", q) and "过期键" not in q + d:
            continue
        in_question = bool(topic.search(q))
        hits = {i for i, s in enumerate(sentences) if topic.search(s)}
        if not in_question and not hits:
            continue
        # A rare term helps rank related pages but never admits a page by itself.
        q_score = sum(_WEIGHT[t] for t in sorted(terms & q_terms))
        d_score = sum(_WEIGHT[t] for t in sorted(terms & d_terms))
        # Smooth saturation keeps specific scope matches ahead of broad topic ties.
        score = 40 * in_question + 8 * bool(hits) + 10 * q_score / (10 + q_score) + min(10, d_score / 2)
        candidates.append((score, row, hits))
    result, covered = [], set()
    while candidates and len(result) < 4:
        best = max(candidates, key=lambda item: item[0] + 4 * min(2, len(item[2] - covered)))
        candidates.remove(best)
        result.append(best[1])
        covered.update(best[2])
    return result
