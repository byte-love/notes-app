package cn.bytelove.notes.web;

import cn.bytelove.notes.repo.ContentItemRepository;
import cn.bytelove.notes.service.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Instant;
import java.util.*;
import java.util.function.IntConsumer;

@Service
public class NoteArchiveService {
    private final JdbcTemplate db;
    private final ExportDocuments documents;
    private final ContentItemRepository items;
    private final ObjectMapper mapper;
    private final EntityManager em;

    public NoteArchiveService(JdbcTemplate db, ExportDocuments documents, ContentItemRepository items,
                              ObjectMapper mapper, EntityManager em) {
        this.db=db;
        this.documents=documents;
        this.items=items;
        this.mapper=mapper;
        this.em=em;
    }

    record Entry(long id, String title, long category, String categoryName, boolean folder, Long supplement) {}
    record Options(String scope, Long category, Set<Long> ids, String format, boolean pictures,
                   boolean annotations, boolean hidden, boolean encrypted, char[] password) {
        boolean backup() { return "backup".equals(scope); }
        boolean pdf() { return !backup() && "pdf".equals(format); }
        void clear() { if (password != null) Arrays.fill(password,'\0'); }
    }

    List<Entry> catalog(long owner) {
        return db.query("""
                select i.id,i.title,coalesce(c.id,0),coalesce(c.name,'未分类'),i.is_folder,i.supplement_of_id
                from content_item i left join note_category c on c.id=i.category_id and c.owner_id=i.owner_id
                where i.owner_id=? and i.deleted_at is null order by c.sort_order,c.id,i.updated_at desc,i.id
                """,(r,n)->new Entry(r.getLong(1),r.getString(2),r.getLong(3),r.getString(4),
                r.getBoolean(5),r.getObject(6,Long.class)),owner);
    }

    static List<Entry> select(List<Entry> all, Options o) {
        var result = all.stream().filter(e -> o.backup() || !e.folder && switch(o.scope) {
            case "all" -> e.supplement == null;
            case "category" -> Objects.equals(o.category,e.category) && e.supplement == null;
            case "selected" -> o.ids != null && o.ids.contains(e.id);
            default -> false;
        }).toList();
        if (result.isEmpty() || ("selected".equals(o.scope) && result.size()!=o.ids.size()))
            throw new IllegalArgumentException("请重新选择本人的有效笔记。");
        return result;
    }

    // Read raw source independently from the human-readable Markdown projection.
    private static final String METADATA = """
            select jsonb_build_object(
              'note',jsonb_build_object('id',i.id,'slug',i.slug,'title',i.title,'summary',i.summary,
                'body',i.body,'study_sheet',i.study_sheet,'kind',i.kind,'rating',i.rating,'visibility',i.visibility,
                'recommended',i.recommended,'created_at',i.created_at,'updated_at',i.updated_at,
                'is_folder',i.is_folder,'parent_id',i.parent_id,'sort_order',i.sort_order,
                'category_id',i.category_id,'supplement_of_id',i.supplement_of_id,'copied_from_id',i.copied_from_id),
              'project',(select doc from project_meta where item_id=i.id),
              'domain',(select to_jsonb(d)-'owner_id' from library_domain d where item_id=i.id and owner_id=i.owner_id),
              'tags',array(select tag from content_tag where item_id=i.id order by score desc),
              'labels',array(select label from note_personal_label where item_id=i.id and owner_id=i.owner_id),
              'favorite',exists(select from content_star where item_id=i.id and user_id=i.owner_id),
              'annotations',array(select to_jsonb(a)-'user_id' from content_comment a where a.item_id=i.id
                   and a.user_id=i.owner_id and a.deleted_at is null and entry_kind='ANNOTATION' order by a.id),
              'highlights',array(select to_jsonb(h)-'user_id' from content_highlight h where h.item_id=i.id
                   and h.user_id=i.owner_id and h.deleted_at is null),
              'bookmarks',array(select to_jsonb(b)-'user_id' from content_bookmark b where b.item_id=i.id and b.user_id=i.owner_id),
              'reading',array(select to_jsonb(p)-'user_id' from reading_position p where p.item_id=i.id and p.user_id=i.owner_id)
            )::text from content_item i where i.owner_id=? and i.id=? and i.deleted_at is null
            """;

