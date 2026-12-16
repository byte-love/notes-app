"""Local Fun-ASR protocol fixture. No account or external requests."""
import json
import pathlib
import subprocess
import sys
import threading
from websockets.sync.server import serve

def session(ws):
    assert ws.request.headers["Authorization"]=="Bearer sk-local-fixture"
    req=json.loads(ws.recv())
    task=req["header"]["task_id"]
    assert req["header"]["action"]=="run-task"
    assert req["payload"]["model"]=="fun-asr-realtime"
    assert req["payload"]["parameters"]=={"format":"pcm","sample_rate":16000}
    def event(kind, **sentence):
        message=json.dumps({"header":{"task_id":task,"event":kind},
                           "payload":{"output":{"sentence":sentence}}})
        ws.send([message[:15],message[15:]])
    event("task-started")
    for i in range(8):
        assert len(ws.recv())==3200
        if i==0: event("result-generated",sentence_id=1,text="第一",sentence_end=False)
        if i==2: event("result-generated",sentence_id=1,text="第一句。",sentence_end=True)
        if i==4: event("result-generated",heartbeat=True,sentence_id=0,text="跳过")
    assert json.loads(ws.recv())["header"]["action"]=="finish-task"
    event("result-generated",sentence_id=2,text="第二句。",sentence_end=True)
    event("task-finished")

with serve(session, "127.0.0.1", 0) as server:
    t=threading.Thread(target=server.serve_forever,daemon=True)
    t.start()
    try:
        subprocess.run(sys.argv[1:]+[str(server.socket.getsockname()[1])],check=True,timeout=20)
    finally:
        server.shutdown()
