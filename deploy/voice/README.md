# 助手语音问答（第一期）

麦克风入口只对启用了语音的已登录用户显示。浏览器需要 localhost、回环地址或 HTTPS，并支持 AudioWorklet。按住麦克风才申请权限，等「正在聆听」后说话。松开只把结果追加到输入框。朗读音色在助手顶部的语音设置中选择。用户可编辑，点「发送」才调用现有助手。自动朗读只用于语音提问，可手动停止。首次使用默认选择四月，可改用其他音色或本机语音。

## 朗读音色

语音设置保留少女阿月、邻家妹妹、茉兔、四月和晨煦。选择按当前账号保存在此浏览器。已选音色下架后恢复四月，已选本机语音时保留本机选择。所有试听使用站内预制短句，不占云端朗读额度。选用原有云端音色后，手动或自动朗读会将要读出的回答文字（可能包含笔记摘录）发给北京地域百炼 [qwen3-tts-flash](https://help.aliyun.com/zh/model-studio/qwen-tts-api)。与转写共用业务空间和密钥，需允许调用该模型。失败时可手动切回本机。

大肥鱼专属音色使用北京百炼 [CosyVoice HTTP API](https://help.aliyun.com/zh/model-studio/cosyvoice-tts-http-api)。在对应环境的语音配置中设置 NOTES_VOICE_ORIGINALS，用英文逗号分隔多组 `别名=音色ID`。泡泡、小满、糯米、啵叽、海盐、小橘依次对应 Paopao、Xiaoman、Nuomi、Boji、Haiyan、Xiaoju。使用同一业务空间下由 cosyvoice-v3.5-plus 设计的音色。没有配置的选项自动隐藏，前端只接收别名。朗读文字发送范围与额度沿用原有机制。

V46 在 voice_usage 增加 speech_chars。每账号每天最多 10000 字，每段最多 200 字，按提交量计数，失败或中止也可能占用额度。每账号同时合成一段，单实例最多三段并发。本站不保存动态合成音频。浏览器按顺序播放，最多预取下一段。

## 测试站配置

在[百炼北京地域](https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key)创建测试专用 API Key，确认[业务空间](https://help.aliyun.com/zh/model-studio/obtain-the-app-id-and-workspace-id)可用 [fun-asr-realtime](https://help.aliyun.com/zh/model-studio/fun-asr-realtime-websocket-api)。使用同一空间的 ID 和密钥，按需限制模型和费用。无需在浏览器中配置密钥。

- `NOTES_VOICE_ENABLED=true` 开启入口，默认关闭。只在 notes-app-dev 的独立 voice.conf 中启用。
- `NOTES_VOICE_WORKSPACE` 和 `NOTES_VOICE_KEY` 由测试服务的专用 EnvironmentFile 提供。路径为 /opt/apps/notes-app-test/voice.env，仅 root 可读写。缺少配置时保留文字对话和本机朗读，禁用录音。修改后只重启 notes-app-dev。
- 每用户每日默认可录 300 秒，可用 `NOTES_VOICE_DAILY_SECONDS` 调整。上海时间计日，每天最多发起 120 次，每次最多 60 秒，单用户限一路，单实例共四路。已上传部分在取消后仍计入用量，站内计数与云端结算可能有差别。

录音在浏览器转为 16 kHz 单声道 PCM16，按顺序通过同源登录会话及 CSRF 校验发送。Java 实例通过 WSS 连接北京地域的百炼服务。录音期间需始终路由到同一实例。取消、关闭或切换页面会释放设备，服务器清理空闲连接。本站不保存音频，V45 仅按用户和日期记录启动次数及样本数。已发送的提问沿用原聊天记录规则。

## 验收

1. 在项目根目录完成构建后执行 `bash deploy/voice/test.sh`。需要迁移工具包的 JDK 21、Maven 缓存、Node 及带 websockets 的 Python 3。脚本只连接本机模拟服务，检查分片、协议、重采样、取消和朗读等逻辑。
2. 云端凭据就绪后，使用测试专用的合成语音核对转写。可在上一步编译后以测试环境变量运行 `cn.bytelove.notes.service.AsrCheck live <16k单声道PCM路径>`，类路径含 target/classes、target/voice-tests 和项目依赖。该操作会将测试音频发给百炼，可能计费。不要输出密钥或提交录音。
3. 测试站登录后检查录音、中间结果、完成、核对、发送、笔记引用及自动朗读。另测拒绝权限、切换窗口、取消、断网、未配置语音和纯文字对话。确认未登录不能使用接口。
4. 检查窄屏音色菜单、方向键与 Esc 退出，试听所有已配置的音色，刷新检查选择是否保留。用不含私人资料的短句实测「朗读回答」，核对输出，再还原原有偏好。
5. 如需关闭入口，关闭测试服务开关并重启该服务即可。回退测试应用包时保留新增的计数表与迁移历史。
