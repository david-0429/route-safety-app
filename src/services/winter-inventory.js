import {readFileSync} from 'node:fs';
// Static public inventory; not a live observation or a safety score.
function parse(text){
 const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(!quoted&&(c===','||c==='\n')){row.push(field.replace(/\r$/,''));field='';if(c==='\n'){rows.push(row);row=[];}}else field+=c;}
 if(field||row.length){row.push(field);rows.push(row);}return rows;
}
let cached;
export function inventory(){
 if(cached)return cached;
 const result={};
 for(const kind of ['ice','snow']){
 try{const rows=parse(readFileSync(new URL('../../data/'+kind+'_clean.csv',import.meta.url),'utf8').replace(/^\uFEFF/,''));const header=rows.shift();if(header.join(',')!=='start_lon,start_lat,end_lon,end_lat,name,type,road_type')throw Error('schema');let count=0;for(const r of rows){if(r.length!==7||r.slice(0,4).some(x=>!x.trim()))continue;const [a,b,c,d]=r.slice(0,4).map(Number);if([a,c].every(x=>x>=124&&x<=132)&&[b,d].every(x=>x>=33&&x<=39))count++;}result[kind]={status:'ok',count,source:'행정안전부',referenceDate:kind==='ice'?'2026-08-11':'2026-08-27',dataType:'static_vulnerability_inventory',observation:false};}catch{result[kind]={status:'unavailable',count:null};}
 }if(Object.values(result).every(x=>x.status==='ok'))cached=result;
 return result;
}
