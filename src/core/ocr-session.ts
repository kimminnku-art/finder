type Engine={reinitialize:(language:string)=>Promise<unknown>;terminate:()=>Promise<unknown>};
/** One lease at a time; stale factory results and failed engines are never reused. */
export class OcrSession<T extends Engine>{
 private engine:T|null=null;private language='';private leased=false;private epoch=0;private idle:ReturnType<typeof setTimeout>|undefined;
 async acquire(language:string,create:()=>Promise<T>){
  if(this.leased)throw Error('현재 가격표 인식이 끝난 뒤 다시 시도하세요.');
  this.leased=true;clearTimeout(this.idle);const epoch=this.epoch;
  try{
   if(!this.engine){const engine=await create();if(epoch!==this.epoch){await engine.terminate();throw Error('가격표 인식이 취소되었습니다.');}this.engine=engine;this.language=language;}
   await this.setLanguage(language);return this.engine!;
  }catch(error){await this.dispose();throw error;}
 }
 async setLanguage(language:string){if(this.engine&&this.language!==language){await this.engine.reinitialize(language);this.language=language;}}
 async release(healthy:boolean,reuse:boolean){this.leased=false;if(!healthy||!reuse){await this.dispose();return;}this.idle=setTimeout(()=>{void this.dispose();},5*60*1000);}
 async dispose(){this.epoch++;clearTimeout(this.idle);const engine=this.engine;this.engine=null;this.language='';this.leased=false;try{await engine?.terminate();}catch{/* Already stopped. */}}
}
