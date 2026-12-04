-- 分题阅读稿属于本条笔记。指纹对应生成阅读稿时的标题和 Markdown。
alter table content_item
    add column study_sheet text,
    add column study_sheet_source_hash varchar(64),
    add constraint ck_content_study_sheet_pair check (
        (study_sheet is null) = (study_sheet_source_hash is null)
    );
