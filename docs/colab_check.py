# 코랩 셀에 그대로 붙여넣어 실행하세요. 키가 필요 없어요.
# 목적: OSRM 경로 서버와 Nominatim 장소 검색의 실제 응답 확인
import requests, time, json

# 영문으로 쓰세요 (한글이 들어가면 오류가 나요)
UA = {"User-Agent": "route-safety-app/0.1 (contact: your-email@example.com)"}

# 1) 장소 검색 (초당 1건 이하로 호출)
for q in ["판교역", "수원역"]:
    r = requests.get("https://nominatim.openstreetmap.org/search",
        params={"q": q, "format": "jsonv2", "limit": 1, "countrycodes": "kr", "accept-language": "ko"},
        headers=UA, timeout=15)
    print(q, r.status_code, r.text[:300])
    time.sleep(1.2)

# 2) 경로 계산: 수원역 -> 판교역 (경도,위도 순서!)
url = "https://router.project-osrm.org/route/v1/driving/127.0011,37.2662;127.1112,37.3949"
r = requests.get(url, params={"overview": "full", "geometries": "geojson", "alternatives": "true"},
                 headers=UA, timeout=15)
d = r.json()
print(r.status_code, d.get("code"), "경로 개수:", len(d.get("routes", [])))
for rt in d.get("routes", []):
    print("거리(m):", rt["distance"], "시간(초):", rt["duration"], "좌표 수:", len(rt["geometry"]["coordinates"]))
