#!/bin/sh
set -eu
if [ -z "${NODELINK_DATA_URL:-}" ]; then
 echo 'Regional road-link file not configured; nationwide routing remains enabled'
 exit 0
fi
mkdir -p data
tmp="data/nodelink-capital.sqlite.gz.tmp"
raw="data/nodelink-capital.sqlite.tmp"
trap 'rm -f "$tmp" "$raw"' EXIT
curl --fail --location --retry 2 --max-time 600 "$NODELINK_DATA_URL" -o "$tmp"
gzip -dc "$tmp" > "$raw"
node --input-type=module -e "
 import {DatabaseSync} from 'node:sqlite';
 const d=new DatabaseSync('data/nodelink-capital.sqlite.tmp',{readOnly:true});
 const m=d.prepare(\"SELECT value FROM metadata WHERE key='scope'\").get()?.value;
 const a=d.prepare('SELECT COUNT(*) n FROM links').get().n;
 const b=d.prepare('SELECT COUNT(*) n FROM bounds').get().n;
 const ok=d.prepare('PRAGMA quick_check').get()?.quick_check;
 d.close();
 if(m!=='seoul-gyeonggi-incheon'||a!==387605||b!==a||ok!=='ok')process.exit(1);
"
mv "$raw" data/nodelink-capital.sqlite
echo 'Capital road-link database installed'
