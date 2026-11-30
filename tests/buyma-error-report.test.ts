import {describe, expect, it} from 'vitest';
import {strToU8, zipSync} from 'fflate';
import {readBuymaErrorReport} from '../src/core/buyma-error-report';

const limit = 'サイズは20個を超えて登録できません。';
const theme = 'テーマ「韓国デザイナーズブランド」は該当のブランドでは選択できません。';
function file(name: string, text: string | Uint8Array) {
  return new File([typeof text === 'string' ? text : new Uint8Array(text).buffer], name);
}
function archive(files: Record<string, string>) {
  return file('items_12345678_result.zip', zipSync(Object.fromEntries(Object.entries(files).map(([name, content])=>[name,strToU8(content)]))));
}

describe('BUYMA 처리 결과 확인', () => {
  it('같은 상품의 오류 문구는 상품과 사이즈 행에 반복되어도 한 번만 집계하고 위치는 보존한다', async () => {
    const item = '商品ID,商品管理番号,商品名,商品コメント,エラーメッセージ\r\n,PF-1,"靴, ""黒""","一行\r\n二行",'+limit;
    const sizes = '商品ID,商品管理番号,サイズ名称,色名称,エラーメッセージ\r\n,PF-1,25,黒,'+limit+'\r\n,PF-1,26,黒,"'+limit+'\r\n'+theme+'"';
    const report = await readBuymaErrorReport(archive({'nested/items.utf8.csv':item,'nested/colorsizes.utf8.csv':sizes,
      'nested/items.sjis.csv':'ignored','nested/colorsizes.sjis.csv':'ignored','__MACOSX/items.utf8.csv':'ignored'}));
    expect(report.hasResult).toBe(true);
    expect(report.products).toHaveLength(1);
    expect(report.products[0]).toMatchObject({managementId:'PF-1',title:'靴, "黒"',status:'failed',issues:[
      {message:limit,target:'sizes',locations:[{file:'items.utf8.csv',row:2},{file:'colorsizes.utf8.csv',row:2,size:'25',color:'黒'},{row:3,size:'26'}]},
      {message:theme,target:'theme',locations:[{row:3}]}
    ]});
  });
  it('CP932 단독 파일을 읽고 이름이 없는 결과 행도 보여준다',async()=>{
    const bytes=Uint8Array.from(Buffer.from('j6SVaYrHl52U1I2GLINHg4mBW4OBg2KDWoFbg1cNClBGLVMsg1SDQ4NZgs0yMIzCgvCStIKmgsSTb5hegsWCq4LcgrmC8YFC','base64'));
    const result=await readBuymaErrorReport(file('colorsizes.sjis.csv',bytes));
    expect(result.products[0]).toMatchObject({managementId:'PF-S',title:'',issues:[{message:limit,target:'sizes'}]});
  });
  it('일반 내보내기 데이터나 빈 오류 열은 등록 성공으로 추정하지 않는다',async()=>{
    const regular=await readBuymaErrorReport(file('items.csv','\uFEFF商品ID,公開ステータス,商品名\n11,出品中,A'));
    expect(regular).toEqual({hasResult:false,products:[]});
    const result=await readBuymaErrorReport(file('items.csv','商品管理番号,エラーメッセージ,処理結果\na,,\nb,,成功\nc,,失敗'));
    expect(result.products.map(p=>p.status)).toEqual(['unknown','success','failed']);
    expect(result.products[2].issues[0].message).toBe('失敗');
  });
  it('ID 하나만 있는 사이즈 행도 연결하고 같은 이름의 상품은 구분한다',async()=>{
    const result=await readBuymaErrorReport(archive({
      'items.csv':'商品ID,商品管理番号,商品名\n11,A,同名\n12,B,同名',
      'colorsizes.csv':'商品ID,商品管理番号,サイズ名称,エラーメッセージ\n,A,S,初めて見る警告\n12,,M,'+theme
    }));
    expect(result.products.map(p=>[p.productId,p.managementId,p.issues.length])).toEqual([['11','A',1],['12','B',1]]);
    expect(result.products[0].issues[0].target).toBe('csv');
    expect(result.products[0].issues[0].message).toBe('初めて見る警告');
  });
  it('서로 다른 상품 ID가 같은 관리번호를 쓰면 식별할 수 없는 행을 별도로 둔다',async()=>{
    const result=await readBuymaErrorReport(file('items.csv','商品ID,商品管理番号,商品名,エラーメッセージ\n10,AA,x,\n11,AA,y,\n,AA,,確認'));
    expect(result.products.map(p=>[p.productId,p.status])).toEqual([['10','unknown'],['11','unknown'],['','failed']]);
  });
  it('지원하지 않는 파일·손상 ZIP·잘린 CSV를 안내한다',async()=>{
    await expect(readBuymaErrorReport(file('memo.csv','メモ,価格\nA,2'))).rejects.toThrow('제목 행');
    await expect(readBuymaErrorReport(file('invalid.zip','not a zip'))).rejects.toThrow('ZIP');
    await expect(readBuymaErrorReport(archive({'notes.csv':'a,b'}))).rejects.toThrow('찾지');
    await expect(readBuymaErrorReport(file('items.csv','商品ID,エラーメッセージ\n11,"abc'))).rejects.toThrow('따옴표');
  });
});
