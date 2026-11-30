export const FIXED_PURCHASE_NOTICE=`【ご購入前の注意事項】

★【関税・消費税・送料】込みの価格となっておりますので、安心してお買い求めください。

★海外からのお取り寄せ商品のため、買付先の状況や国際配送、通関手続き等により、お届けまでに通常よりお時間をいただく場合がございます。

★サイズは実寸を基準としておりますが、採寸方法により多少の誤差が生じる場合がございます。あらかじめご了承ください。

★お使いのパソコンやスマートフォンの画面設定、撮影時の照明などにより、実際の商品と色味が若干異なる場合がございます。

★付属品（箱・保存袋・ショッパー等）は、ブランドや買付先、入荷時期によって異なる場合がございます。付属品についてご希望がございましたら、ご購入前にお問い合わせください。`;

export const SIZE_SUPPLEMENT_LIMIT=2000;
export const PRODUCT_COMMENT_LIMIT=3000;
// BUYMA's editor displays the allowance in half-width characters.
export function buymaTextLength(value:string){return [...value.replace(/\r\n?/g,'\n')].reduce((total,ch)=>{const n=ch.codePointAt(0)!;return total+(n<=0x7f||(n>=0xff61&&n<=0xff9f)?1:2);},0);}
