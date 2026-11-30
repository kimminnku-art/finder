import data from '../data/buyma-themes.json';
import koreanLabels from '../data/buyma-theme-labels-ko.json';
const labels:Record<string,string>=koreanLabels;
export const buymaThemes:readonly {id:string;name:string}[]=data.themes;
export const buymaThemeSource={source:data.source,sourceUrl:data.sourceUrl,importedAt:data.importedAt,extractedAt:data.extractedAt,sha256:data.sha256};
export function isBuymaThemeId(value:unknown):boolean{return value===undefined||value===''||(typeof value==='string'&&buymaThemes.some(theme=>theme.id===value));}
export function themeLabel(id?:string){return labels[id||'0']||buymaThemes.find(theme=>theme.id===id)?.name||'알 수 없는 테마';}
const aliases:Record<string,string>={'0':'지정 없음 미지정','1':'일본 미입고 해외 한정','2':'VIP 세일 고객 우대','57':'콜라보 협업 콜라보레이션','68':'일본 없는 사이즈','85':'구하기 어려운 희귀','130':'남성 캐주얼','131':'남성 럭셔리','132':'남성 디자이너','133':'남성 비즈니스','159':'재고 정리 세일','163':'유니섹스 남녀 공용','177':'슈프림 노스페이스 콜라보','178':'슈프림 꼼데가르송 콜라보','179':'트렌드 캐주얼','180':'오피스 캐주얼','183':'어른 캐주얼','184':'한국 패션','186':'부모 자녀 패밀리 세트','187':'슈프림 루이비통 콜라보','190':'선물 세트','196':'한국 화장품 코스메틱','197':'그로구','198':'포켓몬 pokemon','199':'토이스토리','200':'빈티지 중고 구제','201':'치이카와 산리오 미니소 콜라보'};
const normalize=(value:string)=>value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,'');
export function searchBuymaThemes(query:string){const term=normalize(query.trim());return !term?[...buymaThemes]:buymaThemes.filter(theme=>theme.id===query.trim()||normalize(themeLabel(theme.id)+' '+theme.name+' '+(aliases[theme.id]||'')).includes(term));}
