import type {StorageAdapter} from './storage';

const KEY='pf.ai-writing-prompt.v1';
export const LEGACY_WRITING_PROMPT=`일본 BUYMA 구매자가 제품의 특징을 이해할 수 있도록 자연스러운 일본어로 작성해줘.

상품명: 모든 콜라보 브랜드와 식별 가능한 모델명, 일본어 상품 종류를 우선하고 공간이 남으면 색상을 넣어줘. 설정한 글자 수 안에서 단어를 자르거나 근거 없는 인기·한정 표현을 넣지 마.

상품 설명: 원본 본문과 선택한 공식 설명을 근거로, 아래 내용을 소제목과 문단으로 구체적으로 풀어줘.
1. 어떤 제품인지와 콜라보의 특징을 소개해줘.
2. 확인된 소재·혼용률·원단 및 제작 방식이 있으면 정확히 설명해줘.
3. 로고 위치, 프린트·자수, 포켓, 여밈, 안감 등 확인된 디자인 디테일을 설명해줘.
4. 공식 자료에 있는 기능·착용감·실루엣만 소개해줘.
5. 색상과 모델 등 핵심 정보를 정리하고, 필요한 사이즈 정보는 간결하게 덧붙여줘.

자료가 충분하면 단순 나열 대신 각 특징을 문장으로 설명해줘. 없는 항목은 생략하고 소재만 보고 촉감·내구성·핏을 추측하지 마. 같은 말을 반복하거나 사이즈표로 분량을 채우지 마. 다른 판매자의 가격·추가요금·배송·재고·보증 문구와 고정 구매 주의사항은 넣지 마.`;

export const DEFAULT_WRITING_PROMPT=`日本のBUYMAの商品ページにそのまま使える、自然で具体的な日本語の商品名と商品説明を作成してください。

【商品名のルール】
すべてのコラボブランド、識別できるモデル名、日本語の商品種類を優先し、余裕があればカラーを加えてください。指定文字数（最大60字）以内。単語の途中で切らず、根拠のない「人気・限定・完売」は使わないでください。

【商品説明の構成】
冒頭：見出しを付けず、ブランド・商品名・確認できる魅力を2〜3文で紹介してください。
【デザイン】
確認できる配色、ロゴ・刺繍・プリントの位置や技法、ポケット、ボタン、シルエットなどを具体的に説明してください。特徴を羅列せず、見た目のポイントを短い段落で伝えてください。
【素材・ディテール】
確認済みの素材・混率、裏地、加工、縫製などを説明してください。素材名だけから肌触り・耐久性・経年変化・機能を推測しないでください。
【スタイリング】
商品種類と確認できる色・デザインに合うコーディネートを2〜3文で提案してください。「〜と合わせるのもおすすめです」のように提案として書き、未確認の着用感・季節適性・シルエットを事実として断定しないでください。
【商品詳細】
ブランド、商品名、品番、カラー、素材、原産国など、確認できた項目だけを「項目：値」の改行形式で簡潔にまとめてください。全サイズの採寸表で分量を埋めないでください。

【文字数・文章ルール】
説明全体は見出し・改行を含めBUYMA表示基準2,000字以内（全角1文字=2、半角1文字=1）。資料が十分なら1,600〜1,900字を目安にしてください。短い段落と空行で読みやすくし、同じ魅力を繰り返さないでください。
原文と選択された公式説明にない素材・品番・原産国・お手入れ注意事項は創作しないでください。情報がない項目や節は省略し、「原文に記載がない」「情報未確認」などの制作メモは掲載文に入れないでください。
参考文の固有商品名・キャラクター・刺繍・ボタンなどを別の商品へ流用しないでください。他の出品者の価格・追加料金・配送・在庫・保証と、固定の購入注意事項は入れないでください。`;

export function loadWritingPrompt(storage:StorageAdapter):string {
 const saved=storage.read<unknown>(KEY,null);
 if(saved===LEGACY_WRITING_PROMPT)return DEFAULT_WRITING_PROMPT;
 return typeof saved==='string'&&saved.length<=2000?saved:DEFAULT_WRITING_PROMPT;
}
export function saveWritingPrompt(storage:StorageAdapter,value:string):boolean {
 return value.length<=2000&&storage.write(KEY,value);
}
/** One-time adoption of the requested 60-character default; preserve later shorter preferences. */
export function writingTitleLimit(value:unknown,version:unknown):number {
 if(version!==2&&(value===40||value===undefined))return 60;
 return typeof value==='number'&&Number.isFinite(value)?Math.min(60,Math.max(10,Math.round(value))):60;
}
