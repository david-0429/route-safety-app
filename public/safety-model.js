(()=>{
// Provisional heuristic, not an accident probability or driving clearance.
const clamp=x=>Math.max(0,Math.min(1,x)), finite=Number.isFinite;
const weights=[.25,.25,.25,.15,.10];
const round=x=>Math.round(x*10)/10;
const mean=(a,w)=>a.reduce((s,x,i)=>s+x*w[i],0)/w.reduce((s,x)=>s+x,0);
const kernel=(d,s)=>Math.exp(-.5*(d/s)**2);
const known=x=>x?.status==='ok'&&!x.truncated;
function hotspot(items,m){return 1-Math.exp(-items.reduce((s,h)=>{if(!finite(h.km)||!finite(h.offM))return s;const severity=.25+.08*(h.accidentCount??0)+.2*(h.fatalities??0)+.1*(h.seriousInjuries??0);return s+severity*kernel(h.offM,50)*kernel(h.km*1000-m,75);},0));}
function weather(w){if(!w||!finite(w.temperatureC)||!finite(w.precipitationProbability)||!finite(w.windMs))return null;
 const rain=clamp(w.precipitationProbability/100),cold=clamp((5-w.temperatureC)/10),moist=Math.max(rain,finite(w.humidity)?clamp((w.humidity-70)/30)*.4:0),ice=cold*moist,snow=finite(w.snowCm)?clamp(w.snowCm/5):null,wind=clamp(w.windMs/20);
 return {risk:Math.max(.55*rain,ice,.7*wind,snow??0),ice,rain,complete:snow!==null&&finite(w.humidity)};}
function aggregate(rows,key){const total=rows.reduce((s,r)=>s+r.lengthM,0);const avg=rows.reduce((s,r)=>s+r[key]*r.lengthM,0)/total;let left=total*.1,tail=0;for(const r of [...rows].sort((a,b)=>b[key]-a[key])){const l=Math.min(left,r.lengthM);tail+=l*r[key];left-=l;if(left<=0)break;}const max=Math.max(...rows.map(r=>r[key])),high=rows.reduce((s,r)=>s+(r[key]>=.7?r.lengthM:0),0)/total,exposure=1-Math.exp(-rows.reduce((s,r)=>s+r[key]*r.seconds,0)/3600);return .3*avg+.25*tail/(total*.1)+.15*max+.15*high+.15*exposure;}
function scoreRoute(r,road){
 if(!finite(r.distanceM)||r.distanceM<=0)return null;
 const length=r.distanceM,step=Math.max(100,length/10000),rows=[],traffic=r.trafficSegments||[],hist=r.accidentHistory||{},winter=r.winter||{},hazards=r.hazards||[],geo=road?.hazards||[];
 const general=hist.general,freezing=hist.freezing,truck=r.truck;
 const accKnown=known(general)&&known(freezing)&&known(truck);
 const geoKnown=known(road?.slope)&&known(road?.curve)&&known(winter);
 const ts=[];let offset=0;for(const t of traffic){if(!finite(t.distanceM)||t.distanceM<=0)continue;ts.push({...t,start:offset,end:offset+t.distanceM});offset+=t.distanceM;}
 const points=r.environment?.weather?.points||[];let ti=0;
 for(let start=0;start<length;start+=step){const l=Math.min(step,length-start),m=start+l/2,f=m/length;while(ti<ts.length-1&&ts[ti].end<=m)ti++;const t=ts[ti],prev=ts[ti-1];
 const w=weather(points.length?points[Math.min(points.length-1,Math.round(f*(points.length-1)))]?.weather:r.environment?.weather);
 const a=Math.max(hotspot(general?.matches||[],m),hotspot(freezing?.matches||[],m),hotspot(truck?.matches||[],m));
 const g=kind=>Math.max(0,...[...hazards,...geo].filter(h=>!h.mock&&finite(h.km)&&finite(h.offM)&&(h.kind===kind||h.kind==='compound'&&['slope','curve'].includes(kind))).map(h=>kernel(h.km*1000-m,75)*kernel(h.offM,kind==='slope'||kind==='curve'?25:50)));
 const slope=g('slope'),curve=g('curve'),ice=g('ice'),snow=g('snow'),geometry=.3*slope+.3*curve+.25*ice+.15*snow;
 const flow=t&&m<t.end&&finite(t.speedKmh)&&t.state!=='unknown'?clamp(.65*({free:.1,slow:.5,heavy:.8}[t.state]??.5)+.35*(finite(prev?.speedKmh)?clamp(Math.abs(t.speedKmh-prev.speedKmh)/50):0)):null;
 const v=[a,geometry,w?.risk??0,flow??0,0],available=[accKnown,geoKnown,!!w?.complete,flow!==null,false];
 const base=v.reduce((s,x,i)=>s+x*weights[i],0),upper=v.reduce((s,x,i)=>s+(available[i]?x:1)*weights[i],0);
 const interaction=.8*slope*(w?.ice??0)+.6*curve*(w?.rain??0)+.8*ice*(w?.ice??0)+.5*snow*(w?.risk??0);
 const upperInteraction=.8*(geoKnown?slope:1)*(w?.complete?w.ice:1)+.6*(geoKnown?curve:1)*(w?.complete?w.rain:1)+.8*(geoKnown?ice:1)*(w?.complete?w.ice:1)+.5*(geoKnown?snow:1)*(w?.complete?w.risk:1);
 const low=1-(1-base)*Math.exp(-interaction),high=1-(1-upper)*Math.exp(-upperInteraction),coverage=available.reduce((s,x,i)=>s+(x?weights[i]:0),0);
 rows.push({lengthM:l,seconds:t&&m<t.end&&finite(t.durationS)?t.durationS*l/t.distanceM:l/length*(r.trafficDurationS??r.durationS??0),low,high,coverage,v,available,score:coverage>=.65?round(100*(1-(low+high)/2)):null});
 }
 const lo=round(100*(1-aggregate(rows,'high'))),hi=round(100*(1-aggregate(rows,'low'))),coverage=mean(rows.map(x=>x.coverage),rows.map(x=>x.lengthM));
 const categoryScores=weights.map((_,i)=>rows.every(x=>x.available[i])?round(100*(1-mean(rows.map(x=>x.v[i]),rows.map(x=>x.lengthM)))):null);
 return {version:'segment-heuristic-v1',score:coverage>=.65?round((lo+hi)/2):null,range:[lo,hi],coverage:round(coverage*100),categoryScores,segments:rows.map(({lengthM,score})=>({lengthM,score})),level:'unknown'};
}

window.SafeRouteScore=scoreRoute;
})();
