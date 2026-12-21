# 从桌面打开我的笔记

在支持安装的浏览器中打开网站，通过菜单选择「安装应用」或「添加到主屏幕」。iPhone 使用 Safari 的分享菜单。测试站需通过本机回环地址或安全连接打开，手机上的回环地址只指向手机本身。测试与正式站分开登录，首次打开可能需要登录。

应用标识与作用范围为当前站点的应用根路径，启动地址为 `/app/library/all`。登录后打开全部笔记，登录失效沿用网站现有登录流程。清单不写入账号、访问路径历史、会话或私有数据。它单独设置重新验证，避免随静态资源缓存一年。未添加 Service Worker、离线数据库或后台同步。应用需联网，沿用浏览器已有的缓存策略。

## 复验

测试站本机通道在 8180 时，使用装有 Playwright、Chromium 和 WebKit 的 Python 环境运行 `python3 -B deploy/test-pwa.py`。脚本使用临时访客环境检查页面声明、图标尺寸及文件、清单类型、起始地址、未登录跳转及 Chromium 安装条件。移动视口验证不包含实体设备上的安装与启动。已登录路径由 `deploy/test-operations.py` 的临时账号验证。

图标源文件在 `src/main/resources/static/img/pwa/notebook.svg`。在该目录执行以下命令即可生成三个 PNG 尺寸。若替换已发布图标，请同时更新文件名、模板、清单及验收脚本，避免命中旧缓存。

```sh
for px in 180 192 512; do
    rsvg-convert -w "$px" -h "$px" notebook.svg -o "notebook-$px.png"
done
```
