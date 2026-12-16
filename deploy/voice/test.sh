#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
kit="$(cd ../.. && pwd -P)"
java_home="${JAVA_HOME:-$kit/runtime/java-home}"
cp="target/classes:$(find "$kit/tools/maven-repo" -name '*.jar' | paste -sd ':' -)"
mkdir -p target/voice-tests
"$java_home/bin/javac" -proc:none -encoding UTF-8 -cp "$cp" -d target/voice-tests deploy/voice/*.java
java=("$java_home/bin/java" -ea -cp "target/voice-tests:$cp")
"${java[@]}" cn.bytelove.notes.web.PacketCheck
"${java[@]}" cn.bytelove.notes.service.SpeechCheck
python3 deploy/voice/protocol.py "${java[@]}" cn.bytelove.notes.service.AsrCheck
node --test deploy/voice/voice.test.mjs
