#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
kit="$(cd ../.. && pwd -P)"
java_home="${JAVA_HOME:-$kit/runtime/java-home}"
cp="target/classes:$(find "$kit/tools/maven-repo" -name '*.jar' | paste -sd ':' -)"
"$java_home/bin/javac" -proc:none -encoding UTF-8 -cp "$cp" -d target deploy/note-export/Check.java deploy/note-export/ArchiveCheck.java
"$java_home/bin/java" -ea -cp "target:$cp" Check
"$java_home/bin/java" -ea -cp "target:$cp" cn.bytelove.notes.web.ArchiveCheck
unzip -t target/export-test.zip
