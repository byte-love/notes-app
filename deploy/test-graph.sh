#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
kit="$(cd ../.. && pwd -P)"
out=$(mktemp -d)
java_home="${JAVA_HOME:-$kit/runtime/java-home}"
cp="target/classes:$(find "$kit/tools/maven-repo" -name '*.jar' | paste -sd ':' -)"
"$java_home/bin/javac" -proc:none -encoding UTF-8 -cp "$cp" -d "$out" deploy/GraphCheck.java
python="${PYTHON:-python3}"
export NOTES_GRAPH_SECRET="$("$python" -c 'import secrets; print(secrets.token_hex(32))')"
export LANGSMITH_TRACING=false LANGCHAIN_TRACING_V2=false
"$python" -B agent/test_server.py "$out/port" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true; rm -rf "$out"' EXIT
for i in {1..100}; do
    if [ -s "$out/port" ]; then break; fi
    kill -0 "$pid"
    sleep .1
done
"$java_home/bin/java" -cp "$out:$cp" GraphCheck "$(cat "$out/port")"
