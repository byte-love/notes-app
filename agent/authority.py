"""Reviewed public documentation extracts (2026-12-18). Match locally, never send queries out."""
import re

# Topic, scope, independently paraphrased constraint, traceable public source.
SOURCES = (
    (r"zset|有序集合|listpack|ziplist", "Redis 紧凑编码",
     "有序集合的紧凑编码受条目数、成员长度和配置共同约束，具体编码依版本。",
     "https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/memory-optimization/"),
    (r"一致性读|可重复读|幻读|快照读|隔离级别|重复查询", "MySQL 8.4 一致性读",
     "InnoDB 的 RR 普通一致性读共享首个快照，RC 每次取新快照。自己的改动可见，锁定读和 DML 不能直接套快照结论。",
     "https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html"),
    (r"间隙锁|临键锁|next.key|锁定读|范围插入|幻读", "MySQL 8.4 锁",
     "InnoDB RR 下范围锁定读、更新或删除通常锁扫描的索引区间。完整唯一键等值命中一般只锁记录。普通快照读本身不阻止插入。",
     "https://dev.mysql.com/doc/refman/8.4/en/innodb-locks-set.html"),
    (r"联合索引|组合索引|最左前缀|跳跃扫描|skip scan", "MySQL 8.4 范围优化",
     "常规范围定位依赖有序前缀。特定覆盖查询可用跳跃扫描，缺失前缀不等于绝对不能利用索引。",
     "https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html"),
    (r"全表扫描|隐式转换|索引失效", "MySQL 8.4 类型转换",
     "字符串列和数值比较可使该字符串索引无法做快速定位，不能泛化到所有类型转换。",
     "https://dev.mysql.com/doc/refman/8.4/en/type-conversion.html"),
    (r"慢查询|慢日志|慢sql|耗时.{0,6}sql|slow.query", "MySQL 8.4 慢查询日志",
     "要启用日志并核对输出目标，通常还需耗时超过 long_query_time 且检查行数达到 min_examined_row_limit，另有可配置例外。",
     "https://dev.mysql.com/doc/refman/8.4/en/slow-query-log.html"),
    (r"线程池|ThreadPoolExecutor|工作线程", "Java 21 ThreadPoolExecutor",
     "通常少于核心数先建线程，否则先尝试入队，入队失败再尝试扩充到上限，饱和或已关闭时按策略拒绝。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html"),
    (r"类加载器|双亲委派|classloader", "JVM 21 类加载",
     "类身份由二进制名和定义它的加载器共同决定，委派可复用定义，不能保证全局无重名类。",
     "https://docs.oracle.com/javase/specs/jvms/se21/html/jvms-5.html"),
    (r"泛型|类型擦除|类型参数", "Java 泛型擦除",
     "类型参数擦除为上界或 Object，可插入转换和桥接方法。约束主要在编译期，勿推断所有泛型信息都消失。",
     "https://docs.oracle.com/javase/tutorial/java/generics/erasure.html"),
    (r"hashmap|树化", "OpenJDK 21 HashMap",
     "普通 putVal 向已有八个节点的链追加新节点才尝试树化，表长小于 64 时先扩容。不要推广到覆盖旧值或所有写入路径。",
     "https://raw.githubusercontent.com/openjdk/jdk21u/master/src/java.base/share/classes/java/util/HashMap.java"),
    (r"事务传播|传播行为|required_new|requires_new|事务方法", "Spring 事务传播",
     "拦截生效时 REQUIRED 加入当前事务或新建，REQUIRES_NEW 使用独立物理事务，NESTED 依赖保存点支持。",
     "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html"),
    (r"rabbitmq|消费者确认|可靠.{0,6}消费者|发布确认|publisher confirm", "RabbitMQ 确认",
     "发布确认和消费确认相互独立，前者不证明消费者已处理，未路由也可能确认。重试须防重复处理。",
     "https://www.rabbitmq.com/docs/confirms"),
    (r"jwt|令牌撤销", "OWASP JWT",
     "令牌未过期也可能已撤销，需按业务检查撤销状态，不能仅凭签名断定会话有效。",
     "https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html"),
    (r"k.?fold|交叉验证|折验证", "scikit-learn KFold",
     "每折轮流用于验证，其余训练。默认不打乱，折大小可差一个样本，不保证分层。",
     "https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.KFold.html"),
    (r"混淆矩阵|confusion.matrix", "scikit-learn confusion_matrix",
     "默认按真实类别为行、预测为列统计数量，可指定标签顺序或归一化，其他工具的轴约定可能不同。",
     "https://scikit-learn.org/stable/modules/generated/sklearn.metrics.confusion_matrix.html"),
    (r"jwt|令牌校验|签名验证", "RFC 8725",
     "JWT 应限制算法并校验签名和适用声明，校验可信签发者和目标受众，不能只做解码。",
     "https://www.rfc-editor.org/rfc/rfc8725.html"),
    (r"tcp|三次握手|四次挥手", "RFC 9293",
     "常规建连是三次握手，允许同时打开。关闭按两个方向独立进行，区分半关闭、同时关闭和复位。",
     "https://www.rfc-editor.org/rfc/rfc9293.html"),
    (r"事务传播|事务方法|事务失效|@transactional", "Spring 代理",
     "默认代理模式需调用经过代理，同对象内部直接调用不会再次触发事务拦截，原有事务可能仍然有效。",
     "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html"),
    (r"redis.{0,10}(?:持久化|重启|恢复)|\b(?:rdb|aof)\b", "Redis 持久化",
     "两种持久化同时启用时重启优先用 AOF 重建。能恢复到何时取决于落盘和文件状态。",
     "https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/"),
    (r"threadlocal|线程局部", "Java 21 ThreadLocal",
     "同一 ThreadLocal 在不同线程有各自的值，remove 只清除当前线程对应的值。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/ThreadLocal.html"),
)


