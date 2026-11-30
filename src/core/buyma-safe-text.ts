// Normalize export copies only. BUYMA's returned errors reject accented Latin
// letters and registered marks even in a valid UTF-8 CSV.
export const BUYMA_CSV_TEXT_COLUMNS=new Set(['商品名','ブランド名','商品コメント','色サイズ補足','サイズ名称','色名称']);

export function normalizeBuymaCsvText(value:string):string{
 return value
  // Do not decompose Japanese: stripping all combining marks would turn ガ into カ.
  .replace(/\p{Script=Latin}\p{M}*/gu,part=>part.normalize('NFD').replace(/\p{M}/gu,''))
  .replace(/[®©™][\uFE0E\uFE0F]?/gu,'')
  .replace(/[#*0-9]\uFE0F?\u20E3/gu,'')
  // Preserve ordinary text symbols (e.g. arrows); remove pictographs when
  // presented as emoji, including their modifiers and joined components.
  .replace(/\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})*(?:\u200D\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})*)*/gu,part=>/[\uFE0F\u200D]|\p{Emoji_Presentation}/u.test(part)?'':part)
  .replace(/\p{Emoji_Presentation}[\uFE0E\uFE0F]?/gu,'');
}

export function normalizeBuymaCsvTable(table:{headers:readonly string[];rows:string[][]}){
 return {headers:table.headers,rows:table.rows.map(row=>row.map((value,index)=>BUYMA_CSV_TEXT_COLUMNS.has(table.headers[index])?normalizeBuymaCsvText(value):value))};
}
