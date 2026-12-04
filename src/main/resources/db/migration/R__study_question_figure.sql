create table if not exists study_question_figure (
    note_id bigint not null references content_item(id) on delete cascade,
    question_index integer not null,
    revision uuid not null,
    image bytea not null,
    primary key (note_id, question_index)
);
