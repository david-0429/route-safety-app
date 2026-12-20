import {matchRiskLinks} from './risk-link-match.js';
// Unvalidated comparative risk bounds, not accident probabilities.
const clamp=x=>Math.max(0,Math.min(1,x)),finite=Number.isFinite;
const weights=[.25,.25,.25,.15,.10],round=x=>Math.round(x*10)/10;
const pair=x=>finite(x)?[clamp(x),clamp(x)]:[0,1];
const mix=(p,w)=>[0,1].map(k=>p.reduce((s,x,i)=>s+x[k]*w[i],0));
const complete=g=>g?.status==='ok'&&!g.truncated;
const completeHistory=g=>complete(g)&&Array.isArray(g.matches);
function local(items,km,sigma,ok,severity=false){
 let sum=0;
 for(const h of items){if(!finite(h.km)||!finite(h.offM))continue;
 const strength=severity?1+Math.min(4,Math.max(0,h.fatalities||0)*2+Math.max(0,h.seriousInjuries||0)*.5):1;
 sum+=strength*Math.exp(-.5*((h.km-km)/sigma)**2-.5*(h.offM/100)**2);}
 const v=1-Math.exp(-sum);return [v,ok?v:1];
}
function weather(w){return w&&[w.temperatureC,w.precipitationProbability,w.windMs].every(finite)?pair(.5*clamp(w.precipitationProbability/100)+.3*clamp(-w.temperatureC/8)+.2*clamp(w.windMs/15)):[0,1];}
function aggregate(s,key,dist){
 const mean=s.reduce((a,x)=>a+x[key]*x.length,0)/dist;
 const sorted=[...s].sort((a,b)=>b[key]-a[key]);let left=dist*.1,tail=0;
 for(const x of sorted){const n=Math.min(left,x.length);tail+=n*x[key];left-=n;if(left<=0)break;}
 const high=s.reduce((a,x)=>a+(x[key]>=.6?x.length:0),0)/dist;
 const exposure=1-Math.exp(-s.reduce((a,x)=>a+x[key]*x.seconds/3600,0));
 return clamp(.3*mean+.25*tail/(dist*.1)+.15*sorted[0][key]+.15*high+.15*exposure);
}
// Experimental accident evidence. For each covered metre take the strongest
// area only, then compare with the existing hotspot signal instead of summing.
// This is a bounded heuristic for comparisons, not an official probability.
export function areaExposure(areas,dist){
 const bins=new Map();
 for(const area of areas||[]){
   const strength=1-Math.exp(-(.4+Math.min(1.6,
     (area.accidents??0)*.015+(area.deaths??0)*.3+(area.serious??0)*.06)));
   for(const [a,b] of area.ranges){
     for(let i=Math.floor(a/100);i*100<b;i++){
       if(!bins.has(i))bins.set(i,[]);
       bins.get(i).push([Math.max(i*100,a),Math.min(b,(i+1)*100),strength]);
     }
   }
 }
 const result=new Map();
 for(const [i,spans] of bins){
   const cuts=[...new Set(spans.flatMap(([a,b])=>[a,b]))].sort((a,b)=>a-b);
   let sum=0,covered=0;
   for(let j=1;j<cuts.length;j++){
     const a=cuts[j-1],b=cuts[j];
     let peak=0;
     for(const [from,to,value] of spans)if(from<=a&&to>=b)peak=Math.max(peak,value);
     if(peak){covered+=b-a;sum+=peak*(b-a);}
   }
   result.set(i,{risk:sum/Math.min(100,dist-i*100),meters:covered});
 }
 return result;
}
export function segmentRouteScore(r,vehicleClass='heavy',road=null,external=null,archive=null){
 const dist=r.distanceM;if(!r.environment||!finite(dist)||dist<=0||dist>2000000)return null;
 const heavy=vehicleClass!=='light',general=r.accidentHistory?.general,truck=r.truck;
 // Prefer complete vehicle-specific data. If incomplete, keep confirmed
 // matches from each applicable source and compare them by max, never sum.
 const truckPrimary=heavy&&completeHistory(truck);
 const history=truckPrimary?truck:general;
 const hotspotsReady=completeHistory(history);
 const matches=Array.isArray(history?.matches)?history.matches:[];
 const truckMatches=heavy&&!truckPrimary&&Array.isArray(truck?.matches)?truck.matches:[];
 const hazards=r.hazards||[],structure=road?.hazards||[];
 const groups=[structure.filter(h=>h.kind==='slope'||h.kind==='compound'),structure.filter(h=>h.kind==='curve'||h.kind==='compound'),hazards.filter(h=>h.staticInventory&&h.kind==='ice'),hazards.filter(h=>h.staticInventory&&h.kind==='snow')];
 const traffic=[];let offset=0;
 for(const t of r.trafficSegments||[]){if(!finite(t.distanceM)||t.distanceM<=0)continue;traffic.push({...t,start:offset,end:offset+t.distanceM});offset+=t.distanceM;}
 const exposure=areaExposure(r.accidentAreas?.areas,dist);
 // A district with no published rows cannot establish a route-wide negative.
 const zones=r.accidentAreas;
 const areaReady=complete(zones)&&Array.isArray(zones.areas)&&
   (zones.hasDistrictData===true || (zones.hasDistrictData==null && exposure.size>0));
 const areaFallback=!hotspotsReady&&areaReady;
 const accidentSource=areaFallback?'area_fallback':heavy&&!truckPrimary&&hotspotsReady?'general_fallback':heavy?'truck':'general';
 const links=matchRiskLinks(r.path,dist,external?.rows,archive?.rows);
 // Experimental, capped local history adjustment. These are not live disruptions.
 const historical=new Map();
 const adjustments={accident:.02,work:.01,other:.01};
 for(const e of archive?.ranges||[]){
   if(!finite(e.start)||!finite(e.end)||e.start>=e.end||!Object.hasOwn(adjustments,e.kind))continue;
   for(let i=Math.max(0,Math.floor(e.start/100));i*100<Math.min(e.end,dist);i++){
     if(!historical.has(i))historical.set(i,new Set());
     historical.get(i).add(e.kind);
   }
 }
 const points=r.environment.weather?.points||[],segments=[];let ti=0;
 const duration=r.trafficDurationS??r.durationS;
 for(let start=0;start<dist;start+=100){
 const end=Math.min(start+100,dist),mid=(start+end)/2,km=mid/1000,length=end-start;
 while(ti<traffic.length&&traffic[ti].end<=mid)ti++;
 const t=traffic[ti],tr=pair(t&&t.start<=mid?({free:0,slow:.45,heavy:1})[t.state]:null);
 const seconds=t&&finite(t.durationS)&&t.durationS>=0?t.durationS*length/t.distanceM:finite(duration)&&duration>=0?duration*length/dist:0;
 const primary=local(matches,km,.2,hotspotsReady||areaFallback,true);
 const confirmedTruckRisk=truckMatches.length?local(truckMatches,km,.2,true,true)[0]:0;
 const zone=exposure.get(segments.length);
 const a=primary.map(v=>Math.max(v,confirmedTruckRisk,zone?.risk??0));
 const parts=groups.map((items,i)=>local(items,km,i<2?.1:.2,i===0?road?.slope?.status==='ok':i===1?road?.curve?.status==='ok':complete(r.winter)));
 const g=mix(parts,[.3,.3,.25,.15]);
 const wp=points[Math.round(mid/dist*2)],w=weather(wp?.status==='ok'?wp.weather:null);
 const link=links[segments.length],d=link?[link.low,link.high]:[0,1];
 const records=[...(historical.get(segments.length)||[])];
 const adjustment=Math.min(.03,records.reduce((n,k)=>n+adjustments[k],0));
 const factors=[a,g,w,tr,d], base=mix(factors,weights);
 const met=wp?.status==='ok'?wp.weather:null;
 const cold=pair(finite(met?.temperatureC)?clamp((2-met.temperatureC)/10):null),wet=pair(finite(met?.precipitationProbability)?clamp(met.precipitationProbability/100):null);
 const interaction=[0,1].map(k=>.35*parts[0][k]*parts[2][k]*cold[k]*wet[k]+.25*parts[1][k]*wet[k]+.30*parts[2][k]*cold[k]*wet[k]);
 const [lo,hi]=base.map((b,k)=>clamp(1-(1-b)*(1-adjustment)*Math.exp(-interaction[k])));
 segments.push({start,end,length,seconds,lo,hi,factors,parts,link,records,zone});
 }
 const lo=aggregate(segments,'lo',dist),hi=aggregate(segments,'hi',dist);
 const profile=weights.map((_,i)=>segments.every(s=>s.factors[i][0]===s.factors[i][1])?round(100*segments.reduce((a,s)=>a+s.factors[i][0]*s.length,0)/dist):null);
 const observed=weights.map((_,i)=>{let known=0,sum=0;for(const s of segments){if(i===4){const c=s.link?.coverage??0;known+=s.length*c;sum+=s.length*(s.link?.low??0);}else if(i===1){s.parts.forEach((p,j)=>{if(p[0]===p[1]){const n=s.length*[.3,.3,.25,.15][j];known+=n;sum+=n*p[0];}});}else if(s.factors[i][0]===s.factors[i][1]){known+=s.length;sum+=s.length*s.factors[i][0];}}return {value:known>0?round(100*sum/known):null,coverage:round(100*known/dist)};});
 // The fifth radar axis compares measured segment evidence only. Do not
 // impute missing official grades or charge the area a second time in the score.

 if(exposure.size && observed[4].coverage>0){
   let sum=0,known=0;
   for(const s of segments){
     const c=s.link?.coverage??0;
     known+=c*s.length;
     sum+=Math.max(s.link?.low??0,c*(s.zone?.risk??0))*s.length;
   }
   observed[4].value=round(100*sum/known);
 }
 // With incomplete district coverage only report the observed footprint.
 // Preserve the original unknown upper bound for the composite score. A
 // Gaussian tail from a distant hotspot is not evidence of coverage.
 let accidentPartial=false;
 if(!hotspotsReady && !areaFallback){
   const bins=new Set();
   for(const h of [...matches,...truckMatches]){
     if(finite(h.km)&&finite(h.offM)&&h.km>=0&&h.km*1000<=dist)
       bins.add(Math.min(segments.length-1,Math.floor(h.km*10)));
   }
   let known=0,risk=0;
   for(const [i,s] of segments.entries()){
     const meters=bins.has(i)?s.length:Math.min(s.length,s.zone?.meters??0);
     if(meters<=0)continue;
     known+=meters;
     risk+=Math.max(s.factors[0][0]*meters,(s.zone?.risk??0)*s.length);
   }
   accidentPartial=known>0;
   observed[0]={value:known?round(100*clamp(risk/known)):null,coverage:round(100*known/dist)};
 }
 const radar=observed.map(p=>p.value===null?null:round(100-p.value));
 const coverage=round(100*segments.reduce((a,s)=>a+(1-(s.hi-s.lo))*s.length,0)/dist);
 const hasMeasurements=segments.some(s=>s.factors.some(([low,high])=>high-low<.999999));
 return {archiveCoverage:round(100*links.reduce((a,x)=>a+x.archiveM,0)/dist),historicalSegments:historical.size,score:hasMeasurements&&coverage>0?Math.floor(100*(1-hi)):null,upperScore:Math.ceil(100*(1-lo)),coverage,profile,observedProfile:observed,safetyProfile:radar,accidentSource:accidentPartial?'partial_evidence':accidentSource,status:'experimental',validated:false,version:'segment-bounds-v5',externalCoverage:round(100*links.reduce((a,x)=>a+x.coverage*(x.endM-x.startM),0)/dist),interactionVersion:'prototype-0.35-0.25-0.30',segments:segments.map(s=>({startM:s.start,endM:s.end,low:round(s.lo*100),high:round(s.hi*100),...(s.zone?{areaM:round(s.zone.meters)}:{}),...(s.records.length?{history:s.records}:{})}))};
}

