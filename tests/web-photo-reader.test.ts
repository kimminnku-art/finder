import {describe,it,expect,vi} from 'vitest';
// @ts-ignore shared browser module
import {readWebPhotos} from '../public/studio/web-photo-reader.mjs';
// @ts-ignore shared browser module
import {readPublicPost} from '../public/studio/kream-reader.mjs';
const post='https://blog.naver.com/cityboy_kr/224215475881',image='https://postfiles.pstatic.net/MjAyNjExMjA/test/photo.jpg';
const fixture=()=>({kind:'web',post,downloadId:'web-naver-cityboy_kr-224215475881',title:'본문',photos:[{index:0,sourceUrl:image,src:'/api/studio/web-photos?image='+encodeURIComponent(image)}]});
describe('다른 사이트 이미지 클라이언트',()=>{
 it('네이버 주소를 서버로 보내고 원본 출처를 보존',async()=>{
  const fetcher=vi.fn(async(_url:string)=>Response.json(fixture()));const data=await readPublicPost(post,{fetcher});
  expect(fetcher).toHaveBeenCalledOnce();expect(fetcher.mock.calls[0][0]).toBe('/api/studio/web-photos?url='+encodeURIComponent(post));expect(data.photos[0].sourceUrl).toBe(image);
 });
 it.each(['https://evil.example/a.jpg','/api/studio/web-photos?image=https%3A%2F%2F127.0.0.1%2Fx.jpg','/api/studio/web-photos?image='+encodeURIComponent(image)+'&image='+encodeURIComponent(image)])('서버 응답의 외부 또는 잘못된 다운로드 경로 거부: %s',async(src)=>{
  const data=fixture();data.photos[0].src=src;await expect(readWebPhotos(post,{fetcher:async()=>Response.json(data)})).rejects.toThrow('다운로드 경로');
 });
 it('다른 게시물의 결과와 오류 응답을 그대로 성공 처리하지 않음',async()=>{
  await expect(readWebPhotos(post,{fetcher:async()=>Response.json({...fixture(),post:'https://blog.naver.com/other/123'})})).rejects.toThrow('형식');
  await expect(readWebPhotos(post,{fetcher:async()=>Response.json({error:'본문 사진 없음'},{status:400})})).rejects.toThrow('본문 사진 없음');
 });
});
