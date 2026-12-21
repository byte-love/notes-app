"""Run against a fresh, private fixture or the loopback test app. No production URLs or model calls."""
import os
import re
import secrets
import subprocess
import sys
import time
from html import unescape
from pathlib import Path

import bcrypt
import requests

STAGE = sys.argv[1:] == ["--test-site"]
if not __debug__ or (not STAGE and sys.argv[1:] != ["--fixture"]):
    raise SystemExit("choose --fixture or --test-site")
base = "http://127.0.0.1:" + ("8082" if STAGE else "18263") + "/app"
database = "notes_test" if STAGE else "ops_fixture"
command = (["docker","exec","-i","notes-pg","psql","-U","notes_dev"] if STAGE else ["psql"]) + [
    "-XqAt", "-v","ON_ERROR_STOP=1","-d",database]


def sql(query):
    result = subprocess.run(command, input="set time zone 'Asia/Shanghai';\n"+query,
                            text=True, capture_output=True, check=True)
    return result.stdout.strip()


def client():
    s = requests.Session()
    s.trust_env = False
    return s


def req(s, path, expected=200, **params):
    r = s.request("POST" if params else "GET",base+path,allow_redirects=False,timeout=15,**params)
    assert r.status_code == expected, (path.split("?")[0], r.status_code)
    return r


def csrf(page):
    return unescape(re.search(r'<meta name="_csrf" content="([^"]+)"',page.text)[1])


def login(name, password):
    s = client()
    token = csrf(req(s,"/login"))
    dest = req(s,"/login",302,data=dict(username=name,password=password,_csrf=token))
    assert "/login" not in dest.headers["Location"]
    return s


def verify():
    assert sql("select current_database()")==database
    assert sql("select count(*) from account_activity where false")=="0"
    guest = req(client(),"/admin/operations",302)
    assert "/login" in guest.headers["Location"] and "ops-users" not in guest.text
    owner = login("owner",os.environ["OPS_FIXTURE_LOGIN"]) if os.getenv("OPS_FIXTURE_LOGIN") else None
    dashboard = "/admin/operations"
    def panel(days=30):
        page = req(owner,dashboard+"?days="+str(days))
        assert "no-store" in page.headers["Cache-Control"]
        assert 'ops-tab' in page.text and 'id="ops-users"' in page.text
        assert len(re.findall(r'<tr>',page.text.split('id="ops-days"')[1].split('</tbody>')[0])) == days
        return page.text
    if owner:
        for days in [7,30,90]:
            panel(days)
        req(owner,dashboard+"?days=42",400)
        print("guest redirect, owner navigation, private responses, 7/30/90 days OK",flush=True)
    name = "opscheck"+secrets.token_hex(8)
    password = secrets.token_urlsafe(24)
    hashed = bcrypt.hashpw(password.encode(),bcrypt.gensalt(rounds=10,prefix=b"2a")).decode()
    admin = name+"a"
    uid,aid = map(int,sql(f"""insert into app_user(username,password_hash,display_name,role)
        values ('{name}','{hashed}','fixture','USER'),('{admin}','{hashed}','fixture','ADMIN') returning id;""").splitlines())
    try:
        s = login(name,password)
        for session in [s, login(admin,password)]:
            for path in [dashboard,dashboard+"?days=7",dashboard+"/data"]:
                denied = req(session,path,403)
                assert "ops-users" not in denied.text and "ops-tab" not in denied.text
            assert 'ops-tab' not in req(session,"/admin").text
        print("ordinary and non-owner admin denied, no navigation or data OK",flush=True)
        daily = f" from account_activity where user_id={uid} and day=current_date"
        logged = sql("select last_login"+daily)
        assert logged
        page = req(s,"/library/all")
        token = csrf(page)
        assert sql("select last_visit>last_login"+daily)=="t"
        last = sql("select last_visit"+daily)
        req(s,"/api/study/stats")
        req(s,"/csrf")
        assert sql("select last_visit"+daily)==last
        req(s,"/activity/pulse",403,data=dict(account=admin,_csrf=token))
        req(s,"/activity/pulse",204,data=dict(account=name,_csrf=token))
        req(s,"/api/study/tick",403,data=dict(account=admin,_csrf=token,category="notes",seconds=1))
        for i in range(2):
            req(s,"/api/study/tick",204,data=dict(account=name,_csrf=token,category="notes",seconds=8))
        assert 8 <= int(sql(f"select sum(seconds) from study_time where user_id={uid}")) <= 9
        print("login, visit, polling, stale tab, overlapping study batches OK",flush=True)
        marker = "private"+secrets.token_hex(10)
        req(s,"/admin/write",302,data=dict(_csrf=token,title=marker,body=marker,kind="NOTE"))
        nid = int(sql(f"select id from content_item where owner_id={uid}"))
        slug = sql(f"select slug from content_item where id={nid} and owner_id={uid}")
        assert re.fullmatch(r"note-[a-f0-9-]+",slug)
        req(s,"/c/uncategorized/"+slug)
        assert sql("select last_read is not null"+daily)=="t"
        assert sql(f"select count(*) from content_item where owner_id={uid} and copied_from_id is null and deleted_at is null")=="1"
        req(s,"/quest")
        req(s,f"/admin/{nid}/export",400,data=dict(_csrf=token,format="invalid"))
        req(s,f"/admin/{nid}/export",data=dict(_csrf=token,format="md"))
        for endpoint in ["/api/agent/chat","/api/agent/chat/stream"]:
            r=req(s,endpoint,headers={"X-CSRF-TOKEN":token},
                  json=dict(messages=[dict(role="user",content="怎么开启自动朗读？")]))
            assert '"local"' in r.text
        assert sql("select last_login"+daily)==logged
        count=sql("select chats,dictations,exports,learning"+daily)
        print("feature counts for synthetic account",count,flush=True)
        assert count=="2|0|1|1"
        if owner:
            html=panel()
            assert marker not in html and hashed not in html and admin not in html
            row=html.split(">"+name+"</td>")[1].split("</tr>")[0]
            assert row.count("<td>1</td>")==2 and "—" not in row
        assert sql(f"select count(*) from account_activity where user_id={uid}")=="1"
        assert sql(f"select count(*) from account_activity where user_id={aid}")=="0"
        assert sql("select count(*) from account_activity join app_user on id=user_id where username='owner'")=="0"
        print("per-user totals, timestamps, account isolation OK. Owner report tested:", bool(owner))
    finally:
        assert sql(f"""delete from app_user where (id,username) in (({uid},'{name}'),({aid},'{admin}'));
            select count(*) from app_user where id in ({uid},{aid});""")=="0"
        print("both fixture accounts removed",flush=True)


if __name__ == "__main__":
    verify()
