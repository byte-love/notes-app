package cn.bytelove.notes.web;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

/** Only reviewed public descriptions and this deployment's public changelog. */
final class ProjectInfo {
    private ProjectInfo() {}

    static Map<String,Object> read(JdbcTemplate jdbc) {
        var changes = jdbc.query("""
                select released_on, coalesce(version,''), coalesce(title,''), left(content, 240)
                from changelog_entry where released_on in (
                    select distinct released_on from changelog_entry
                    where released_on <= current_date order by released_on desc limit 3)
                order by released_on desc,sort_order,id limit 12
                """, (rs,i) -> Map.of("date",rs.getString(1), "version",rs.getString(2),
                "title",rs.getString(3), "change",rs.getString(4)));
        return Map.of(
                "scope", "byte-love 本站公开功能，版本以本环境更新日志为准。只描述支持的路径，不推断单次请求的运行情况。",
                "changes", changes,
                "architecture", List.of(
                        "早期由 Java 管理工具循环。2026 年 12 月接入 Python、LangChain 和 LangGraph，保留 Java 处理图片及编排连接失败时的回退。",
                        "常规文本问答由 LangGraph 主管按本轮意图选择一个专家角色。角色共享本轮状态，限制提示词和可用工具。未实现多个独立智能体之间的自由交接。",
                        "LangChain 连接 DeepSeek，模型通过 Tool Calling 提议操作。Java Spring Boot 依据登录账号和权限执行，返回结果和引用。每轮可以有多个调用，工具循环最多 6 轮。",
                        "站内工具直接走后端。外部客户端可通过 MCP 的 HTTP 入口或本机 stdio 适配器复用笔记能力。",
                        "笔记检索支持关键词和向量混合召回、按需改写、重排、版本及归属校验。可核验引用，部分高风险简答会复核。"),
                "memory", "同一浏览器按账号和会话保留最近 40 条，通常发送最近 20 条。长文本对话可另带最多 8 条早期重点。新对话独立，记忆不跨设备同步。",
                "capabilities", "助手可按任务查使用指南、查目录和个人笔记、查公开资料、出题、拟写待确认草稿等。能力不等于本轮授权，具体以当前工具和服务端权限为准。");
    }
}
