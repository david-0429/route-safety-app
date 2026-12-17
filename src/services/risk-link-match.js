import {distanceM} from '../lib/geo.js';
// TAAS official ordinal grades 1–4; equal spacing is our experimental mapping.
export function normalizeGrade(grade){const s=String(grade).trim();return /^(0?[1-4])$/.test(s)?(Number(s)-1)/3:null;}
export function parseRiskLine(line){
 if(typeof line!=='string')return null;
 const s=line.trim().replace(/^LINESTRING\s*/i,'');
 if(!/^\([^()]+\)$/.test(s))return null;
 const p=s.slice(1,-1).split(',').map(v=>v.trim().split(/\s+/).map(Number));
 return p.length>=2&&p.every(v=>v.length===2&&v.every(Number.isFinite)&&v[0]>=124&&v[0]<=132&&v[1]>=33&&v[1]<=39)?p:null;
}
// Approximate spatial matching: sample route at 10m, require nearby aligned link.
// No road ID or direction identity is inferred. Unmatched samples stay unknown.
export function matchRiskLinks(path,dist,rows,archived=[]){
 if(!Array.isArray(path)||path.length<2||!Number.isFinite(dist)||dist<=0||dist>2000000||!path.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))return [];
 const origin=path[0],mx=111195*Math.cos(origin[1]*Math.PI/180),my=111195;
 const project=p=>[(p[0]-origin[0])*mx,(p[1]-origin[1])*my];
 const grid=new Map(),cell=100;
 for(const row of [...(rows||[]),...archived]){
 const saved=!!row.geometry,p=saved?row.geometry:parseRiskLine(row.line),risk=saved?row.risk:normalizeGrade(row.grade);if(!p||risk===null)continue;
 for(let i=1;i<p.length;i++){
 const a=project(p[i-1]),b=project(p[i]),dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
 if(len<.1||len>5000)continue;
 const link={a,dx,dy,len,risk,saved};
 for(let x=Math.floor((Math.min(a[0],b[0])-15)/cell);x<=Math.floor((Math.max(a[0],b[0])+15)/cell);x++)for(let y=Math.floor((Math.min(a[1],b[1])-15)/cell);y<=Math.floor((Math.max(a[1],b[1])+15)/cell);y++){const k=x+':'+y;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(link);}
 }}
 const projected=path.map(project);
 const lengths=path.slice(1).map((p,i)=>distanceM(path[i],p)),total=lengths.reduce((a,b)=>a+b,0);if(!total)return [];
 let i=0,offset=0;const out=[];
 for(let start=0;start<dist;start+=100){
 const end=Math.min(dist,start+100);let known=0,sum=0,archiveM=0;
 for(let pos=start;pos<end;pos+=10){
 const len=Math.min(10,end-pos),target=(pos+len/2)*total/dist;
 while(i<lengths.length-1&&offset+lengths[i]<=target){offset+=lengths[i++];}
 if(!lengths[i])continue;
 const a=projected[i],b=projected[i+1],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);if(!l)continue;
 const t=(target-offset)/lengths[i],p=[a[0]+t*dx,a[1]+t*dy];
 let best=null;
 for(const q of grid.get(Math.floor(p[0]/cell)+':'+Math.floor(p[1]/cell))||[]){
 if(Math.abs(dx*q.dx+dy*q.dy)/(l*q.len)<.866)continue;
 const u=((p[0]-q.a[0])*q.dx+(p[1]-q.a[1])*q.dy)/(q.len*q.len);
 if(u<0||u>1)continue;
 const d=Math.hypot(p[0]-q.a[0]-u*q.dx,p[1]-q.a[1]-u*q.dy);
 if(d>15)continue;
 if(best&&!best.saved&&q.saved)continue;
 if(!best||d<best.d-2)best={d,risk:q.risk,saved:q.saved};else if(Math.abs(d-best.d)<=2)best={saved:q.saved,d:Math.min(d,best.d),risk:Math.max(best.risk,q.risk)};
 }
 if(best){if(best.saved)archiveM+=len;known+=len;sum+=len*best.risk;}
 }
 out.push({archiveM,startM:start,endM:end,coverage:known/(end-start),low:sum/(end-start),high:(sum+end-start-known)/(end-start)});
 }
 return out;
}
