-- A cleared binding keeps its revision so an old browser cannot silently reactivate a local key.
create table account_agent_key (
    user_id bigint primary key references app_user(id) on delete cascade,
    revision uuid not null,
    sealed bytea,
    updated_at timestamptz not null default now()
);
