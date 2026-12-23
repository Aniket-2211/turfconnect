export class ApiError extends Error{constructor(message:string,public status=0){super(message);this.name='ApiError'}}
const transient=(status:number)=>[502,503,504,429].includes(status);
const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
export async function requestJson(base:string,path:string,token='',body?:unknown,onWake:()=>void=()=>{}){
 const write=body!==undefined;
 async function attempt(target:string,method:'GET'|'POST',payload?:unknown,timeout=25000){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeout);
  try{
   const r=await fetch(base+target,{method,signal:ctrl.signal,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:payload===undefined?undefined:JSON.stringify(payload)});
   const data=await r.json().catch(()=>null);
   if(!r.ok)throw new ApiError(data?.error||'Request failed ('+r.status+')',r.status);
   if(data===null)throw new ApiError('Server is waking up',503);
   return data;
  }catch(error){if(error instanceof ApiError)throw error;throw new ApiError('Unable to connect to TurfConnect',0)}finally{clearTimeout(timer)}
 }
 async function safeGet(target:string){
  for(let i=0;i<5;i++){
   try{return await attempt(target,'GET',undefined,18000)}catch(e){
    if(!(e instanceof ApiError)||(!transient(e.status)&&e.status!==0))throw e;
    if(i===4)throw new ApiError('TurfConnect is temporarily unavailable. Check your internet and retry shortly.',e.status);
    onWake();await sleep(1500*(i+1))
   }
  }
 }
 if(!write)return safeGet(path);
 // Do not retry a possibly committed mutation. Wake the server first.
 await safeGet('/health');
 try{return await attempt(path,'POST',body,30000)}catch(e){
  if(e instanceof ApiError&&(e.status===0||transient(e.status)))throw new ApiError('Connection interrupted. Refresh to check whether your action succeeded before retrying.',e.status);
  throw e
 }
}
