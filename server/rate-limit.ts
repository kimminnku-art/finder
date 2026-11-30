// Per-isolate backstop; optional Cloudflare binding provides shared enforcement.
const windows=new Map<string,{count:number;until:number}>();
export interface RateBinding{limit(options:{key:string}):Promise<{success:boolean}>}
export async function limited(request:Request,binding?:RateBinding){const ip=request.headers.get('CF-Connecting-IP')||'local';if(binding)return !(await binding.limit({key:ip})).success;const now=Date.now();if(windows.size>2000){for(const [k,v] of windows)if(v.until<now)windows.delete(k);if(windows.size>2000)windows.clear();}const existing=windows.get(ip);if(!existing||existing.until<now){windows.set(ip,{count:1,until:now+60000});return false;}return ++existing.count>20;}
