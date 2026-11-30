import {unzipSync} from 'fflate';
import type {RegistrationTarget} from './batch-actions';

export type BuymaReportLocation = {file: string; row: number; size: string; color: string};
export type BuymaReportIssue = {
  message: string;
  advice: string;
  target: RegistrationTarget;
  locations: BuymaReportLocation[];
};
export type BuymaReportProduct = {
  managementId: string;
  productId: string;
  title: string;
  status: 'failed' | 'success' | 'unknown';
  issues: BuymaReportIssue[];
};
export type BuymaErrorReport = {hasResult: boolean; products: BuymaReportProduct[]};
type ReportRow = BuymaReportLocation & {
  managementId: string; productId: string; title: string; messages: string[]; success: boolean;
};
const maxBytes = 32 * 1024 * 1024;
const invalidCsv = 'CSV의 열 또는 따옴표 형식을 읽을 수 없습니다. BUYMA에서 내려받은 원본을 선택하세요.';

function readText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    try {
      return new TextDecoder('shift_jis', {fatal: true}).decode(bytes);
    } catch {
      throw new Error('CSV의 문자 인코딩을 읽을 수 없습니다. BUYMA의 UTF-8 또는 Shift_JIS 파일을 선택하세요.');
    }
  }
}

function* csvRecords(input: string): Generator<string[]> {
  let cells: string[] = [], cell = '', quoted = false, closed = false, cellCount = 0;
  const finishCell = () => {
    if (cells.length >= 512 || ++cellCount > 2000000) throw new Error('한 번에 확인할 수 있는 CSV 크기를 초과했습니다.');
    cells.push(cell);
    cell = '';
    closed = false;
  };
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (input[i + 1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === ',') {
      finishCell();
    } else if (ch === '\r' || ch === '\n') {
      finishCell();
      yield cells;
      cells = [];
      if (ch === '\r' && input[i + 1] === '\n') i++;
    } else if (closed || (ch === '"' && cell)) {
      throw new Error(invalidCsv);
    } else if (ch === '"') {
      quoted = true;
    } else {
      cell += ch;
    }
  }
  if (quoted) throw new Error(invalidCsv);
  if (cells.length || cell || closed) { finishCell(); yield cells; }
}

const guides: ReadonlyArray<[RegExp, RegistrationTarget, string]> = [
  [/サイズ.{0,30}(20個|20件)|20個.{0,20}サイズ/, 'sizes', '등록 준비에서 출품에 포함할 사이즈를 20개 이하로 줄이세요. 재고 없는 사이즈도 개수에 포함됩니다.'],
  [/テーマ/, 'theme', '등록 준비의 BUYMA 테마에서 이 상품에 적용 가능한 테마를 선택하거나 ‘지정 없음’으로 바꾸세요.'],
  [/商品管理番号/, 'management', '상품관리번호를 확인하세요. 다른 상품에 같은 번호가 있는지도 확인하세요.'],
  [/検索用サイズ|日本参考サイズ/, 'reference-sizes', '선택한 카테고리에 맞는 일본 기준 사이즈를 지정하세요.'],
  [/在庫|買付可数量/, 'sizes', '출품에 포함한 사이즈의 재고 상태와 구매 가능 수량을 확인하세요.'],
  [/色サイズ補足|色[・･]サイズ補足/, 'csv', '등록 준비에서 색·사이즈 보충 정보와 BUYMA의 글자 수 제한을 확인하세요.'],
  [/サイズ/, 'sizes', '해당 사이즈의 이름, 순서, 포함 여부를 확인하세요.'],
  [/色系統|色名称|カラー/, 'color', '등록 준비의 CSV 설정에서 색 명칭과 색 계통을 확인하세요.'],
  [/商品イメージ|商品画像|画像/, 'photos', '등록할 상품 사진의 순서, 개수와 BUYMA에서 열 수 있는 이미지 주소를 확인하세요.'],
  [/配送方法|発送方法/, 'csv', '배송방법 ID가 BUYMA 계정에 등록되어 있고 필요한 추가요금과 일치하는지 확인하세요.'],
  [/購入期限/, 'csv', '구매기한을 확인하세요. 기존 상품을 수정한다면 BUYMA에서 해당 상품의 허용 기한을 확인하세요.'],
  [/単価|商品価格|販売価格|出品価格|参考価格/, 'price', '상품 기본 판매가와 참고가격을 원문에 표시된 조건에 맞게 확인하세요.'],
  [/ブランド/, 'brand', '선택한 대표 브랜드와 BUYMA 브랜드 코드를 확인하세요.'],
  [/カテゴリ/, 'category', '상품에 맞는 BUYMA 카테고리와 해당 카테고리의 입력 조건을 확인하세요.'],
  [/商品コメント|商品説明/, 'body', '일본어 상품 설명의 필수 내용과 글자 수를 확인하세요.'],
  [/商品名/, 'title', '일본어 상품명과 글자 수를 확인하세요.'],
  [/買付先|買付エリア|発送エリア/, 'csv', '등록 준비의 구매처와 구매·발송 지역 설정을 확인하세요.'],
];

