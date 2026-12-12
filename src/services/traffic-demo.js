import {distanceM} from '../lib/geo.js';
export function simulateTraffic(route,index,scenario="normal"){
 const path=route.path;
 const lengths=path.slice(1).map((p,i)=>distanceM(path[i],p));
 const total=lengths.reduce((a,b)=>a+b,0);
 if(!total)return {...route,trafficSegments:[],trafficDurationS:route.durationS,trafficSource:'sample'};
 const factors=scenario==="clear"?[1,1,1,1]:scenario==="rush"?(index===0?[1.3,4,2.5,1.5]:[1.2,1.6,2,1.2]):index===0?[1,2.8,1.7,1]:[1,1.15,1.35,1];
 let along=0, duration=0;
 const segments=[];
 lengths.forEach((len,i)=>{
  const zone=Math.min(3,Math.floor((along+len/2)/total*4));
  const factor=factors[zone],base=route.durationS*len/total;
  duration+=base*factor;along+=len;
  const state=factor>=2?'heavy':factor>=1.3?'slow':'free';
  const last=segments.at(-1);
  if(last?.state===state){last.path.push(path[i+1]);last.distanceM+=len;last.durationS+=base*factor;last.delayS+=base*(factor-1);}else segments.push({state,path:[path[i],path[i+1]],distanceM:len,durationS:base*factor,delayS:base*(factor-1)});
 });
 return {...route,trafficSegments:segments.map(s=>({...s,speedKmh:s.durationS>0?s.distanceM/s.durationS*3.6:null})),trafficDurationS:Math.round(duration),trafficSource:'sample'};
}
