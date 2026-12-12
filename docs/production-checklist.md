# SafeRoute production release gates

- [ ] Replace simulated traffic with traffic-aware routing at route generation time (Kakao or equivalent); OSRM candidate reranking is demo only.
- [ ] Verify provider license, map display rights, quotas, authentication and live response schema.
- [ ] Integrate Gyeonggi incidents, KMA geolocated observations, ice vulnerability and CCTV with explicit source, freshness and coverage.
- [ ] Calibrate risk weights against historical incidents, exposure and severity; validate on held-out data.
- [ ] Calibrate travel times against observed trips; avoid double counting congestion already included by routing provider.
- [ ] Never publish unvalidated safety scores or simulated delays as real driving advice.
- [ ] Keep unknown coverage distinct from zero hazards; do not silently substitute demo data in real mode.
- [ ] Validate road-link/direction matching and parallel-road false positives.
- [ ] Keep map markers and filters icon-only with accessible labels.
- [ ] Run unit, integration and mobile/desktop browser tests before release.
