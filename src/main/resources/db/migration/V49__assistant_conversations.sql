-- Cross-device assistant history stores text and small metadata only.
-- Image data URLs remain in the originating browser's IndexedDB.
create table assistant_conversation (
    id         bigserial primary key,
    user_id    bigint not null references app_user(id) on delete cascade,
    client_id  varchar(80) not null,
    title      varchar(200) not null default '',
    pinned     boolean not null default false,
    client_at  bigint not null default 0,
    updated_at timestamptz not null default now(),
    deleted_at timestamptz,
    unique (user_id, client_id)
);

create index assistant_conversation_user_updated
    on assistant_conversation (user_id, updated_at desc)
    where deleted_at is null;

create table assistant_message (
    id              bigserial primary key,
    conversation_id bigint not null references assistant_conversation(id) on delete cascade,
    client_id       varchar(80) not null,
    seq             integer not null,
    role            varchar(16) not null check (role in ('user', 'assistant')),
    content         text not null,
    metadata        jsonb not null default '{}'::jsonb,
    created_at      timestamptz not null default now(),
    unique (conversation_id, client_id)
);

create index assistant_message_conversation_seq
    on assistant_message (conversation_id, seq, id);