function tablesFromZip(input: Uint8Array): {name: string; bytes: Uint8Array}[] {
  const chosen = new Map<string, {name: string; preference: number; bytes: number}>();
  let folder: string | undefined;
  try {
    // Inspect central-directory sizes before inflating. Prefer one encoding per table.
    unzipSync(input, {filter(entry) {
      if (entry.name.split('/').includes('__MACOSX')) return false;
      const match = /^(.*\/)?(items|colorsizes)(?:\.(utf8|sjis))?\.csv$/i.exec(entry.name);
      if (!match) return false;
      const directory = match[1] || '';
      if (folder !== undefined && folder !== directory) throw new Error('ZIP 안에 여러 결과 폴더가 있습니다. 한 번에 한 결과 파일을 선택하세요.');
      folder = directory;
      const table = match[2].toLowerCase(), format = match[3]?.toLowerCase();
      const preference = format === 'utf8' ? 2 : format === 'sjis' ? 0 : 1;
      const prev = chosen.get(table);
      if (prev?.preference === preference) throw new Error('ZIP에 이름이 같은 결과 CSV가 여러 개 있습니다.');
      if (!prev || preference > prev.preference) chosen.set(table, {name:entry.name, preference, bytes:entry.originalSize});
      return false;
    }});
    if (!chosen.size) throw new Error('ZIP에서 BUYMA의 items 또는 colorsizes CSV를 찾지 못했습니다.');
    if (Array.from(chosen.values()).reduce((n,f)=>n+f.bytes,0)>maxBytes) throw new Error('압축을 푼 CSV 크기가 32MB를 초과합니다.');
    const names = new Set(Array.from(chosen.values(), f=>f.name));
    const files = unzipSync(input, {filter: entry=>names.has(entry.name)});
    return Array.from(chosen.values(), f=>({name:f.name.split('/').pop()!, bytes:files[f.name]}));
  } catch (err) {
    if (err instanceof Error && /[가-힣]/.test(err.message)) throw err;
    throw new Error('ZIP을 읽을 수 없습니다. BUYMA에서 내려받은 원본 ZIP을 선택하세요.');
  }
}

export async function readBuymaErrorReport(file: Blob & {name: string}): Promise<BuymaErrorReport> {
  if (file.size > maxBytes) throw new Error('32MB 이하의 BUYMA 결과 파일을 선택하세요.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const zip = /\.zip$/i.test(file.name);
  if (!zip && !/\.csv$/i.test(file.name)) throw new Error('BUYMA에서 내려받은 ZIP 또는 CSV를 선택하세요.');
  const tables = zip ? tablesFromZip(bytes) : [{name:file.name, bytes}];
  const records: ReportRow[] = [];
  let hasResult = false;
  for (const table of tables) {
    const reader = csvRecords(readText(table.bytes).replace(/^\uFEFF/,''));
    const first = reader.next();
    if (first.done) throw new Error('CSV에 제목 행이 없습니다.');
    const header = first.value.map(h=>h.trim());
    const col = (...names: string[]) => header.findIndex(h=>names.includes(h));
    const id = col('商品ID'), management = col('商品管理番号'), title = col('商品名');
    const size = col('サイズ名称'), color = col('色名称');
    const message = col('エラーメッセージ','エラー内容','エラー理由');
    const result = col('処理結果','登録結果','処理ステータス');
    if (id<0 && management<0 && title<0 && message<0) throw new Error('BUYMA 상품 또는 처리 결과 CSV의 제목 행을 찾지 못했습니다.');
    hasResult ||= message>=0 || result>=0;
    let row = 1;
    for (const record of reader) {
      row++;
      if (record.every(s=>s==='')) continue;
      if (record.length!==header.length) throw new Error(table.name+'의 '+row+'번째 레코드 열 수가 제목 행과 다릅니다.');
      const value = (i: number)=>(record[i]||'').trim();
      const outcome = value(result);
      const messages = value(message).split(/\r\n|\r|\n/).map(s=>s.trim()).filter(Boolean);
      const success = /^(成功|正常終了|登録成功|更新成功|処理成功|OK)$/i.test(outcome);
      if (!messages.length && /^(?:失敗|エラー|登録失敗|更新失敗|処理失敗|異常終了|NG)$/i.test(outcome)) messages.push(outcome);
      records.push({file:table.name, row, size:value(size), color:value(color), managementId:value(management), productId:value(id), title:value(title), messages, success});
    }
  }
  if (!hasResult) return {hasResult:false, products:[]};

  const ids = new Map<string,Set<string>>();
  for (const r of records) {
    if (r.productId && r.managementId) {
      if (!ids.has(r.managementId)) ids.set(r.managementId,new Set());
      ids.get(r.managementId)!.add(r.productId);
    }
  }
  const products = new Map<string,BuymaReportProduct>();
  const issues = new Map<string,Map<string,BuymaReportIssue>>();
  for (const r of records) {
    const candidates = ids.get(r.managementId);
    const productId = r.productId || (candidates?.size===1 ? [...candidates][0] : '');
    const key = productId ? 'id:'+productId : r.managementId ? 'manager:'+r.managementId : 'row:'+r.file+':'+r.row;
    let product = products.get(key);
    if (!product) {
      product = {managementId:r.managementId, productId, title:r.title, status:'unknown', issues:[]};
      products.set(key,product);
      issues.set(key,new Map());
    }
    product.title ||= r.title;
    product.managementId ||= r.managementId;
    if (r.success && product.status==='unknown') product.status='success';
    for (const raw of new Set(r.messages)) {
      product.status='failed';
      const byMessage = issues.get(key)!;
      let issue=byMessage.get(raw);
      if (!issue) {
        const rule = guides.find(([test])=>test.test(raw));
        issue={message:raw, advice:rule?.[2]||'BUYMA 오류 원문에 표시된 항목을 확인하세요.', target:rule?.[1]||'csv', locations:[]};
        byMessage.set(raw,issue);
        product.issues.push(issue);
      }
      issue.locations.push({file:r.file,row:r.row,size:r.size,color:r.color});
    }
  }
  return {hasResult:true,products:[...products.values()]};
}
