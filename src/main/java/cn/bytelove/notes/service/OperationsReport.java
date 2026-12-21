package cn.bytelove.notes.service;

import java.sql.Timestamp;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OperationsReport {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZONE);
    private final JdbcTemplate db;
    public OperationsReport(JdbcTemplate db) { this.db = db; }

    // Keep the same population and definition of an independent note in every panel.
    private static final String USERS = """
        with users as (select id,username,created_at,(created_at at time zone 'Asia/Shanghai')::date joined
          from app_user where enabled and role='USER' and lower(username)<>'owner'),
        notes as (select i.owner_id uid,(i.created_at at time zone 'Asia/Shanghai')::date as day,
                         i.copied_from_id is not null copied
          from content_item i join users u on i.owner_id=u.id where not i.is_folder and i.deleted_at is null
          and i.supplement_of_id is null and i.slug !~ '^interview-start-session-token-u[0-9]+(-[0-9]+)?$'
          and (i.study_sheet is not null or i.body ~ '[^[:space:]]')),
        activity as (select a.* from account_activity a join users u on u.id=a.user_id),
        study as (select s.* from study_time s join users u on u.id=s.user_id)
        """;

    public record Person(String name, String joined, String login, String visit, String reading,
                         int days, long notes, String status, String tone) {}
    public record Metric(String title, String value) {}
    public record Feature(String title, long users, long uses) {}
    public record Day(String date, int active, int signups, int notes, long seconds) {}
    public record Summary(int span, String since, String asOf, List<Metric> totals, List<Person> people,
                          List<Day> trend, List<Feature> features, String retention) {}

    private static String time(Timestamp t) {
        return t == null ? "—" : TIME.format(t.toInstant());
    }

    private static int state(Timestamp visit, Instant now, LocalDate today) {
        if (visit == null) return 5;
        if (visit.toInstant().isAfter(now.minusSeconds(300))) return 0;
        LocalDate day = visit.toInstant().atZone(ZONE).toLocalDate();
        return day.equals(today) ? 1 : day.isAfter(today.minusDays(7)) ? 2
                : day.isBefore(today.minusDays(30)) ? 4 : 3;
    }

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Summary summary(int span) {
        Instant now = Instant.now();
        LocalDate today = now.atZone(ZONE).toLocalDate();
        LocalDate from = today.minusDays(span-1L);
        Timestamp start = db.queryForObject("select started_at from activity_start",Timestamp.class);
        String[] states = {"刚刚活跃","今日活跃","近期活跃","暂未活跃","长期未访问","暂无记录"};
        String[] tones = {"live","today","recent","quiet","away","unknown"};
        var people = db.query(USERS + """
            select username,created_at,login,visit,read_at,coalesce(days,0) as days,coalesce(total,0) total
            from users u left join (
                select user_id,max(last_login) login,max(last_visit) visit,max(last_read) read_at,
                       count(*) filter(where day>=?) as days from activity group by user_id
            ) x on x.user_id=u.id left join (
                select uid,count(*) total from notes where not copied group by uid
            ) n on n.uid=u.id order by visit desc nulls last,created_at desc
            """,(rs,n) -> {
                Timestamp visit = rs.getTimestamp("visit");
                int s = state(visit,now,today);
                return new Person(rs.getString("username"),time(rs.getTimestamp("created_at")),
                    time(rs.getTimestamp("login")),time(visit),time(rs.getTimestamp("read_at")),
                    rs.getInt("days"),rs.getLong("total"),states[s],tones[s]);
            },from);
        var trend = db.query(USERS + """
            select (?::date + g)::text d,coalesce(active,0),coalesce(signups,0),coalesce(written,0),coalesce(seconds,0)
            from generate_series(0,? - 1) g
            left join (select day,count(*) active from activity where day>=? group by day) a on a.day=?::date+g
            left join (select joined,count(*) signups from users group by joined) u on u.joined=?::date+g
            left join (select day,count(*) written from notes where not copied group by day) n on n.day=?::date+g
            left join (select day,sum(seconds) as seconds from study where day>=? group by day) s on s.day=?::date+g
            order by g
            """,(rs,n) -> new Day(rs.getString(1),rs.getInt(2),rs.getInt(3),rs.getInt(4),rs.getLong(5)),
            from,span,from,from,from,from,from,from);
        long[] totals = db.queryForObject(USERS + """
            select count(distinct user_id) filter(where day>=?),count(distinct user_id),
                (select count(*) from notes where not copied),(select coalesce(sum(seconds),0) from study)
            from activity where day>=?
            """,(rs,n) -> new long[]{rs.getLong(1),rs.getLong(2),rs.getLong(3),rs.getLong(4)},
                today.minusDays(6),today.minusDays(29));
        // Only fully observed cohorts. Do not count today's incomplete seventh day.
        long[] cohort = db.queryForObject(USERS + """
            select count(a.user_id),count(*) from users u
             left join activity a on a.user_id=u.id and a.day=u.joined+7
             where u.created_at>=? and u.joined between ? and ?
            """,(rs,n) -> new long[]{rs.getLong(1),rs.getLong(2)},start,today.minusDays(37),today.minusDays(8));
        Day last = trend.getLast();
        String retention = cohort[1]==0 ? "—" : String.format(Locale.ROOT,"%.1f%%",100.0*cohort[0]/cohort[1]);
        var cards = List.of(new Metric("注册用户",""+people.size()),new Metric("今日活跃",""+last.active()),
            new Metric("近 7 天活跃",""+totals[0]),new Metric("近 30 天活跃",""+totals[1]),
            new Metric("今日新增",""+last.signups()),new Metric("自建笔记",""+totals[2]),
            new Metric("累计学习",totals[3]/3600+" 时 "+totals[3]%3600/60+" 分"),
            new Metric("第 7 日留存",retention));
        var features = db.query(USERS + """
            , counts as (
                select uid,case when copied then 2 else 1 end feature,count(*) uses from notes
                where day>=? group by uid,copied
                union all
                select user_id,f,v from activity cross join lateral
                    (values (3,chats),(4,dictations),(5,exports),(6,learning)) t(f,v)
                    where day>=? and v>0)
            select name,count(distinct uid),coalesce(sum(uses),0) from
              (values (1,'新建笔记'),(2,'知识广场加入'),(3,'AI 对话'),(4,'语音输入'),(5,'笔记导出'),(6,'学习中心')) m(i,name)
            left join counts on feature=i group by i,name order by i
            """,(rs,n) -> new Feature(rs.getString(1),rs.getLong(2),rs.getLong(3)),from,from);
        return new Summary(span,time(start),TIME.format(now),cards,people,trend,features,
                cohort[1]==0 ? "暂没有满 7 个完整自然日的注册用户" : cohort[0]+" / "+cohort[1]+" 人");
    }
}
