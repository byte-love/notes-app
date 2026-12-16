-- Per-account counters only. No recordings, transcripts or API credentials.
create table voice_usage (
    user_id bigint not null references app_user(id) on delete cascade,
    day date not null,
    attempts integer not null default 0,
    samples bigint not null default 0,
    primary key (user_id,day)
);
