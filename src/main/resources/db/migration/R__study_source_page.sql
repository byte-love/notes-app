create table if not exists study_source_page (
    note_id bigint not null references content_item(id) on delete cascade,
    page_number smallint not null check (page_number between 1 and 6),
    content_type varchar(16) not null,
    image bytea not null,
    primary key (note_id, page_number)
);
