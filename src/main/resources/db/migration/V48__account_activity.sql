-- Daily counters only. No paths, document identifiers, IPs, prompts or device identifiers.
create table account_activity (
    user_id bigint not null references app_user(id) on delete cascade,
    day date not null,
    last_visit timestamptz not null,
    last_login timestamptz,
    last_read timestamptz,
    chats integer not null default 0,
    dictations integer not null default 0,
    exports integer not null default 0,
    learning integer not null default 0,
    primary key (user_id,day)
);
create index account_activity_day on account_activity(day);
create table study_clock (
    user_id bigint primary key references app_user(id) on delete cascade,
    credited_until bigint not null
);
create table activity_start (
    singleton boolean primary key check (singleton),
    started_at timestamptz not null default now()
);
insert into activity_start(singleton) values(true);