def references(text):
    # Only the question may select public context before the first answer.
    return review_references(text, "", extra=())[:3]


REVIEW_SOURCES = (
    (r"分布式锁|锁租约|锁过期|锁续期", "Redis 锁",
     "互斥只在锁有效期内成立，任务超时要安全续期或停止。释放时校验持有者，不能单凭加锁保证恰好执行一次。",
     "https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/"),
    (r"回表|覆盖索引|二级索引|聚[集簇]索引", "MySQL 索引覆盖",
     "覆盖索引需要包含查询所需的全部列，包括过滤条件和返回列。覆盖时可直接从索引取值。",
     "https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html"),
    (r"二级索引|聚[集簇]索引|主键索引", "InnoDB 索引",
     "聚簇索引保存行数据，二级索引记录包含二级索引列和主键列。",
     "https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html"),
    (r"线程池|核心线程|工作线程", "Java 21 线程池",
     "默认仅非核心线程会因空闲超时退出，也可以配置 allowCoreThreadTimeOut 让核心线程超时退出。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html"),
    (r"反射|setAccessible|getDeclaredMethod|私有方法", "Java 21 反射",
     "调用者已有权限时不需要强制开放访问。跨模块访问私有成员受模块开放限制，setAccessible 可能失败。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/reflect/AccessibleObject.html"),
    (r"Serializable|ObjectOutputStream|Java.{0,10}序列化|transient", "Java 21 序列化",
     "默认序列化要求参与写入的引用对象也可序列化。共享引用只保留对象身份，不能豁免此限制。可用 transient 或自定义序列化。",
     "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/io/ObjectOutputStream.html"),
    (r"熔断|CircuitBreaker", "Resilience4j 断路器",
     "打开时拒绝调用，冷却后半开试探。兜底返回值是可选的降级策略。",
     "https://resilience4j.readme.io/docs/circuitbreaker"),
    (r"心跳|健康检查|就绪探测|readiness", "Kubernetes 探测",
     "存活不代表业务已就绪。就绪检查判断实例能否接收流量，存活检查和就绪检查用途不同。",
     "https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/"),
    (r"跨域|同源策略|\bCORS\b", "浏览器 CORS",
     "简单请求可能已发出但脚本无法读取响应。需要预检时先发 OPTIONS，预检失败则不发实际请求。",
     "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS"),
)


# Additional scope and edge cases used only by the verifier. Do not feed these
# into the first answer or use questions from an evaluation set as patterns.
CHECK_ONLY = (
    (r"\baof\b|appendonly|持久化.{0,8}文件", "Redis 7+ AOF",
     "Redis 7 起 AOF 可由基础文件和多份增量文件组成，清单记录当前使用的文件。文件名和存放目录取决于配置。",
     "https://redis.io/docs/latest/management/persistence/"),
    (r"redis.{0,14}(?:事务|回滚)|\bmulti\b|\bexec\b", "Redis 事务",
     "Redis 事务不支持回滚。入队时的错误可导致 EXEC 拒绝执行事务，执行期单条命令出错不阻止其余命令执行。",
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
     "指定范围内的常量表达式装箱有引用相同的保证，整数范围是 -128 到 127。其他情况不应依赖包装对象的身份。对 null 拆箱会抛出 NullPointerException。",
     "https://docs.oracle.com/javase/specs/jls/se21/html/jls-5.html#jls-5.1.7"),
    (r"\bvolatile\b|可见性|内存屏障", "Java 21 内存模型",
     "对 volatile 变量的写入先行发生于后续对它的读取。可见性和有序性不能将多个读写动作合成一次原子操作。",
     "https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4.5"),
    (r"自增|增量操作|[a-z]\+\+", "Java 21 自增",
     "后缀自增涉及读取原值、加一和写回，表达式的值为修改前的值。",
     "https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.14.2"),
    (r"\bfinally\b", "Java 21 异常控制流",
     "若 finally 正常完成，原有返回或异常继续传递。若 finally 自身通过 return 或抛异常退出，它会取代先前的返回或异常。",
     "https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.20.2"),
    (r"事务.{0,8}回滚|受检异常|rollbackFor|transactional", "Spring 声明式回滚",
     "默认对传播出事务方法的 RuntimeException 和 Error 回滚，受检异常默认不触发回滚。可在事务配置中另行指定规则。",
     "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html"),
    (r"rabbitmq|消息.{0,10}(?:可靠|丢失|投递|确认)|消费者确认|发布确认", "RabbitMQ 可靠性",
     "需要跨重启保留消息时应使用持久化队列和持久化消息。处理完成后再确认，未收到确认的消息重发可能重复，消费者需处理重复投递。",
     "https://www.rabbitmq.com/docs/reliability"),
    (r"no-cache|no-store|cache-control|http.{0,4}缓存", "HTTP RFC 9111 响应指令",
     "不带参数的 no-cache 允许存储，复用前须验证成功。no-store 禁止缓存保存本次请求和响应，并不负责清除之前存储的副本。",
     "https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2"),
)


def review_references(question, draft, *, extra=CHECK_ONLY):
    # Prefer the subject of the question over incidental terms in a draft.
    found = []
    for text in (question, draft):
        for pattern, scope, note, _ in REVIEW_SOURCES + SOURCES + extra:
            if not re.search(pattern, text, re.I):
                continue
            if ((scope.startswith("MySQL") or (extra and scope.startswith("InnoDB")))
                    and re.search(r"redis|有序集合", question, re.I)
                    and not re.search(r"mysql|innodb|sql", question, re.I)):
                continue
            item = f"{scope}　{note}"
            if item not in found:
                found.append(item)
    return found[:4]
