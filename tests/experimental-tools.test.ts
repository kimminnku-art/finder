import {afterEach,describe,it,expect,vi} from 'vitest';
// @ts-ignore Shared browser settings.
import {readExperiments,writeExperiments,experimentIds,EXPERIMENT_KEY} from '../public/studio/experimental.mjs';
import {OcrSession} from '../src/core/ocr-session';
const storage=()=>{const map=new Map<string,string>();return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);}} as Storage;};
afterEach(()=>vi.useRealTimers());
describe('independent reversible experiments',()=>{
 it('starts enabled and all off preserves unrelated data',()=>{const s=storage();s.setItem('photos','keep');expect(Object.values(readExperiments(s))).toEqual([true,true,true,true,true]);writeExperiments({ocrTools:false},s);expect(readExperiments(s).photoExportCache).toBe(true);writeExperiments(Object.fromEntries(experimentIds.map((id:string)=>[id,false])),s);expect(Object.values(readExperiments(s)).every(v=>v===false)).toBe(true);expect(s.getItem('photos')).toBe('keep');writeExperiments({editPresets:true},s);expect(readExperiments(s).editPresets).toBe(true);expect(readExperiments(s).ocrTools).toBe(false);});
 it('corrupt saved flags disable experiments without resetting data',()=>{const s=storage();s.setItem(EXPERIMENT_KEY,'broken');expect(Object.values(readExperiments(s)).every(v=>v===false)).toBe(true);expect(s.getItem(EXPERIMENT_KEY)).toBe('broken');});
 it('refuses to claim settings saved when storage fails',()=>{expect(()=>writeExperiments({ocrTools:false},{getItem:()=>null,setItem:()=>{throw Error('full');}})).toThrow('full');});
});
describe('OCR session lease',()=>{
 const factory=()=>vi.fn(async()=>({reinitialize:vi.fn(async()=>{}),terminate:vi.fn(async()=>{})}));
 it('reuses only healthy engine and resets its language for the next price chart',async()=>{const create=factory(),s=new OcrSession<Awaited<ReturnType<typeof create>>>();const first=await s.acquire('eng',create);await s.setLanguage('eng+kor');await s.release(true,true);expect(await s.acquire('eng',create)).toBe(first);expect(create).toHaveBeenCalledTimes(1);expect(first.reinitialize.mock.calls).toEqual([['eng+kor'],['eng']]);await s.release(true,false);expect(first.terminate).toHaveBeenCalledTimes(1);await s.acquire('eng',create);expect(create).toHaveBeenCalledTimes(2);await s.dispose();});
 it('rejects overlapping images and discards failed engine',async()=>{const create=factory(),s=new OcrSession();const first=await s.acquire('eng',create);await expect(s.acquire('eng',create)).rejects.toThrow('끝난 뒤');await s.release(false,true);expect(first.terminate).toHaveBeenCalledTimes(1);await s.acquire('eng',create);expect(create).toHaveBeenCalledTimes(2);await s.dispose();});
 it('terminates a late engine created after panel is closed',async()=>{let resolve!:(v:any)=>void;const s=new OcrSession(),late={reinitialize:vi.fn(),terminate:vi.fn(async()=>{})};const pending=s.acquire('eng',()=>new Promise(r=>{resolve=r;}));await s.dispose();resolve(late);await expect(pending).rejects.toThrow('취소');expect(late.terminate).toHaveBeenCalledTimes(1);});
 it('releases cached engine after five idle minutes',async()=>{vi.useFakeTimers();const s=new OcrSession(),engine=await s.acquire('eng',factory());await s.release(true,true);await vi.advanceTimersByTimeAsync(300000);expect(engine.terminate).toHaveBeenCalledTimes(1);});
});
