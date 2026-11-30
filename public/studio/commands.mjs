const bound = (n,min,max)=>Math.max(min,Math.min(max,n));
export const EXAMPLES = ['조금 밝게, 따뜻하게','흑백으로 바꿔줘','정사각형으로 잘라줘','채도 +20, 대비 +10','가로 1200px로 줄여줘','문구 "오늘의 기록" 추가'];
export function parsePrompt(input){
  if(!input?.trim())return {operations:[],labels:[],error:'원하는 수정 내용을 입력해 주세요.'};
  if(input.length>500)return {operations:[],labels:[],error:'수정 요청은 500자 이내로 입력해 주세요.'};
  let s=input.trim().toLowerCase(),operations=[],labels=[];
  const fail=message=>({operations:[],labels:[],error:message});
  if(/(?:얼굴|눈|코|입|피부|사람|인물|몸|배경|물체|객체|지워|제거|없애|합성|추가해|복원|애니|만화|그림체|고화질|업스케일|부분|영역|except|background|face|remove|object)/.test(s.replace(/(?:문구|텍스트|text)\s*["“][^"”]+["”]\s*(?:추가해(?:줘)?|추가|넣어줘|넣기)?/gi,'')))return fail('배경 교체·물체 제거·인물 보정은 이 버전에서 지원하지 않습니다. 밝기, 색감, 회전, 자르기, 크기, 문구 추가를 사용할 수 있어요.');
  const texts=[...s.matchAll(/(?:문구|텍스트|text)\s*["“]([^"”]+)["”]\s*(?:추가해(?:줘)?|추가|넣어줘|넣기)?/g)];
  for(const m of texts){const original=input.match(/(?:문구|텍스트|text)\s*["“]([^"”]+)["”]/i)?.[1]||m[1];if(original.length>120)return fail('추가할 문구는 120자 이내로 입력해 주세요.');operations.push({type:'text',text:original});labels.push('문구: '+original);s=s.replace(m[0],'');}
  const clauses=s.split(/[,，;\n]|그리고|(?:해주고)|(?:해주세요)/).map(x=>x.trim()).filter(Boolean);
  for(let raw of clauses){
    let work=raw,found=false;
    const take=(pattern,fn)=>{work=work.replace(pattern,(...args)=>{found=true;fn(...args);return ' ';});};
    const adjust={type:'adjust'};
    take(/(밝기|대비|채도|색온도|온도|선명도|brightness|contrast|saturation|warmth|sharpness)\s*([+-]?\s*\d{1,3})\s*%?/g,(m,k,v)=>{const keys={밝기:'brightness',대비:'contrast',채도:'saturation',색온도:'warmth',온도:'warmth',선명도:'sharpness'};const key=keys[k]||k,n=Number(v.replace(/\s/g,''));if(n < (key==='sharpness'?0:-100)||n>100)throw Error('보정 수치는 -100~100, 선명도는 0~100으로 입력해 주세요.');adjust[key]=n;labels.push(k+' '+(n>0?'+':'')+n);});
    const strength=/아주|많이|훨씬|매우/.test(work)?30:/조금|살짝|약간|은은/.test(work)?10:20;
    take(/(?:더\s*)?밝(?:게|고|아지게)|brighter/g,()=>{adjust.brightness=strength;labels.push('밝기 +'+strength);});
    take(/(?:더\s*)?어둡(?:게|고)|어둡게|darker/g,()=>{adjust.brightness=-strength;labels.push('밝기 -'+strength);});
    take(/따뜻(?:하게|하고)|따스(?:하게|하고)|웜톤|warm(?:er)?/g,()=>{adjust.warmth=strength;labels.push('따뜻함 +'+strength);});
    take(/차갑(?:게|고)|시원(?:하게|하고)|쿨톤|cool(?:er)?/g,()=>{adjust.warmth=-strength;labels.push('따뜻함 -'+strength);});
    take(/선명(?:하게|하고)|또렷(?:하게|하고)|sharpen/g,()=>{adjust.sharpness=35;labels.push('선명도 +35');});
    take(/(?:채도(?:를)?\s*(?:높여|올려)|쨍하게|생생(?:하게|하고)|vibrant)/g,()=>{adjust.saturation=strength;labels.push('채도 +'+strength);});
    take(/(?:채도(?:를)?\s*(?:낮춰|줄여)|차분(?:하게|하고)|저채도|muted)/g,()=>{adjust.saturation=-strength;labels.push('채도 -'+strength);});
    take(/(?:대비(?:를)?\s*(?:높여|올려)|강한\s*대비)/g,()=>{adjust.contrast=strength;labels.push('대비 +'+strength);});
    take(/(?:대비(?:를)?\s*(?:낮춰|줄여)|부드럽(?:게|고))/g,()=>{adjust.contrast=-strength;labels.push('대비 -'+strength);});
    take(/흑백|그레이스케일|black\s*(?:and|&)\s*white|grayscale/g,()=>{adjust.grayscale=true;labels.push('흑백');});
    take(/세피아|sepia|빈티지/g,()=>{adjust.sepia=true;labels.push('세피아');});
    if(Object.keys(adjust).length>1)operations.push(adjust);
    take(/(?:(?:반시계\s*(?:방향)?|왼쪽|시계\s*방향)(?:으로)?\s*)?(90|180|270)\s*(?:도|°)\s*(?:회전|돌려)?|(?:반시계\s*(?:방향)?|왼쪽)(?:으로)?\s*(?:회전|돌려)|(?:시계\s*(?:방향)?|오른쪽)(?:으로)?\s*(?:회전|돌려)/g,(m,n)=>{const left=/반시계|왼쪽/.test(m),angle=Number(n||90);const degrees=left?360-angle:angle;operations.push({type:'rotate',degrees});labels.push((left?'왼쪽':'오른쪽')+' '+angle+'° 회전');});
    take(/(?:시계\s*방향|오른쪽으로)\s*/g,()=>{});
    take(/좌우\s*반전|가로\s*반전|flip\s*horizontal/g,()=>{operations.push({type:'flip',axis:'x'});labels.push('좌우 반전');});
    take(/상하\s*반전|세로\s*반전|flip\s*vertical/g,()=>{operations.push({type:'flip',axis:'y'});labels.push('상하 반전');});
    take(/정사각형|1\s*:\s*1|4\s*:\s*5|16\s*:\s*9|9\s*:\s*16|3\s*:\s*2/g,(m)=>{let ratio=1;if(m.includes(':')){const [a,b]=m.split(':').map(Number);ratio=a/b;}operations.push({type:'crop',ratio});labels.push((ratio===1?'1:1':m.replace(/\s/g,''))+' 중앙 자르기');});
    take(/(\d{1,5})\s*[x×]\s*(\d{1,5})\s*(?:px|픽셀)?/g,(m,a,b)=>{operations.push({type:'resize',width:Number(a),height:Number(b)});labels.push(a+' × '+b+'px');});
    take(/(?:가로|너비|width)\s*(\d{1,5})\s*(?:px|픽셀)?/g,(m,n)=>{operations.push({type:'resize',width:Number(n)});labels.push('가로 '+n+'px · 비율 유지');});
    take(/(?:세로|높이|height)\s*(\d{1,5})\s*(?:px|픽셀)?/g,(m,n)=>{operations.push({type:'resize',height:Number(n)});labels.push('세로 '+n+'px · 비율 유지');});
    const rest=work.replace(/(?:조금|살짝|약간|아주|많이|매우|훨씬|좀|더|사진(?:을)?|이미지(?:를)?|전체(?:를)?|중앙|가운데|비율(?:로)?|으로|하고|하게|해주세요|해줘|해주|바꿔줘|바꿔|만들어줘|만들어|잘라줘|잘라|자르기|줄여줘|줄여|키워줘|변경|적용|돌려줘|회전|부탁해요|주세요|주세요|줘|로|게|고|요|는|을|를|\s|[.!])/g,'');
    if(rest || !found)return fail('이 요청을 정확히 해석하지 못했어요: “'+raw+'”. 예시처럼 항목을 쉼표로 구분해 주세요. 요청 전체를 적용하지 않았습니다.');
  }
  if(!operations.length)return fail('수정 내용을 찾지 못했어요. 예: 조금 밝게, 따뜻하게');
  return {operations,labels,error:null};
}
export function safeParse(input){try{return parsePrompt(input);}catch(e){return {operations:[],labels:[],error:e.message};}}
