import {createHmac,timingSafeEqual} from 'node:crypto';
export function config(){const key=process.env.RAZORPAY_KEY_ID??'',secret=process.env.RAZORPAY_KEY_SECRET??'';const webhookSecret=process.env.RAZORPAY_WEBHOOK_SECRET??'';return key.startsWith('rzp_test_')&&secret&&webhookSecret?{key,secret,webhookSecret}:null}
export async function gateway(path:string,body?:unknown){
 const c=config();if(!c)throw Error('Test gateway unavailable');
 const response=await fetch('https://api.razorpay.com/v1/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Basic '+Buffer.from(c.key+':'+c.secret).toString('base64'),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('Test gateway unavailable');return response.json();
}
export async function createOrder(amount:number,receipt:string){const o=await gateway('orders',{amount,currency:'INR',receipt});if(o.amount!==amount||o.currency!=='INR'||!/^order_[A-Za-z0-9]+$/.test(o.id))throw Error('Gateway mismatch');return o.id as string}
export function sign(value:string,secret:string){return createHmac('sha256',secret).update(value).digest('hex')}
export function same(a:string,b:string){return /^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'))}
export function checkoutPath(order:string,secret:string){return '/checkout/'+order+'/'+sign('checkout:'+order,secret)}
