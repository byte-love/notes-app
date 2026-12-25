#!/usr/bin/env bash
# Render only code and units to an empty staging directory. Never copy either database.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd -P)
out=${1:?Provide a new staging directory}
mkdir "$out"
out=$(cd "$out" && pwd -P)
cd "$root"
mkdir "$out/agent" "$out/rag" "$out/systemd"
prod_file() {
 sed -e 's/notes_test/notes/g' -e 's/notes_rag_dev/notes_rag_prod/g' -e 's/notes-rag-dev/notes-rag-prod/g' -e 's/notes-vector-dev/notes-vector-prod/g' -e 's/notes-agent-dev/notes-agent-prod/g' -e 's/notes-app-dev/notes-app/g' -e 's/NOTES_RAG_DEV/NOTES_RAG_PROD/g' -e 's/17994/17996/g' -e 's/17995/17997/g' -e 's/test chat/production chat/g' -e 's/test knowledge/production knowledge/g' -e 's/test notes/production notes/g' "$1" > "$2"
}
for file in chunks.py encoder.py image_text.py hybrid.py ranking.py rerank.py citations.py multi_query.py grounding.py note_facts.py indexer.py schema.sql snapshot.sql sync.sh; do prod_file "agent/knowledge/$file" "$out/rag/$file"; done
prod_file agent/personal_notes.py "$out/agent/personal_notes.py"
prod_file agent/directory_text.py "$out/agent/directory_text.py"
prod_file agent/authority.py "$out/agent/authority.py"
prod_file agent/fact_check.py "$out/agent/fact_check.py"
prod_file agent/supervisor.py "$out/agent/supervisor.py"
prod_file agent/team.py "$out/agent/team.py"
prod_file agent/graph_service.py "$out/agent/graph_service.py"
prod_file deploy/notes-agent-dev.service "$out/systemd/notes-agent-prod.service"
for unit in notes-rag-dev.service notes-rag-dev.timer notes-vector-dev.service; do prod_file "agent/knowledge/$unit" "$out/systemd/${unit/dev/prod}"; done
if grep -En 'notes_test|notes_rag_dev|notes-.*-dev|NOTES_RAG_DEV|1799[45]' "$out"/*/*; then
    echo 'Unexpected dev binding, do not install this output' >&2
    exit 1
fi
grep -qF "current_database()='notes'" "$out/rag/snapshot.sql"
grep -qF -- '-d notes ' "$out/rag/sync.sh"
grep -qF 'NOTES_RAG_PROD' "$out/agent/graph_service.py"
