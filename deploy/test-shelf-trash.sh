#!/bin/bash
# 构建应用后设置临时本机 PostgreSQL 的 PGPORT、PGUSER、PGPASSWORD。
set -euo pipefail
cd "$(dirname "$0")/.."
kit="$(cd ../.. && pwd -P)"
out=$(mktemp -d)
trap 'rm -rf -- "$out"' EXIT
java_home="${JAVA_HOME:-$kit/runtime/java-home}"
cp="target/classes:$(find "$kit/tools/maven-repo" -name '*.jar' | paste -sd ':' -)"
"$java_home/bin/javac" -proc:none -encoding UTF-8 -cp "$cp" -d "$out" deploy/TrashServiceTest.java
"$java_home/bin/java" -cp "$out:$cp" cn.bytelove.notes.service.TrashServiceTest