    private void originals(long owner, Entry e, NoteZip zip, String base, Map<String,String> paths) throws IOException {
        var meta = mapper.readTree(db.queryForObject(METADATA,String.class,owner,e.id));
        var pages = new ArrayList<String>();
        for (var page : db.query("""
                select p.page_number,p.content_type from study_source_page p join content_item i on i.id=p.note_id
                where p.note_id=? and i.owner_id=? and i.deleted_at is null order by p.page_number
                """,(r,n)->Map.entry(r.getInt(1),r.getString(2)),e.id,owner)) {
            String ext = switch (page.getValue()) {
                case "image/png" -> "png";
                case "image/jpeg" -> "jpg";
                case "image/webp" -> "webp";
                default -> "bin";
            };
            String name = "原卷/"+page.getKey()+"."+ext;
            zip.put(base+name,db.queryForObject("select image from study_source_page where note_id=? and page_number=?",
                    byte[].class,e.id,page.getKey()));
            pages.add(name);
        }
        zip.put(base+"metadata.json",mapper.writeValueAsBytes(Map.of("data",meta,"images",paths,"pages",pages)));
    }

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public int backup(long owner, Options o, Path path, IntConsumer progress) throws IOException, InterruptedException {
        return write(owner,o,select(catalog(owner),o),path,progress);
    }

    int write(long owner, Options o, List<Entry> entries, Path path, IntConsumer progress)
            throws IOException, InterruptedException {
        var manifest = new LinkedHashMap<String,Object>();
        var files = new ArrayList<Object>();
        var index = new StringBuilder("# 笔记索引\n");
        var warnings = new ArrayList<String>();
        manifest.put("version",1);
        manifest.put("created",Instant.now().toString());
        manifest.put("backup",o.backup());
        if (o.backup()) manifest.put("categories",db.queryForList("""
                select id,name,slug,kind,sort_order,builtin,created_at,plaza_kind from note_category
                where owner_id=? order by sort_order,id
                """,owner));
        var viewer = new VisibilityService.Viewer(owner,false,true);
        int done=0;
        long previous=-1;
        try (var zip = new NoteZip(path,o.password)) {
            for (Entry e : entries) {
                if (Thread.interrupted()) throw new InterruptedException();
                String base = "笔记/"+zip.segment(e.categoryName,e.category)+"/"+zip.segment(e.title,e.id)+"/";
                var item = items.findById(e.id).filter(i->Objects.equals(i.getOwnerId(),owner))
                        .orElseThrow(()->new IOException("note changed"));
                var missing = new ArrayList<String>();
                var doc = documents.prepare(item,o.backup() || o.pictures,false,o.backup() || o.annotations,
                        o.backup() || o.hidden,false,viewer,missing);
                String name = base+(o.pdf() ? "笔记.pdf" : "笔记.md");
                if (o.pdf()) {
                    documents.slot.acquire();
                    try { zip.put(name,documents.pdf(doc.file(),doc.title(),doc.byline())); }
                    finally { documents.slot.release(); }
                } else {
                    zip.put(name,doc.file().markdown());
                    for (var asset : doc.file().assets().entrySet()) zip.put(base+asset.getKey(),asset.getValue());
                }
                if (o.backup()) {
                    originals(owner,e,zip,base,doc.file().imagePaths());
                    em.clear();
                }
                if (previous!=e.category) {
                    index.append("\n## ").append(NoteExport.literal(e.categoryName)).append("\n\n");
                    previous=e.category;
                }
                index.append("- [").append(NoteExport.literal(e.title.replaceAll("\\R"," "))).append("](<")
                        .append(name).append(">)").append(e.folder?" · 目录":e.supplement!=null?" · 补充卡片":"").append('\n');
                for (String problem : missing) warnings.add(name+" · "+(o.backup()?problem:"有配图未导出"));
                files.add(Map.of("file",name,"title",e.title,"category",e.categoryName,"missing",missing.size()));
                progress.accept(++done);
            }
            manifest.put("files",files);
            manifest.put("warnings",warnings.size());
            zip.put("manifest.json",mapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(manifest));
            zip.put("笔记索引.md",index.toString().getBytes(StandardCharsets.UTF_8));
            if (!warnings.isEmpty()) zip.put("缺失清单.txt",String.join("\n",warnings).getBytes(StandardCharsets.UTF_8));
            String readme = """
                    解压整个文件夹，从「笔记索引.md」打开笔记，移动时请保留相对目录。
                    manifest.json 是文件清单。可在解压目录运行 sha256sum -c SHA256SUMS 校验所有文件。
                    如有「缺失清单.txt」，请核对其中列出的图片或旧版文字。外部图片不会自动下载。
                    """ + (o.backup() ? """
                    私人备份，请勿直接转发。metadata.json 包含原始正文、分类与层级、个人标记、项目及试卷数据。
                    images 中的图片按相对路径引用，原卷单独存放。加密包用编号命名，标题见索引。
                    仅包含本人当前有效笔记与目录，不包含回收站、历史版本、评论、账号凭据和对话。暂不支持一键恢复。
                    """ : "这是批量导出的阅读副本，不包含原始备份数据。\n");
            zip.put("使用说明.txt",readme.getBytes(StandardCharsets.UTF_8));
            zip.finish();
        }
        return warnings.size();
    }
}
