export const PURCHASE_PERIOD_DAYS=90;
// Owner's stock-inquiry notice, visually matched to the supplied PNG and verified
// anonymously on 2026-11-10. Product photos are added by the owner in BUYMA.
export const FIXED_NOTICE_IMAGE_URL='https://cdn-images.buyma.com/imgdata/item/261106/0140575837/847087937/org.jpg';

// BUYMA purchase deadlines are calendar dates in Japan, regardless of device timezone.
export function purchaseDeadline(now:Date=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const part=(type:string)=>Number(parts.find(p=>p.type===type)?.value);
 return new Date(Date.UTC(part('year'),part('month')-1,part('day')+PURCHASE_PERIOD_DAYS)).toISOString().slice(0,10).replace(/-/g,'/');
}
