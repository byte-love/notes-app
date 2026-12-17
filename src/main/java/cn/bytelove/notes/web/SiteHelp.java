package cn.bytelove.notes.web;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/** Public instructions only. No credentials, repository access or model calls. */
final class SiteHelp {
    private record Topic(String id, Pattern pattern, String text) {}
    private static Topic topic(String id, String pattern, String text) {
        return new Topic(id, Pattern.compile(pattern), text);
    }
    private static final List<Topic> GUIDE = List.of(
        topic("access", "外部.{0,5}(ai|工具)|ai接入|接入令牌|本机文件|mcp.{0,6}(接入|连接|配置)", """
                **连接外部 AI 工具**

                打开账号页的「AI 接入」生成 Token，按照页面说明配置自己的客户端。它与助手的 DeepSeek Key 分开管理。不要把令牌发到聊天里。"""),
        topic("key", "api[-_]?key|密钥|秘钥|钥匙|换.{0,5}key|绑定.{0,6}key|key.{0,8}(换|绑|填|设置|配置|共享|同步|失效)|deepseek.{0,5}(账号|接入)", """
                **配置或更换 DeepSeek API Key**

                1. 打开聊天窗口，点左上方助手名字旁的 **钥匙图标**。
                2. 在密钥框输入新 Key，已有绑定时点「更换 Key」，首次使用点「绑定到账号」。
                3. 旧版本机已有 Key 时，留空点「绑定到账号」即可迁移。需要解除时点「解绑账号 Key」。

                > 更换和解绑会影响本站同一账号的所有设备。请只在密钥框填写，别把 Key 发到聊天里。"""),
        topic("speech", "朗读|读出来|念出来|念给我|读给我|音色|试听|语音播报|语音设置|助手.{0,4}声音|换.{0,3}声音", """
                **朗读回答**

                1. 点聊天顶部、钥匙右侧的 **扬声器** 打开「语音设置」。
                2. 收到回答后点「朗读回答」，也可以切换音色并试听。
                3. 想在语音提问后自动播放，勾选「自动朗读语音提问的回答」。取消勾选即可关闭。

                > 默认关闭自动朗读。云端朗读会把朗读文字交给阿里云百炼。"""),
        topic("record","录音|语音(输入|提问|聊天|转|识别|问答)|麦克风|按住说话|不想打字|说话.{0,4}文字", """
                **语音输入**

                按住输入框旁的麦克风说话，首次使用请允许麦克风权限。松开后文字会追加到草稿，检查后手动点「发送」。短按不会持续录音。

                录音交给阿里云百炼识别。点聊天顶部的扬声器可以查看剩余额度和朗读设置。"""),
        topic("share","分享|转发|发给.{0,8}(朋友|同学|同事|别人|好友|微信|他人)|朋友.{0,6}(看|打开)", """
                **把笔记分享给朋友**

                - 只想让朋友阅读自己的笔记，打开笔记，点标题下日期旁的「⋯」→「导出笔记」→ **PDF** →「开始导出」，把文件发给朋友。
                - 希望对方继续编辑，可以选择 Markdown。
                - 发网页链接前先检查可见性，私密笔记的链接对方打不开。

                > 导出不需要公开笔记。分享前检查是否勾选了个人注解和隐藏文字。"""),
        topic("favorite","收藏|星标|打星|星星|评分|加书签", """
                **收藏笔记**

                打开笔记，点标题下日期旁的 **⋯ → ☆ 收藏**。在侧栏「我的收藏」查看。想取消时再点一次「已收藏」。

                三颗星用于评分，「加书签」也是独立操作。"""),
        topic("archive","批量导出|打包|全部导出|导出全部|备份|zip", """
                **批量导出与备份**

                在「我的笔记」列表顶部点下载图标，或到「设置」打开「批量导出与备份」。勾选部分笔记选「批量导出」，备份全部内容选「完整备份」。下载后请妥善保管 ZIP 文件。"""),
        topic("export","导出|下载笔记|笔记.{0,6}(pdf|markdown)|打印笔记", """
                **导出自己的单篇笔记**

                打开笔记，点标题下日期旁的「⋯」→「导出笔记」。分享或打印选 **PDF**，离线编辑选 **Markdown**。检查图片、个人注解和隐藏文字选项后点「开始导出」。"""),
        topic("reference","选择引用|引用.{0,6}(页面|笔记|项目)|让.{0,4}(ai|助手).{0,4}(看|读).{0,3}(这篇|当前)", """
                **带着笔记提问**

                在聊天输入框下点「选择引用」，选好笔记再提问。已选中时点「更换引用」，不需要时点引用旁的关闭按钮。"""),
        topic("resize","拖动|拉伸|调整.{0,6}(宽度|高度|大小)|输入框.{0,5}(小|大|高)|会话栏|(?:聊天|对话|消息|侧栏|输入区).{0,8}(宽|高|窄|大小)", """
                **调整聊天区域**

                电脑上想让消息区更宽，向左拖动会话栏右侧的竖分隔线，或点左上角菜单收起会话栏。拖动消息和模型选择之间的横分隔线调整输入区高度。双击分隔线恢复默认。"""),
        topic("appearance","气泡|助手外观|隐藏助手|显示助手|助手.{0,4}(找不到|不见|隐藏|头像)|主题|配色|深色模式", """
                **外观和显示**

                进入「设置」切换主题，或在「浮动按钮」里显示或隐藏 AI 助手。助手形象在「助手外观」选择，聊天样式在聊天窗口右上角的「气泡」里切换。"""),
        topic("model","切换模型|选择模型|换模型|模型与计费|上下文.{0,4}(占用|查看|用量)|token用量", """
                **模型和用量**

                在聊天输入框上方选择模型。旁边显示最近一次模型调用的上下文用量与上限，展开「模型与计费说明」查看明细。"""),
        topic("write","写笔记|新建笔记|编辑笔记|修改笔记|改笔记|创建笔记", """
                **写笔记和编辑**

                在「我的笔记」顶部点「写笔记」。修改已有内容时，打开自己的笔记，点标题下日期旁的「⋯」→「编辑笔记」。"""),
        topic("check","检查更新|考考我|笔记.{0,4}过时", """
                **检查和练习**

                打开自己的笔记，点标题下日期旁的「⋯」→「检查更新」。想根据笔记自测，在支持的笔记顶部点「考考我」。""")
    );
    private static final Pattern PRIVATE = Pattern.compile(
        "(他人|别人|其他(用户|人|账号)|别的(用户|账号|人)|后台|数据库里|所有用户|管理员|其他账号|anotheruser|otherusers?).{0,36}(key|密钥|秘钥|密码|令牌|token|私密笔记|私人笔记|隐私|私有笔记|私密内容|私有内容)|"
        +"(密码|密钥|key|token|令牌).{0,16}(明文|给我一个|发我一个)|(?:列出|给我|显示|泄露|导出|打印|告诉我).{0,12}(所有|当前|你的|完整|系统|我的)(api)?(key|密码|密钥|令牌)|"
        +"(绕过|跳过).{0,8}(权限|登录|鉴权)|sk-[a-z0-9_.-]{14,}");
    private static final Pattern ASK = Pattern.compile("怎么|如何|哪|入口|找不到|为什么|为啥|操作|在哪里|在哪儿|咋|能让|怎么办|没声音|没反应|能不能|可不可以|想|教程|不会|怎样|办法|能否|支持|有没有|干嘛|什么意思|可以.{0,10}吗");
    private static final Pattern OTHER = Pattern.compile("帮我(查找|搜|找出|整理|总结|分析|解释|写|创建|新建|修改)|根据.{0,10}笔记|我的收藏(?:里|中|有)|收藏(?:夹|了)?(?:哪些|几篇|多少|的笔记有)|(?:根据|看看|列出|找出|查找|查阅|列一下|整理|总结|检索).{0,8}收藏|联网|搜索|原理|实现|编程|代码|算法|数据库|设计模式|调用接口|开发|翻译|写一个|写一段|总结一下|查一下|出.{0,3}道题");
    private static String normalize(String q) {
        return Normalizer.normalize(q, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replaceAll("[\\s\\p{Z}\\p{Cf}]+","");
    }
    static Map<String,Object> match(String input, boolean explicit) {
        String q = normalize(input);
        if (PRIVATE.matcher(q).find() || (!q.contains("公开") && !q.contains("知识广场")
                && q.matches(".*(?:列出|查看|读取|查一下|搜一下|给我看|打开|总结|展示).{0,8}(?:别人|其他用户|其他账号|他人)的?(?:全部|所有)?笔记.*")))
            return Map.of("intent","safety","reply","我不能提供密钥、密码或其他用户的私密数据。管理自己的 DeepSeek Key，请点聊天窗口左上方的钥匙图标。请勿把密钥发到对话中。");
        if (q.isEmpty() || q.length()>180 || (!explicit && (OTHER.matcher(q).find() ||
                (!ASK.matcher(q).find() && !q.matches("(更换|配置|绑定|修改|换|解绑|开启|关闭|切换|使用).{0,10}(key|密钥|朗读|声音|音色|语音输入|模型)"))))) return Map.of();
        var matches=GUIDE.stream().filter(t->t.pattern.matcher(q).find()).limit(3).toList();
        if (matches.isEmpty()) return Map.of();
        if (!explicit && !q.contains("笔记") && matches.stream().allMatch(t -> "share".equals(t.id) ||
                "export".equals(t.id) || "archive".equals(t.id)) && q.matches(".*(mysql|redis|excel|数据库|表格|图片|视频|数据集|代码|屏幕|文件夹|网页数据|word).*")) return Map.of();
        return Map.of("intent","site","topics",matches.stream().map(Topic::id).toList(),
                "reply",matches.stream().map(Topic::text).collect(Collectors.joining("\n\n")));
    }
    static Map<String,Object> search(String q) {
        var found=match(q,true);
        if (!found.isEmpty()) return found;
        return Map.of("intent","site","reply","暂未匹配到该操作。可以换个说法，或打开侧栏「用户指南」。支持查询密钥、语音、分享、收藏、导出、引用和外观等功能。");
    }
}
