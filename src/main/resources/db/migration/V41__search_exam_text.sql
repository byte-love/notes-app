-- 对结构化试卷临时投影可搜索的文字，不再写一份正文。
create function note_body_text(body text, sheet text) returns text
language sql immutable parallel safe as $$
    select case when body <> '' or sheet is null then body else coalesce((
        select string_agg(concat_ws(E'\n', q->>'topic', q->>'stem', q->>'options',
                                   q->>'steps', q->>'answer', q->>'concepts', q->>'studentWork', q->>'review'),
                          E'\n\n' order by position)
        from jsonb_array_elements(sheet::jsonb->'questions') with ordinality as questions(q, position)
    ), '') end
$$;
