import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.*;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.context.annotation.*;
import cn.bytelove.notes.service.AccountSeeder;
import cn.bytelove.notes.config.AppProperties;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import cn.bytelove.notes.web.AgentController;
import cn.bytelove.notes.web.AgentDirectory;
import cn.bytelove.notes.web.AgentDirectory.Page;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.util.*;

/** Test database only. Run within a rollback-only transaction, no model key required. */
public class DirectoryCheck {
    private final JdbcTemplate db;
    private final AgentDirectory service;
    private final ObjectMapper mapper;
    static final Page HERE = new Page("category:note",null,null);
    record Account(String username,long id) {
        UsernamePasswordAuthenticationToken auth() {
            return UsernamePasswordAuthenticationToken.authenticated(username,null,List.of());
        }
    }
    DirectoryCheck(JdbcTemplate db, AgentDirectory service, ObjectMapper mapper) {
        this.db=db;
        this.service=service;
        this.mapper=mapper;
    }
    static void check(boolean ok, String label) {
        if (!ok) throw new AssertionError(label);
    }
    Account seed(boolean second) {
        check(TransactionSynchronizationManager.isActualTransactionActive() &&
                Boolean.TRUE.equals(db.queryForObject("select current_database()='notes_test'",Boolean.class)), "test transaction required");
        String name="dir_test_"+UUID.randomUUID();
        long id=db.queryForObject("insert into app_user(username,password_hash,display_name,role) values(?,'!','目录验收','USER') returning id",Long.class,name);
        long cat=db.queryForObject("insert into note_category(owner_id,slug,name,kind) values(?,'note','个人笔记','NOTE') returning id",Long.class,id);
        if (second) {
            db.update("insert into note_category(owner_id,slug,name,kind) values(?,'private-b','备用分类','NOTE')",id);
            db.update("insert into content_item(owner_id,category_id,kind,slug,title,body,visibility) values(?,?,'NOTE','shared-1','春游路线','乙组专属，计划去海岛观星。','PRIVATE'),(?,?,'NOTE','only-b','乙组独有','看鲸鱼','PRIVATE')",id,cat,id,cat);
            return new Account(name,id);
        }
        long other=db.queryForObject("insert into note_category(owner_id,slug,name,kind) values(?,'bagu','八股','BAGU') returning id",Long.class,id);
        db.update("insert into content_item(owner_id,category_id,kind,slug,title,body,visibility) select ?,?,'BAGU','interview-'||n,'面试练习'||n,'八股干扰项，讨论线程池','PRIVATE' from generate_series(1,40) n",id,other);
        String[] titles={"春游路线","厨房实验","智能体分工","晨跑记录","雨天摄影","每周预算"};
        String[] bodies={"周六从北门出发去竹林徒步，带两瓶水。","用酸奶和蓝莓做冷藏蛋糕，冷藏四小时。","路由助手负责分类，专家助手查资料，最后复核来源。","每周慢跑三次，每次三公里，跑后拉伸。","在雨后用倒影构图，采用低机位拍摄路灯。","每周餐费预算三百元，交通费五十元。"};
        for(int i=0;i<titles.length;i++) {
            long note=db.queryForObject("insert into content_item(owner_id,category_id,kind,slug,title,body,visibility,rating,updated_at) values(?,?,'NOTE',?,?,?,'PRIVATE',?,now()-?*interval '1 minute') returning id",Long.class,id,cat,"shared-"+(i+1),titles[i],bodies[i],i==2?3:0,i);
            if(i==2) {
                db.update("insert into content_star(user_id,item_id) values(?,?)",id,note);
                db.update("insert into note_personal_label(owner_id,item_id,label) values(?,?,'归档')",id,note);
            }
        }
        db.update("insert into content_item(owner_id,category_id,kind,slug,title,body,visibility,deleted_at) values(?,?,'NOTE','deleted','回收站','已删除','PRIVATE',now())",id,cat);
        return new Account(name,id);
    }

