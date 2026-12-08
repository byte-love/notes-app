create table plaza_topic (
    content_id bigint primary key references content_item(id) on delete cascade,
    area varchar(24) not null check (area in ('education', 'technology', 'law', 'skills', 'other')),
    subject varchar(80) not null,
    material_type varchar(32) not null
);
