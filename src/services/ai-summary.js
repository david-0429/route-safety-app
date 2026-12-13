// Only anonymous aggregate demo data is sent; never coordinates, names or user input.
const cache=new Map(), pending=new Map();
let windowStart=0, calls=0;
export async function summarizeRoutes(routes){
 const key=process.env.GEMINI_API_KEY;
 if(!key)return {status:"not_configured"};
 const input=routes.slice(0,5).map(r=>r.environment);
 if(!input.length)return {status:"unavailable"};
 if(input.some(x=>!x||!["sample","live","mixed"].includes(x.source)))return {status:"unavailable"};
 const hash=JSON.stringify(input), now=Date.now();
 if(cache.has(hash)&&now-cache.get(hash).time<600000)return cache.get(hash).value;
 if(pending.has(hash))return pending.get(hash);
 if(now-windowStart>=3600000){windowStart=now;calls=0;}
 if(calls>=12||pending.size>=2)return {status:"limited"};
 calls++;
 const fail=(code,httpStatus)=>{console.warn("[Gemini]",code,httpStatus||"");return {status:"unavailable",code};};
 const task=(async()=>{try{
 const model=process.env.GEMINI_MODEL||"gemini-2.5-flash-lite";
 const res=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent",{method:"POST",headers:{"x-goog-api-key":key,"Content-Type":"application/json"},signal:AbortSignal.timeout(45000),body:JSON.stringify({systemInstruction:{parts:[{text:"입력의 source가 live이면 실제 카카오 교통 및 예상시간만 분석하고 sample이면 가상 데이터로 분석한다. mixed이면 교통과 예상시간만 실제이며 도로·기상·위험·점수는 임시 가상 예시임을 text와 insight 각각에 명시한다. 가상 위험을 실제 관측처럼 표현하지 않는다. 미확보 기상·도로·사고 정보는 미확인으로 명시한다. text, title, insight의 모든 자연어 문구는 반드시 한국어로 작성하고 영어 문장, 영문 전문 용어, 외국어 혼용을 금지한다. 전문성과 간결함을 유지하되 일반 운전자가 한 번 읽고 이해할 수 있는 자연스러운 한국어를 사용한다. 추상적인 개념 대신 운전 중 겪을 수 있는 구체적인 상황을 조건부로 설명한다. 예: 교통 흐름의 불연속성 증가 대신 잦은 감속과 정차가 발생할 수 있습니다, 주행 불확실성 증가 대신 이동 시간이 예상보다 길어질 수 있습니다. 복합 작용, 불연속성, 변동성, 저해, 가중 등의 추상적 표현과 불필요한 명사 나열을 피한다. 한 문장에는 핵심 내용 하나만 담고 짧고 자연스럽게 작성한다. 시연 데이터의 한계는 실제 도로 상황과 다를 수 있습니다처럼 쉽게 설명하되, 확인되지 않은 노면 상태나 사고 확률을 사실처럼 표현하지 않는다. insight의 모든 문장은 정중한 보고서 문체인 합니다체(~합니다, ~됩니다, ~할 수 있습니다, ~확인되지 않았습니다)로 완결한다. 명사형 종결이나 반말, 해요체를 사용하지 않는다. text는 기존처럼 간결한 한 줄평으로 작성하고 title은 짧은 한국어 명사구로 작성한다. 거리 단위 m, 시간 단위 초, traffic 값은 m, profile 및 score는 검증되지 않은 지표이며 live 교통 축은 관측된 구간의 혼잡 비중 지표. 교통, 기상, 도로 유형, 과거 사고 이력, 사고·공사 등 도로 상황을 함께 해석하되 과거 이력은 현재 사고가 아님. null은 미확인이고 0과 구별. 실제 안전 판단, 경로 추천, 사고 확률, 미제공 정보 추정 금지. 각 경로별 text는 경로 비교 카드용 한 줄평이다. 전체 후보 경로의 교통 반영 소요시간을 비교하여 해당 경로의 상대적인 이동시간 특징과 주요 위험 요인을 동시에 45자 이내로 요약한다. 교통 반영 시간이 없으면 비교 가능한 기본 소요시간만 사용하고 서로 다른 기준을 혼용하지 않는다. 카드 상단에 시간이 이미 표시되므로 분·초 등 구체적인 소요시간 수치를 반복하지 않는다. 이동시간의 상대적 특징과 교통·도로·기상·위험 정보 중 중요한 위험 요인을 자연스럽게 연결한다. 시간 또는 위험 중 더 중요한 내용부터 자유롭게 시작하고, 경로마다 문장 구조와 어순을 다양하게 구성한다. 모든 문장을 이동시간은 ~하지만 형태로 시작하거나 동일한 접속 표현을 반복하지 않는다. 비교는 분석의 기준이지 고정된 문장 형식이 아니다. 다른 경로 대비, 타 경로에 비해, 해당 경로는 등의 상투적인 도입부는 생략한다. 예: 이동시간은 짧지만 **사고 이력과 강설 조건**에 주의가 필요합니다. 예시는 문체만 참고하고 실제 입력에 없는 위험이나 상대적 우위를 만들어내지 않는다. 시간이 비슷하면 비슷하다고 표현한다. 위험 정보가 부족하면 위험 미확인이라고 표현하고 안전하다고 단정하지 않는다. title은 해당 경로의 주행 위험 분석 핵심을 30자 이내로 표현. insight는 위험 정보 카테고리용 상세 분석이다. 각 경로의 교통(정체·서행·지연), 도로(도로 유형·과거 사고 이력), 기상(기온·강수·적설·풍속 등), 위험(events의 사고·공사·결빙 등, CCTV 제외) 네 가지 정보를 모두 검토한 뒤 실제로 제공된 주요 위험 요인과 그 조합이 운전에 미칠 수 있는 영향을 조건부로 설명한다. 네 항목을 기계적으로 나열하지 말고 중요한 위험을 우선하며 관측 한계를 명시하는 2~3문장(180자 이내)으로 작성한다. 단순 수치 나열 금지. insight는 전문적인 주행 분석 보고서의 문체를 유지하되 모든 문장을 합니다체(~합니다, ~됩니다, ~할 수 있습니다)로 완결할 것. 필요한 전문 용어는 유지하고 지나치게 학술적인 표현이나 복잡한 문장 구조만 조금 쉽게 풀어 설명할 것. 구어체, 명사형 종결, 과도한 단순화는 피할 것. 예: 교통 흐름의 불연속성 증가 대신 반복적인 감속과 정차가 늘어날 수 있습니다. text는 기존의 간결한 비교 문체를 유지할 것. insight와 text 각각에서 핵심 구절을 반드시 1개 이상, 최대 2개 **굵게** 표시할 것. 특히 text 한 줄평에서도 강조를 생략하지 않는다. 사용자에게 보이는 표현에서 환경, 돌발이라는 단어 대신 주행 상황, 기상 조건, 교통 상황, 사고·공사 등 구체적인 표현을 사용한다. 관측 한계도 중요하면 강조할 것. 다른 마크다운이나 HTML은 사용하지 말 것. 예를 들어 정체와 가상 결빙 위험 표지가 함께 있으면 반복 감속과 정차가 늘어날 수 있다고 설명하되 실제 결빙은 확인되지 않았다고 명시. 제공된 가상 기온과 강설 등은 가상 조건으로만 해석하고 실제 노면 상태를 추정하지 말 것. 안전점수나 사고 확률을 새로 계산하지 말 것. JSON 객체 {summaries:[{id:0,text:...,title:...,insight:...}]}만 반환. 모든 id 포함."}]},contents:[{role:"user",parts:[{text:hash}]}],generationConfig:{responseMimeType:"application/json",maxOutputTokens:8192,temperature:0.2}})});
 if(!res.ok)return {status:res.status===429?"limited":res.status===401||res.status===403?"auth_error":res.status===404?"model_error":res.status===400?"request_error":"unavailable",code:"HTTP_"+res.status};
 const j=await res.json();const candidate=j.candidates?.[0];if(!candidate)return fail("NO_CANDIDATE");if(candidate.finishReason==="MAX_TOKENS")return fail("MAX_TOKENS");const raw=(candidate.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||"").join("");let rows;try{rows=JSON.parse(raw).summaries;}catch{return fail("INVALID_JSON");}
 if(!Array.isArray(rows)||rows.length!==input.length)return fail("ROW_COUNT");
 const summaries=input.map(x=>{const v=rows.find(y=>y.id===x.id)?.text;return typeof v==="string"&&v.trim()&&v.length<=150?v.trim():null;});
 if(summaries.some(x=>!x))return fail("SUMMARY_VALIDATION");
 const insights=input.map(x=>{const v=rows.find(y=>y.id===x.id)?.insight;return typeof v==="string"&&v.trim()&&v.length<=200?v.trim():null;});if(insights.some(x=>!x))return fail("INSIGHT_VALIDATION");const titles=input.map(x=>{const v=rows.find(y=>y.id===x.id)?.title;return typeof v==="string"&&v.trim()&&v.length<=60?v.trim():"주행 위험 분석";});const value={status:"ok",summaries,insights,titles};if(cache.size>=128)cache.delete(cache.keys().next().value);cache.set(hash,{time:Date.now(),value});return value;
 }catch(e){return fail(e?.name==="TimeoutError"?"TIMEOUT":"NETWORK_OR_RESPONSE");}finally{pending.delete(hash);}})();
 pending.set(hash,task);return task;
}