    Map<String,Object> call(Account account, Page page, String tool, Map<String,?> args) {
        return service.lookup(account.id(),page,tool,mapper.valueToTree(args),new LinkedHashMap<>());
    }
    void checkIsolation(Account a, Account b, AgentController controller) {
        check(service.target(a.id(),new Page("view:all",null,null),"我的个人笔记有哪些笔记？").equals(HERE),"named category");
        check(service.target(a.id(),HERE,"这里的备用分类是什么？").equals(HERE),"here");
        var first=call(a,HERE,"get_note_summaries",Map.of("owner",b.id()));
        check(first.get("total").equals(6) && first.toString().contains("竹林") && !first.toString().contains("乙组"),"six owned notes");
        var second=call(b,HERE,"get_note_summaries",Map.of("userId",a.id()));
        check(second.get("total").equals(2) && second.toString().contains("海岛") && !second.toString().contains("竹林"),"same category and slug");
        for(String foreign:List.of("only-b","interview-1","deleted","nonexistent"))
            check(call(a,HERE,"read_notes",Map.of("slugs",List.of("shared-1",foreign))).containsKey("error"),"foreign or out of scope batch");
        check(call(a,HERE,"read_notes",Map.of("slugs",List.of("shared-1","shared-2"))).toString().contains("蓝莓"),"batch");
        check(call(a,HERE,"list_notes",Map.of("scope","category:private-b")).containsKey("error"),"foreign category");
        check(call(a,HERE,"list_notes",Map.of("query","线程池")).get("total").equals(0),"scope search");
        check(call(a,HERE,"list_notes",Map.of("query","蓝莓")).get("total").equals(1),"body search");
        var stars=new Page("view:all","star",null);
        check(call(a,stars,"list_notes",Map.of("query","蓝莓蛋糕")).get("total").equals(0),"no expansion by default");
        check(call(a,stars,"list_notes",Map.of("scope","view:all","expanded",true,"query","蓝莓蛋糕")).get("total").equals(1),"consented expansion");
        check(call(a,new Page("view:stars",null,null),"list_notes",Map.of()).get("total").equals(1),"stars");
        check(call(a,new Page("view:ai","3","归档"),"list_notes",Map.of()).get("total").equals(1),"area rate tag");
        check(call(a,new Page("view:all",null,null),"list_notes",Map.of("offset",40)).get("results") instanceof List<?> l && l.size()==6,"paging");
        check(call(a,null,"list_notes",Map.of()).containsKey("error"),"no widening");
        try {
            controller.checkAccount(b.username(),a.auth());
            throw new AssertionError("stale user session accepted");
        } catch(org.springframework.web.server.ResponseStatusException e) {
            check(e.getStatusCode().value()==409,"stale tab");
        }
        var ids = db.queryForList("select id from content_item where owner_id=? and slug in ('shared-1','shared-2','shared-3') order by slug",Long.class,a.id());
        Long foreignId = db.queryForObject("select id from content_item where owner_id=? and slug='shared-1'",Long.class,b.id());
        Long deletedId = db.queryForObject("select id from content_item where owner_id=? and slug='deleted'",Long.class,a.id());
        var selected=new Page("selection:search",null,null,List.of(ids.get(2),ids.get(0)));
        var refs=new LinkedHashMap<String,Map<String,String>>();
        var scoped=service.lookup(a.id(),selected,"get_note_summaries",mapper.valueToTree(Map.of("scope","view:all")),refs);
        check(scoped.get("total").equals(2) && refs.size()==2 && scoped.toString().indexOf("智能体分工")<scoped.toString().indexOf("春游路线"),"search order");
        check(call(a,selected,"read_notes",Map.of("slugs",List.of("shared-2"))).containsKey("error"),"outside search");
        check(call(b,selected,"list_notes",Map.of()).containsKey("error"),"same slug other owner");
        for(long rejected:List.of(deletedId,foreignId,ids.get(0))) {
            var forged=new Page("selection:previous",null,null,List.of(ids.get(0),rejected));
            check(call(a,forged,"get_note_summaries",Map.of()).containsKey("error"),"mixed, duplicate or stale ids");
            var batch = new Page("selection:batch",null,null,forged.ids());
            check(call(a,batch,"get_note_summaries",Map.of()).containsKey("error"),"invalid continuation");
        }
        System.out.println("PASS selected list isolation, mixed IDs, order, stale selection");
        System.out.println("PASS directory isolation, scope, filters, paging and stale account");
    }
}

@Configuration(proxyBeanMethods=false)
@EnableAutoConfiguration
@EnableConfigurationProperties(AppProperties.class)
@EnableJpaRepositories(basePackages="cn.bytelove.notes.repo",bootstrapMode=org.springframework.data.repository.config.BootstrapMode.LAZY)
@EntityScan("cn.bytelove.notes.domain")
@ComponentScan(basePackages="cn.bytelove.notes.service",excludeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes={AccountSeeder.class}))
@Import({AgentController.class, cn.bytelove.notes.web.AgentDirectory.class})
class DirectoryChecksMain {
    public static void main(String[] args) throws Exception {
        String url=System.getenv("SPRING_DATASOURCE_URL");
        if(url==null || !url.matches("jdbc:postgresql://(127[.]0[.]0[.]1|localhost):5432/notes_test(\\?.*)?") || !"17994".equals(System.getenv("NOTES_GRAPH_PORT"))) throw new IllegalStateException("dev only");
        var app=new SpringApplication(DirectoryChecksMain.class);
        app.setWebApplicationType(WebApplicationType.NONE);
        try(var context=app.run("--spring.flyway.enabled=false","--spring.sql.init.mode=never","--spring.jpa.hibernate.ddl-auto=none","--spring.datasource.hikari.maximum-pool-size=2","--spring.datasource.hikari.minimum-idle=0","--spring.main.lazy-initialization=true","--spring.main.banner-mode=off","--logging.level.root=WARN","--logging.level.cn.bytelove.notes.service.GraphClient=INFO")){
            var jdbc=context.getBean(JdbcTemplate.class);
            if(!jdbc.queryForObject("select current_database()='notes_test'",Boolean.class)) throw new IllegalStateException();
            var test = new DirectoryCheck(jdbc, context.getBean(AgentDirectory.class), context.getBean(ObjectMapper.class));
            var tx = new TransactionTemplate(context.getBean(PlatformTransactionManager.class));
            tx.executeWithoutResult(status -> {
                status.setRollbackOnly();
                test.checkIsolation(test.seed(false),test.seed(true),context.getBean(AgentController.class));
            });
        }
    }
}
