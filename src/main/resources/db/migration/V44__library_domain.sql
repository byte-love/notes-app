-- 原分类和目录仍归 content_item 管理。仅为已启用的用户生成领域索引。
create table library_domain_user (
    owner_id bigint primary key references app_user(id) on delete cascade
);
create table library_domain (
    owner_id bigint not null references app_user(id) on delete cascade,
    item_id bigint not null references content_item(id) on delete cascade,
    source_time timestamptz,
    version integer not null default 0,
    suggested varchar(24),
    evidence varchar(240),
    needs_review boolean not null default false,
    reviewed varchar(24),
    manual varchar(24),
    primary key (owner_id, item_id)
);
