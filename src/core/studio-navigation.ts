export type PhotoLaunch={id:string;mode:'single'|'batch';photoIds:string[]};
export type EditorState={dirty:boolean;busy:boolean;saving:boolean;ready:boolean};
export const idleEditorState:EditorState={dirty:false,busy:false,saving:false,ready:false};
const routes:Record<string,string>={'분석 워크스페이스':'#workspace','가져온 상품':'#buyma-import','이미지 편집':'#image-studio','BUYMA 등록 준비':'#registration','일괄 출품':'#batch-listing','미계산 상품':'#batch-unpriced','검색 기록':'#history','수수료 설정':'#fees','시험 기능':'#experiments','사용 가이드':'#guide'};
export function workspaceTab(hash:string){if(hash.startsWith('#buyma-import'))return '가져온 상품';return Object.keys(routes).find(tab=>routes[tab]===hash)||'분석 워크스페이스';}
export function workspaceHash(tab:string){return routes[tab]||'#workspace';}
export function editorLeaveMessage(state:EditorState){return state.busy||state.saving?'사진 처리·저장이 끝난 뒤 이동하세요.':state.dirty?'저장하지 않은 사진 편집이 있습니다. 편집을 닫고 이동할까요?':'';}
