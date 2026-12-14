# Standard road link data (capital area only)

**Scope:** 서울·경기·인천. Nationwide Kakao route search, forecasts, and other available data stay enabled outside this area. A route crossing the boundary receives partial road-link coverage, not a blocked search or a fabricated zero. Missing road-link data must not be interpreted as absence of risk.

The preprocessed SQLite asset is `nodelink-capital-20261201.sqlite.gz` (2026-12-01 source), containing **387,605** links selected by the prefix region codes of the official LINK_ID: Seoul 100–124, Incheon 163–174, Gyeonggi 200–245. Check future source versions for changes in these identifiers.

Server requires Node 22+ with `node:sqlite`. Configure `NODELINK_DATA_URL` to the published gzip asset URL and run `npm install && sh scripts/install-nodelink.sh` at build time. File installed to `data/nodelink-capital.sqlite`; `NODELINK_DB_PATH` can override this. Validate metadata, count, R-tree count and SQLite quick_check before activation.

The database is not stored in Git; upload the asset as a Release attachment. Without the asset, the API reports inventory_missing and other route analyses remain available.

The matcher samples up to every 50m and uses nearest geometry within 25m, which is **not** a topology-aware directional map match; nearby parallel roads, intersections, route geometry differences, and stale road links may cause classification errors. Coverage proportion is the matched proportion of the *whole* route, so unknown portions do not inflate road-type shares. ROAD_TYPE maps 101–107; ROAD_RANK is not road type. Mean lanes/speed use only matched links with valid values. KMA link weather samples up to six unique links per route, not full-road observations. Avoid implying a non-response is safe. Keep score formula unchanged.
