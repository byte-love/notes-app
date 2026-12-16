#!/bin/bash
# Only the fixed, read-only SQL runs with Docker access. No data is written to staging files.
set -euo pipefail
cd /opt/apps/notes-rag-dev
/usr/bin/docker exec -i notes-pg psql -XqAt -U notes -d notes_test -v ON_ERROR_STOP=1 <snapshot.sql |
    /usr/bin/setpriv --reuid=notes-rag-dev --regid=notes-rag-dev --clear-groups --no-new-privs \
    /usr/bin/env -i PATH=/usr/bin:/bin LANG=C.UTF-8 LD_LIBRARY_PATH="$PWD/usr/lib/x86_64-linux-gnu" \
    PYTHONPATH="$PWD/usr/lib/python3/dist-packages:$PWD/lib" OPENBLAS_NUM_THREADS=1 \
    TOKENIZERS_PARALLELISM=false /usr/bin/python3 -Bs indexer.py "$@"
