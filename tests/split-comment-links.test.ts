import {describe, expect, it} from 'vitest';
import {editedSplitComment, initialSplitComment, type SplitLinkGroup} from '../src/core/split-comment-links';

const group = (...sizes: string[]): SplitLinkGroup => ({familyId:'item', managementId:'sibling', sizes});
const heading = '【他のサイズをお探しの方へ】';

describe('다른 가격 묶음 사이즈 안내', () => {
  it('본문만 수정하면 자동 안내를 별도로 보관해 다음 생성에서 최신 사이즈를 반영한다', () => {
    const siblings = [group('M')];
    const comment = initialSplitComment('2026/11/28\n\n説明一', siblings);
    const edit = editedSplitComment(comment.replace('説明一','説明二'), comment, siblings, false);
    expect(initialSplitComment(edit.body, siblings)).toBe(comment.replace('説明一','説明二'));
    expect(edit.manual).toBe(false);
    expect(initialSplitComment(edit.body,[group('L')])).not.toContain('・M');
  });
  it('안내문 중간을 편집하거나 링크를 입력하면 글자 하나도 다시 붙이지 않는다', () => {
    const siblings = [group('M')];
    const comment = initialSplitComment('説明', siblings);
    for(const updated of [comment.replace('へ】','へ'),comment.replace('・M','・M\nhttps://www.buyma.com/item/123/'), '完全に書き直した本文']){
      expect(editedSplitComment(updated,comment,siblings,false)).toEqual({body:updated,manual:true});
    }
    expect(editedSplitComment('編集した本文','編',siblings,true)).toEqual({body:'編集した本文',manual:true});
    expect(editedSplitComment('説明','',siblings,false)).toEqual({body:'説明',manual:false});
  });
  it('날짜 다음 줄에 묶음별 실제 사이즈를 표시하고 본문과 줄바꿈을 유지한다', () => {
    const comment = '新作のご紹介\r\n【在庫確認日】２０２６年１１月２８日\r\n\r\n刺繍が特徴です。';
    const result = initialSplitComment(comment, [group('30.5', '25.5', '29', '25', '25'), group('XL 割引相談可', 'S +3000円')]);
    expect(result.split('\r\n')).toEqual(['新作のご紹介','【在庫確認日】２０２６年１１月２８日',heading,
      '下記のサイズをご希望の方は、別の商品ページをご覧ください。','・25 / 25.5 / 29 / 30.5','・S / XL','','刺繍が特徴です。']);
    expect(result).not.toMatch(/https|商品ページ：|cm/);
  });
  it('독립된 날짜를 찾고, 본문의 발매일을 안내 기준일로 사용하지 않는다', () => {
    expect(initialSplitComment('2024年9月4日に発売されたモデル。\n[2026/11/28]\n本文', [group('M')]))
      .toMatch(new RegExp('発売されたモデル。\n\\[2026/11/28\\]\n' + heading));
    expect(initialSplitComment('2024年9月4日に発売されたモデル。', [group('M')])).toMatch(/^【他のサイズ/);
  });
  it('빈 설명이나 다른 사이즈가 없으면 기존 설명을 그대로 반환한다', () => {
    expect(initialSplitComment(' ', [group('M')])).toBe(' ');
    expect(initialSplitComment('商品説明', [group(), group(' ')])).toBe('商品説明');
  });
  it('동일 초안을 반복 생성해도 문구가 중복되지 않고 묶음 변경을 반영한다', () => {
    const once = initialSplitComment('2026.11.28\n本文', [group('M')]);
    expect(initialSplitComment(once, [group('M')])).toBe(once);
    const changed = initialSplitComment(once, [group('L', 'XL')]);
    expect(changed).toContain('・L / XL');
    expect(changed).not.toContain('・M');
    expect(initialSplitComment(changed.replace('・L / XL','・L / XL\nhttps://www.buyma.com/item/123/'), [group('S')]))
      .toContain('・L / XL\nhttps://www.buyma.com/item/123/');
  });
  it('US 구분·허리와 기장·직접 입력한 단위를 보존한다', () => {
    const result = initialSplitComment('本文', [group('23.5cm (US 4.5)', '23.5cm (US 5)'), group('W28-L30')]);
    expect(result).toContain('・23.5cm (US 4.5) / 23.5cm (US 5)');
    expect(result).toContain('・W28-L30');
  });
});
