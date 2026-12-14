create table note_search_chunk (
    note_id bigint not null references content_item(id) on delete cascade,
    position integer not null,
    source_updated_at timestamptz not null,
    embedding_model text not null,
    heading text not null,
    excerpt text not null,
    embedding real[] not null,
    primary key (note_id, position)
);
