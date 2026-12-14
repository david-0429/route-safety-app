#!/bin/sh
set -eu
if [ -z "${NODELINK_DATA_URL:-}" ]; then echo 'No road database URL configured'; exit 0; fi
mkdir -p data
curl --fail --location --retry 2 --max-time 600 "$NODELINK_DATA_URL" -o data/nodelink.sqlite.gz.tmp
gzip -dc data/nodelink.sqlite.gz.tmp > data/nodelink.sqlite.tmp
node --input-type=module -e "import {DatabaseSync} from 'node:sqlite'; const d=new DatabaseSync('data/nodelink.sqlite.tmp',{readOnly:true}); if(d.prepare('SELECT count(*) AS n FROM links').get().n!==1583274)process.exit(1); d.close();"
mv data/nodelink.sqlite.tmp data/nodelink.sqlite
rm data/nodelink.sqlite.gz.tmp
