# 笔记领域分类

V44 仅为 library_domain_user 中已启用的账号生成分类。领域判断与个人标签独立，人工指定始终优先。模型可选，未配置运行目录时不启动本地推理。配置前先核对目标环境、备份应用与数据库。不要提交模型、依赖、个人笔记或凭据。

## 准备模型

在离线构建机使用 BAAI/bge-small-zh-v1.5 的本地快照，运行 `python3 deploy/domain-model/export.py <快照目录> <输出目录>`。验证环境为 torch 2.8、transformers 4.57.6、onnx 1.17.0、onnxruntime 1.19.2。只需将生成的 model.onnx、tokenizer.json 和本目录的 encode.py 放到目标应用专属的只读目录，核对文件摘要。不要部署 base.onnx。

测试站使用 Linux 和 /usr/bin/python3。在模型目录安装独立依赖，保持服务账号只有读取权限。

```sh
/usr/bin/python3 -m pip install --only-binary=:all: --no-deps --target ./lib \
  onnxruntime==1.20.1 numpy==1.26.4 tokenizers==0.20.3 packaging==24.2 \
  protobuf==5.29.6 flatbuffers==24.12.23
echo '["测试文本"]' | /usr/bin/python3 -I ./encode.py | /usr/bin/python3 -c 'import json,sys; print(len(json.load(sys.stdin)[0]))'
```

确认输出 512，设置应用属性 `notes.domains.runtime` 指向该绝对目录，重启目标实例。确认授权账号后在目标库向 library_domain_user 插入对应的 owner_id。停用后台重算可移除该账号的启用记录，已生成的领域和自动标签会保留。

## 验证

构建后运行 `bash deploy/test-library.sh`。应用每 30 秒检查一次，每批最多 32 篇。按账号核对 library_domain 中 version 和 source_time 与当前规则版本、笔记更新时间一致。规则变化需递增 DomainRules.VERSION。旧目录和个人标签保留，自动标签会重算。模型只读取截断后的文本，每篇最多 192 个分词单元，长文末尾要点可能遗漏。分数用于排序，待核对数量不能直接推算准确率。

打开 /library/review 检查样本。点击单篇核对才会使用浏览器已配置的 DeepSeek 密钥发送该篇标题和摘录。系统校验用户归属、版本和返回领域，手动选择优先。回退应用时保留 V44 表和用户选择，若需恢复旧自动标签，从备份单独核对 content_tag，避免覆盖后续笔记编辑。
