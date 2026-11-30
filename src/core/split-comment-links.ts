import {offerSizeKey} from './listing-pricing';
import {sortSizeItems} from './size-rows';

export interface SplitLinkGroup {
  familyId: string;
  managementId: string;
  sizes: string[];
}

const heading = '【他のサイズをお探しの方へ】';
const intro = '下記のサイズをご希望の方は、別の商品ページをご覧ください。';

function isListingDate(line: string): boolean {
  const text = line.normalize('NFKC').trim();
  const date = /(?:\d{4}\s*年\s*)?\d{1,2}\s*月\s*\d{1,2}\s*日|(?:\d{2,4}\s*[./-]\s*)?\d{1,2}\s*[./-]\s*\d{1,2}(?!\d)/;
  if (!date.test(text)) return false;
  if (/(?:更新|確認|現在|時点|掲載|記載|基準|作成|出品|日付|기준|확인|작성|업데이트)/.test(text)) return true;
  // A standalone date, optionally decorated or followed by a Japanese weekday.
  // A release date embedded in the product story is not the listing date.
  const rest = text.replace(date, '').replace(/\(?[日月火水木金土]曜?(?:日)?\)?/g, '');
  return /^[\s※★☆【】「」〔〕〈〉()\[\]・:./-]*$/.test(rest);
}

export function splitSizeNotice(siblings: ReadonlyArray<Pick<SplitLinkGroup, 'sizes'>>): string {
  const sizeLines: string[] = [];
  for (const group of siblings) {
    const sizes = group.sizes.map(size => offerSizeKey(size.replace(/\s+/g, ' '))).filter(Boolean);
    const sorted = sortSizeItems([...new Set(sizes)], size => size);
    if (sorted.length) sizeLines.push('・' + sorted.join(' / '));
  }
  return sizeLines.length ? [heading, intro, ...sizeLines].join('\n') : '';
}

export function initialSplitComment(comment: string, siblings: SplitLinkGroup[]): string {
  if (!comment.trim()) return comment;
  const notice = splitSizeNotice(siblings);
  if (!notice) return comment;
  const newline = comment.match(/\r\n|\n|\r/)?.[0] ?? '\n';
  const lines = comment.split(/\r\n|\n|\r/);
  const block = notice.split('\n');
  const existing = lines.indexOf(heading);
  if (existing >= 0) {
    // Leave seller-authored guidance and manually added links in place.
    if (lines[existing + 1] !== intro) return comment;
    let end = existing + 2;
    while (lines[end]?.startsWith('・')) end++;
    if (lines.slice(existing + 2, end).some(line => /https?:\/\//i.test(line))
        || (lines[end]?.trim() && !lines[end].startsWith('【'))) return comment;
    lines.splice(existing, end - existing, ...block);
  } else {
    const date = lines.findIndex(isListingDate);
    if (date < 0) lines.unshift(...block, '');
    else {
      const next = lines[date + 1];
      lines.splice(date + 1, 0, ...block, ...(next?.trim() ? [''] : []));
    }
  }
  return lines.join(newline);
}

// An unchanged generated notice can be regenerated if sibling stock changes.
// Once the seller edits the notice itself, retain their complete comment verbatim.
export function editedSplitComment(value: string, previous: string, siblings: SplitLinkGroup[], wasManual: boolean) {
  const lines = value.split('\n');
  const notice = splitSizeNotice(siblings);
  const start = lines.indexOf(heading);
  const blockLength = notice.split('\n').length;
  if (notice && start >= 0 && lines.slice(start, start + blockLength).join('\n') === notice) {
    const before = lines.slice(0, start), after = lines.slice(start + blockLength);
    if (!/https?:\/\//i.test(after.find(line => line.trim()) ?? '')) {
      for (const rest of after[0] === '' ? [after.slice(1), after] : [after]) {
        const body = [...before, ...rest].join('\n');
        if (!body.trim() || initialSplitComment(body, siblings) === value) return {body, manual:false};
      }
    }
  }
  return {body:value, manual:!!value.trim() && (wasManual || previous.includes(heading))};
}
