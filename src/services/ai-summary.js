// Only anonymous aggregate demo data is sent; never coordinates, names or user input.
const cache=new Map(), pending=new Map();
let windowStart=0, calls=0;
export async function summarizeRoutes(routes){
 const key=process.env.GROQ_API_KEY;
 if(!key)return {status:"not_configured"};
 const input=routes.slice(0,5).map((r,i)=>({id:i,km:Math.round(r.distanceM/100)/10,minutes:Math.round((r.trafficDurationS??r.durationS)/60),demo:true,events:Object.fromEntries(["accident","work","ice","weather"].map(k=>[k,(r.hazards||[]).filter(h=>h.kind===k).length])),traffic:Object.fromEntries(["free","slow","heavy"].map(k=>[k,Math.round((r.trafficSegments||[]).filter(s=>s.state===k).reduce((n,s)=>n+s.distanceM,0)/100)/10]))}));
 const hash=JSON.stringify(input), now=Date.now();
 if(cache.has(hash)&&now-cache.get(hash).time<600000)return cache.get(hash).value;
 if(pending.has(hash))return pending.get(hash);
 if(now-windowStart>=3600000){windowStart=now;calls=0;}
 if(calls>=12||pending.size>=2)return {status:"limited"};
 calls++;
 const task=(async()=>{try{
 const res=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},signal:AbortSignal.timeout(15000),body:JSON.stringify({model:process.env.GROQ_MODEL||"openai/gpt-oss-20b",messages:[{role:"system",content:"한국어로 가상 교통 환경 수치만 요약. 실제 안전 판단, 경로 추천, 사고 확률, 미제공 정보 추정 금지. 각 경로별 text는 다른 후보와 비교한 시간·정체 비중의 상대적 특징을 45자 이내로 설명. insight는 제공된 교통 및 돌발 수치의 의미 또는 관측 한계를 100자 이내로 설명. 단순 수치 나열 금지. 실제 기상 예보, 노면 상태, 인과관계 추정 금지. JSON 객체 {summaries:[{id:0,text:...,insight:...}]}만 반환. 모든 id 포함."},{role:"user",content:hash}],response_format:{type:"json_object"},max_completion_tokens:1000,temperature:0.2})});
 if(!res.ok)return {status:res.status===429?"limited":"unavailable"};
 const j=await res.json();const rows=JSON.parse(j.choices[0].message.content).summaries;
 if(!Array.isArray(rows)||rows.length!==input.length)return {status:"unavailable"};
 const summaries=input.map(x=>{const v=rows.find(y=>y.id===x.id)?.text;return typeof v==="string"&&v.trim()&&v.length<=150?v.trim():null;});
 if(summaries.some(x=>!x))return {status:"unavailable"};
 const insights=input.map(x=>{const v=rows.find(y=>y.id===x.id)?.insight;return typeof v==="string"&&v.trim()&&v.length<=200?v.trim():null;});if(insights.some(x=>!x))return {status:"unavailable"};const value={status:"ok",summaries,insights};if(cache.size>=128)cache.delete(cache.keys().next().value);cache.set(hash,{time:Date.now(),value});return value;
 }catch{return {status:"unavailable"};}finally{pending.delete(hash);}})();
 pending.set(hash,task);return task;
}
