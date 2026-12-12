const R=6371008.8;
const rad=x=>x*Math.PI/180;
export function distanceM(a,b){
 const dlat=rad(b[1]-a[1]),dlon=rad(b[0]-a[0]);
 const h=Math.sin(dlat/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(dlon/2)**2;
 return 2*R*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}
const valid=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
export function nearestOnRoute(point,path){
 if(!valid(point)||!Array.isArray(path)||path.length<2||!path.every(valid)) return null;
 const project=p=>[R*rad(p[0]-point[0])*Math.cos(rad(point[1])),R*rad(p[1]-point[1])];
 let best=null,along=0;
 for(let i=1;i<path.length;i++){
  const a=project(path[i-1]),b=project(path[i]),dx=b[0]-a[0],dy=b[1]-a[1],len2=dx*dx+dy*dy;
  const t=len2?Math.max(0,Math.min(1,-(a[0]*dx+a[1]*dy)/len2)):0;
  const offM=Math.hypot(a[0]+t*dx,a[1]+t*dy),length=distanceM(path[i-1],path[i]);
  if(!best||offM<best.offM)best={offM,alongM:along+t*length,segment:i-1};
  along+=length;
 }
 return best;
}
export function matchHazards(path,hazards,radiusM=200){
 if(!Number.isFinite(radiusM)||radiusM<0)throw new RangeError('Invalid radius');
 return hazards.flatMap(h=>{
  const m=nearestOnRoute([h.x,h.y],path);
  return m&&m.offM<=radiusM?[{...h,offM:Math.round(m.offM),km:m.alongM/1000}]:[];
 }).sort((a,b)=>a.km-b.km);
}
