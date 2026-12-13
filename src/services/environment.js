// Shared route-level snapshot. Demo values are illustrative, never observed.
export function environment(route,index,mock){
 const states=["free","slow","heavy","unknown"],segments=route.trafficSegments||[];
 const traffic=Object.fromEntries(states.map(k=>[k,0]));
 for(const s of segments){if(Number.isFinite(s.distanceM)&&s.distanceM>0)traffic[states.includes(s.state)?s.state:"unknown"]+=s.distanceM;}
 traffic.unknown+=Math.max(0,route.distanceM-Object.values(traffic).reduce((a,b)=>a+b,0));
 const events=Object.fromEntries(["accident","work","ice","weather","other","cctv"].map(k=>[k,mock?(route.hazards||[]).filter(h=>h.kind===k).length:null]));
 const weather=mock?{temperatureC:-4+index,precipitationProbability:70-index*10,snowCm:Math.max(0,2-index),windMs:8-index,humidity:85-index*5,sky:"흐림"}:null;
 const road=mock?{generalRoadPercent:55-index*5,history:{general:Math.max(0,4-index),truck:Math.max(0,2-index),ice:Math.max(0,1-index)}}:null;
 const clamp=n=>Math.max(0,Math.min(100,n));
 const profile=mock?[clamp(road.history.general*20),clamp(weather.precipitationProbability),clamp((traffic.slow*.5+traffic.heavy)/Math.max(1,Object.values(traffic).reduce((a,b)=>a+b,0))*100),clamp(road.history.ice*40),clamp(road.history.truck*30)].map(Math.round):null;
 return {id:index,source:mock?"sample":"unavailable",distanceM:route.distanceM,baseDurationS:route.durationS,trafficDurationS:route.trafficDurationS??null,traffic,events,weather,road,profile,score:mock?route.safety?.score??null:null,scoreStatus:mock?"illustrative_unvalidated":"unavailable"};
}
