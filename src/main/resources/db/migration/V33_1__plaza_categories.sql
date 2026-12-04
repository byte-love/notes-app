alter table note_category add column plaza_kind varchar(16);
create unique index uq_note_category_plaza on note_category(owner_id,plaza_kind);
-- 只补广场副本中仍未归类的条目。已有个人归类的副本沿用现状。
do $$
declare
    dest bigint;
    label text;
    entry record;
begin
    for entry in select distinct owner_id,kind from content_item where copied_from_id is not null and category_id is null and deleted_at is null loop
        label := case entry.kind when 'BAGU' then '八股' when 'PROJECT' then '项目' when 'ALGO' then '算法' when 'INTERVIEW' then '面试' else '闪念' end;
        select id into dest from note_category where owner_id=entry.owner_id and plaza_kind is null
            and ((builtin and kind=entry.kind) or name=label)
            order by (builtin and kind=entry.kind) desc,sort_order,id limit 1;
        if dest is null then
            insert into note_category(owner_id,slug,name,kind,sort_order,builtin)
            select entry.owner_id,'plaza-'||gen_random_uuid(),label,entry.kind,coalesce(max(sort_order),-1)+1,false
            from note_category where owner_id=entry.owner_id returning id into dest;
        end if;
        update note_category set plaza_kind=entry.kind where id=dest;
        update content_item set category_id=dest where owner_id=entry.owner_id and kind=entry.kind and copied_from_id is not null and category_id is null and deleted_at is null;
    end loop;
end $$;
