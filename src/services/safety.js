import {matchHazards} from '../lib/geo.js';
const weights={accident:12,work:6,ice:10,weather:8,other:3,cctv:0};
export function assess(route,hazards,coverage,{mock=false}={}){
 const matched=matchHazards(route.path,hazards);
 const complete=mock||['traffic','weather','ice'].every(k=>coverage[k]==='verified');
 const score=complete?Math.max(0,100-matched.reduce((n,h)=>n+(weights[h.kind]??3),0)):null;
 const delayS=complete?matched.reduce((n,h)=>n+(h.kind==='accident'?300:h.kind==='work'?180:0),0):null;
 return {...route,hazards:matched,safety:{score,level:score===null?'unknown':score>=75?'low':score>=50?'caution':'high',coverage},delayS,adjustedDurationS:delayS===null?null:route.durationS+delayS};
}
export function sampleHazards(routes){
 const path=routes[0]?.path||[];
 if(path.length<2)return [];
 return ['accident','work','ice','weather','cctv'].map((kind,i)=>{
 const p=path[Math.floor((path.length-1)*(i+1)/6)];
 return {id:'sample-'+i,kind,title:['가상 사고','가상 공사','가상 결빙 위험','가상 기상 위험','가상 CCTV'][i],detail:'기능 검증용 가상 정보',x:p[0],y:p[1],mock:true};
 });
}
