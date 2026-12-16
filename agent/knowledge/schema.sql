-- Only in notes_rag_dev on the private socket. Never on the application cluster.
begin;
do $$ begin
    if current_database() <> 'notes_rag_dev' or inet_server_addr() is not null
        or current_user <> 'notes-rag-dev' then
        raise exception 'wrong index target';
    end if;
end $$;

create table if not exists job (
    owner_id bigint not null,
    note_id bigint not null,
    revision text not null,
    ready boolean not null default false,
    failures int not null default 0,
    retry_at timestamptz not null default now(),
    primary key (owner_id, note_id)
);

create table if not exists passage (
    owner_id bigint not null,
    note_id bigint not null,
    position int not null,
    revision text not null,
    metadata jsonb not null,
    excerpt text not null,
    context text not null,
    input_hash text not null,
    embedding vector(512) not null,
    primary key (owner_id, note_id, position),
    foreign key (owner_id, note_id) references job on delete cascade
);
-- Keep earlier embeddings for same-note reuse but never serve stale revisions.
create or replace view active_passage as
    select p.* from passage p join job j using (owner_id, note_id, revision)
    where j.ready;
commit;
