-- 独立于自动标注，编辑正文重新分析时保留本人设置的标签。
create table note_personal_label (
    item_id bigint not null references content_item(id) on delete cascade,
    owner_id bigint not null references app_user(id) on delete cascade,
    label varchar(24) not null,
    primary key (owner_id, item_id, label)
);
