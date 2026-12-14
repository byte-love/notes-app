with mapping(kind, slug, subject, format) as (values
    ('BAGU', 'bagu-project', '后端', '面试题'),
    ('BAGU', 'bagu-ai', 'AI', '面试题'),
    ('BAGU', 'bagu-java', '后端', '面试题'),
    ('BAGU', 'bagu-thread', '后端', '面试题'),
    ('BAGU', 'bagu-mysql', '后端', '面试题'),
    ('BAGU', 'bagu-redis', '后端', '面试题'),
    ('BAGU', 'bagu-spring', '后端', '面试题'),
    ('BAGU', 'bagu-mq', '后端', '面试题'),
    ('BAGU', 'bagu-dist', '后端', '面试题'),
    ('BAGU', 'bagu-cloud', '后端', '面试题'),
    ('BAGU', 'bagu-net', '后端', '面试题'),
    ('BAGU', 'bagu-jvm', '后端', '面试题'),
    ('BAGU', 'bagu-tools', '运维', '面试题'),
    ('BAGU', 'bagu-design', '后端', '面试题'),
    ('INTERVIEW', 'interview-huahong-round1', '后端', '面试记录'),
    ('INTERVIEW', 'interview-zhongan-round1', 'AI', '面试记录'),
    ('INTERVIEW', 'interview-shanghai-gumai-round1', 'AI', '面试记录')
)
insert into plaza_topic (content_id, area, subject, material_type)
select item.id, 'technology', mapping.subject, mapping.format
from content_item item join mapping using (kind, slug)
where item.recommended and item.visibility = 'PUBLIC' and item.deleted_at is null
on conflict (content_id) do nothing;
