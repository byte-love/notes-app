-- Legacy uploads have a filename but no uploader row. Snapshot unambiguous original
-- owners once. Later references to an existing URL must never grant ownership.
create table note_image (
    filename text primary key,
    owner_id bigint not null references app_user(id) on delete cascade,
    image_bytes bytea
);

create function note_image_names(source text) returns text[]
language sql immutable parallel safe strict as $$
    select array(select distinct m[1] from regexp_matches(source,
        '/media/notes/([0-9a-f]{16,32}[.](?:png|jpe?g|gif|webp))(?![a-zA-Z0-9._/-])', 'g') as m)
$$;

create view note_image_sources as
    select id as item_id, note_image_names(body || ' ' || coalesce(study_sheet, '')) as filenames
      from content_item
    union all
    select item_id, note_image_names(doc::text) from project_meta;

with sources as (
    select item_id, filenames from note_image_sources
    union all
    select item_id, note_image_names(body) from content_revision
)
insert into note_image(filename, owner_id)
select name, min(i.owner_id)
  from sources s join content_item i on i.id = s.item_id
  cross join lateral unnest(s.filenames) as name
 where i.copied_from_id is null
 group by name having count(distinct i.owner_id) = 1;

create index idx_item_note_image_names on content_item using gin
    (note_image_names(body || ' ' || coalesce(study_sheet, '')));
create index idx_project_note_image_names on project_meta using gin (note_image_names(doc::text));
