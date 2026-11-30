import {SITE_ORIGIN} from '../../src/core/buyma-import';
import {makeOffer, type ShopOffer} from './supplier-capture';
import {workspaceHash} from '../../src/core/studio-navigation';

export const shopRequests = ['PF_SHOP_STATE','PF_SHOP_QUEUE','PF_SHOP_RETRY','PF_SHOP_PENDING','PF_SHOP_ACK'];
const key='pf.supplier.transfer.v1';
const destinations={registration:'BUYMA 등록 준비',listing:'일괄 출품',unpriced:'미계산 상품'} as const;
type Destination=keyof typeof destinations;
type Transfer = {offer:ShopOffer;destination?:Destination;tabId?:number;attempt?:number};
export async function handleShopMessage(api:any, m:any, sender:any, kind:string) {
  const read=await api.storage.local.get(key);
  const pending = read[key] as Transfer | undefined;
  const save=(value:Transfer|null)=>api.storage.local.set({[key]:value});
  const open=async(transfer:Transfer)=>{
    const url=SITE_ORIGIN+'/'+workspaceHash(destinations[transfer.destination??'registration']);
    // Keep the open listing drawer or registration edits when focusing a matching tab.
    const tabs=await api.tabs.query({url:SITE_ORIGIN+'/*'});
    const tab=tabs.find((t:any)=>t.url===url&&t.id===transfer.tabId)||
      tabs.find((t:any)=>t.url===url&&t.active)||tabs.find((t:any)=>t.url===url);
    const destination=tab ? await api.tabs.update(tab.id,{active:true}) : await api.tabs.create({url,active:true});
    await save({...transfer,tabId:destination.id,attempt:(transfer.attempt||0)+1});
    return {queued:true};
  };
  switch(m.type){
    case 'PF_SHOP_STATE':
      if(kind==='popup') return {pending:!!pending}; break;
    case 'PF_SHOP_QUEUE':
      if(kind!=='popup') break;
      if(pending) throw new Error('전송 대기 가격이 있습니다. 대기 가격 다시 보내기를 먼저 누르세요.');
      if(!Number.isInteger(m.tabId)) throw new Error('상품 탭을 다시 선택하세요.');
      const shop=await api.tabs.get(m.tabId);
      const destination=m.destination??'registration';
      if(!Object.hasOwn(destinations,destination))throw new Error('가격을 비교할 화면을 다시 선택하세요.');
      const transfer={offer:makeOffer(m.offer,shop.url),destination};
      await save(transfer);
      return open(transfer);
    case 'PF_SHOP_RETRY':
      if(kind!=='popup') break;
      if(!pending) throw new Error('전송 대기 중인 가격이 없습니다.');
      return open(pending);
    case 'PF_SHOP_PENDING':
      if(kind==='site') return pending && pending.tabId===sender.tab.id
        ? {offer:pending.offer,attempt:pending.attempt,destination:pending.destination??'registration'}
        : {offer:null}; break;
    case 'PF_SHOP_ACK':
      if(kind==='site' && pending?.offer.id===m.id && pending?.tabId===sender.tab.id){
        await save(null); return {saved:true};
      }
  }
  throw new Error('구매처 가격 전송 확인이 일치하지 않습니다.');
}
