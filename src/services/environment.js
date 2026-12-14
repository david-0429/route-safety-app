// Shared route-level snapshot. Demo values are illustrative, never observed.
export function environment(route,index,mock,temporary=mock,forecast=null){
 const states=["free","slow","heavy","unknown"],segments=route.trafficSegments||[];
 const traffic=Object.fromEntries(states.map(k=>[k,0]));
 for(const s of segments){if(Number.isFinite(s.distanceM)&&s.distanceM>0)traffic[states.includes(s.state)?s.state:"unknown"]+=s.distanceM;}
 traffic.unknown+=Math.max(0,route.distanceM-Object.values(traffic).reduce((a,b)=>a+b,0));
 const events=Object.fromEntries(["accident","work","ice","weather","other","cctv"].map(k=>[k,temporary?(route.hazards||[]).filter(h=>h.kind===k&&h.mock===true).length:null]));
 const winter=mock?null:route.winter??null;
 const truck=mock?null:route.truck??null;
 const weather=mock?{temperatureC:-4+index,precipitationProbability:70-index*10,snowCm:Math.max(0,2-index),windMs:8-index,humidity:85-index*5,sky:"흐림",source:"sample"}:forecast?.status==="ok"?forecast.weather:null;
 const hist=route.accidentHistory;
 const road=mock?{generalRoadPercent:55-index*5,history:{general:Math.max(0,4-index),truck:Math.max(0,2-index),ice:Math.max(0,1-index)}}:{history:{general:hist?.general?.status==='ok'?hist.general.count:null,truck:null,ice:hist?.freezing?.status==='ok'?hist.freezing.count:null}};
 // Illustrative normalized descriptors, not calibrated accident probabilities.
 const clamp=n=>Math.max(0,Math.min(1,n));
 const round=n=>Math.round(n*10)/10;
 const km=Math.max(1,route.distanceM/1000);
 const density=(count,scale)=>1-Math.exp(-count/(km*scale));
 const covered=traffic.free+traffic.slow+traffic.heavy;
 const delay=clamp(((route.trafficDurationS??route.durationS)-route.durationS)/Math.max(1,route.durationS));
 // Plot only factors backed by their own source. A missing axis remains null.
 const weatherAxis=weather&&Number.isFinite(weather.precipitationProbability)&&Number.isFinite(weather.temperatureC)
  ?round(100*clamp(.5*weather.precipitationProbability/100+.3*clamp(-weather.temperatureC/8)+.2*clamp(Number.isFinite(weather.windMs)?weather.windMs/15:0)))
  :null;
 const profile=[
  Number.isFinite(road.history.general)?round(100*density(road.history.general,.12)):null,
  mock?round(100*(.35*weather.precipitationProbability/100+.25*(1-Math.exp(-weather.snowCm/3))+.25*clamp(-weather.temperatureC/8)+.15*clamp(weather.windMs/15))):weatherAxis,
  covered>0?round(100*(.45*traffic.slow+traffic.heavy)/covered):null,
  Number.isFinite(road.history.ice)?round(100*density(road.history.ice,.045)):null,
  mock?round(100*density(road.history.truck,.065)):truck?.status==='ok'&&Number.isFinite(truck.count)?round(100*(1-Math.exp(-truck.count/(km*.08)))):null
 ];
 return {id:index,source:mock?"sample":temporary?"mixed":"live",sources:{traffic:mock?"sample":"kakao",road:temporary?"sample":"unavailable",accidentHistory:mock?'sample':hist?.general?.status==='ok'&&hist?.freezing?.status==='ok'?'koroad_historical_hotspots':'unavailable',weather:mock?"sample":forecast?.status==="ok"?"kma_forecast":"unavailable",events:temporary?"sample":"unavailable",winter:mock?"sample":winter?.status==="ok"?"administrative_inventory":"unavailable",truck:mock?"sample":truck?.status==="ok"?"koroad_historical_hotspots":truck?.status||"unavailable"},distanceM:route.distanceM,baseDurationS:route.durationS,trafficDurationS:route.trafficDurationS??null,traffic,events,winter,truck,weather,road,accidentHistory:mock?null:hist??null,profile,profileVersion:"truck-hotspot-density-v1",weatherStatus:mock?"sample":forecast?.status||"unavailable",score:temporary?route.safety?.score??null:null,scoreStatus:temporary?"illustrative_unvalidated":"unavailable"};
}
