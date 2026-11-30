import {useEffect,useState} from 'react';
// @ts-ignore Shared settings also read by the image editor.
import {readExperiments,writeExperiments,subscribeExperiments} from '../../public/studio/experimental.mjs';
export const experiments=[
 ['ocrTools','가격표 붙여넣기 · 연속 인식','가격표를 캡처한 뒤 붙여넣고, 다음 가격표는 준비된 인식기를 다시 사용합니다.','분석 → 가격표 이미지로 구매가 채우기'],
 ['splitImportQueue','상품 분석과 사진 수집 나눠 진행','사진을 받는 동안 다음 상품을 분석합니다. 정보 분석이 모두 끝나면 사진 수집 중에도 등록 준비를 할 수 있습니다.','가져온 상품 → 선택 상품 분석'],
 ['photoExportCache','변경 없는 출품 사진 재사용','CSV를 다시 받을 때 같은 사진의 공개 주소를 확인해 재사용합니다. 주소가 없거나 확인되지 않으면 다시 저장합니다.','등록 준비·일괄 출품 → CSV 다운로드'],
 ['brandLogoPresets','로고 위치·크기 기억하기','자주 쓰는 로고의 배치를 저장하고 필요할 때 불러옵니다. 로고는 직접 선택합니다.','이미지 편집 → 로고 보관함·선택한 로고 설정'],
 ['editPresets','대표·상세 사진 편집 설정','대표 사진과 상세 사진의 편집 설정을 따로 저장하고 불러옵니다.','이미지 일괄 편집 → 대표·상세 사진 설정'],
] as const;
export function useExperiment(id:string){const [enabled,setEnabled]=useState(()=>readExperiments()[id]===true);useEffect(()=>subscribeExperiments((values:Record<string,boolean>)=>setEnabled(values[id]===true)),[id]);return enabled;}
export function ExperimentalSettings(){
 const [values,setValues]=useState<Record<string,boolean>>(()=>readExperiments()),[message,setMessage]=useState('');
 useEffect(()=>subscribeExperiments(setValues),[]);
 function update(patch:Record<string,boolean>){try{setValues(writeExperiments(patch));setMessage('설정했습니다. 진행 중 작업은 마친 뒤, 다음 작업부터 적용됩니다.');}catch(error){setMessage((error as Error).message);}}
 return <section className="panel experiment-settings"><div className="panel-title"><h2>시험 기능</h2><span>{experiments.filter(([id])=>values[id]).length} / 5 사용 중</span></div><p>처음에는 속도 개선 기능 5개가 모두 켜져 있습니다. 불편한 기능은 여기서 바로 끄세요. 끄면 다음 작업부터 기존 방식으로 돌아갑니다.</p><p className="note">기능을 꺼도 상품·사진·로고와 저장한 편집 설정은 지워지지 않습니다. 이 설정은 현재 브라우저에 저장됩니다.</p><div className="size-editor-toolbar"><button onClick={()=>update(Object.fromEntries(experiments.map(([id])=>[id,true])))}>시험 기능 모두 켜기</button><button onClick={()=>update(Object.fromEntries(experiments.map(([id])=>[id,false])))}>모두 끄고 기존 방식 사용</button></div><div>{experiments.map(([id,title,description,path])=><div className="experiment-row" key={id}><label className="check"><input type="checkbox" checked={values[id]===true} onChange={e=>update({[id]:e.target.checked})}/><strong>{title}</strong><span>{values[id]?'켜짐':'꺼짐'}</span></label><p>{description}</p><small>사용 위치: {path}</small></div>)}</div>{message&&<p role="status" className="note">{message}</p>}</section>;
}
