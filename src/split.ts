import {randomBytes} from 'node:crypto';
import type {Express} from 'express';
import type {Pool,PoolClient} from 'pg';
import {z} from 'zod';
import {identify} from './auth.js';
import {config,createOrder,checkoutPath} from './gateway.js';

export function allocate(total:number,count:number){
 if(!Number.isSafeInteger(total)||!Number.isInteger(count)||count<2||count>20||total<count*100)throw Error('Each share must be at least ₹1');
 return Array.from({length:count},(_,i)=>Math.floor(total/count)+(i<total%count?1:0));
}
const idSchema=z.coerce.number().int().positive();
const tokenSchema=z.string().regex(/^[a-f0-9]{64}$/);
const activeSQL="(b.status='held' AND b.expires_at>now())";
async function trackingShare(c:PoolClient,where:string,params:unknown[]){
 return (await c.query("SELECT s.id,s.mode,s.pledged_at,s.reported_received_at,b.status,b.expires_at,"+activeSQL+" AS active FROM split_shares s JOIN bookings b ON b.id=s.booking_id WHERE "+where+" FOR UPDATE OF b,s",params)).rows[0];
}
export function splitRoutes(app:Express,db:Pool){
 app.post('/api/bookings/:id/split',async(req,res)=>{
 let c:PoolClient|undefined;try{
 const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
 const id=idSchema.parse(req.params.id),count=z.number().int().min(2).max(20).parse(req.body.count);
 c=await db.connect();await c.query('BEGIN');
 const b=(await c.query("SELECT id,advance_paise,status,expires_at,lower(slot) AS starts FROM bookings WHERE id=$1 AND user_id=$2 AND source='online' FOR UPDATE",[id,u.id])).rows[0];
 if(!b)throw Error('Reservation unavailable');
 const existing=(await c.query('SELECT position,mode FROM split_shares WHERE booking_id=$1 ORDER BY position',[id])).rows;
 if(existing.length){if(existing.length!==count)throw Error('A split already exists with '+existing.length+' players. Refresh to view it.');await c.query('COMMIT');res.json({created:false,mode:existing[0].mode});return}
 if(b.status!=='held'||new Date(b.expires_at).getTime()<=Date.now()||new Date(b.starts).getTime()<=Date.now()+300000)throw Error('No active reservation. Select an available slot again.');
 if((await c.query('SELECT 1 FROM checkout_orders WHERE booking_id=$1',[id])).rowCount)throw Error('Full checkout already started');
 const mode=config()?'test':'tracking';
 const amounts=allocate(b.advance_paise,count);
 for(let i=0;i<amounts.length;i++)await c.query('INSERT INTO split_shares(booking_id,token,position,amount_paise,mode) VALUES($1,$2,$3,$4,$5)',[id,randomBytes(32).toString('hex'),i+1,amounts[i],mode]);
 await c.query("UPDATE bookings SET expires_at=LEAST(lower(slot),now()+interval '30 minutes') WHERE id=$1",[id]);
 await c.query('COMMIT');res.status(201).json({created:true,mode});
 }catch(e){if(c)await c.query('ROLLBACK');res.status(409).json({error:e instanceof Error?e.message:'Split unavailable'})}finally{c?.release()}
 });
 app.get('/api/bookings/:id/split',async(req,res)=>{try{
 const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
 const id=idSchema.parse(req.params.id);
 const r=await db.query("SELECT s.position,s.amount_paise,s.mode,s.paid_at,s.pledged_at,s.reported_received_at,s.token,b.status,b.expires_at,"+activeSQL+" AS active FROM split_shares s JOIN bookings b ON b.id=s.booking_id WHERE b.id=$1 AND b.user_id=$2 ORDER BY s.position",[id,u.id]);
 res.set('Cache-Control','no-store').json(r.rows.map(({token,...r})=>({...r,path:'/split/'+token})));
 }catch{res.sendStatus(400)}});
 app.get('/api/split/:token',async(req,res)=>{try{
 const token=tokenSchema.parse(req.params.token);
 const r=await db.query("SELECT s.position,s.amount_paise,s.mode,s.paid_at,s.pledged_at,s.reported_received_at,b.status,b.expires_at,"+activeSQL+" AS active,t.name AS turf,g.name AS ground,lower(b.slot) AS starts FROM split_shares s JOIN bookings b ON b.id=s.booking_id JOIN grounds g ON g.id=b.ground_id JOIN turfs t ON t.id=g.turf_id WHERE s.token=$1",[token]);if(!r.rowCount){res.sendStatus(404);return}res.set('Cache-Control','no-store').json({...r.rows[0],testCheckoutAvailable:!!config()&&r.rows[0].mode==='test'});
 }catch{res.sendStatus(400)}});
 // The recipient may acknowledge the planned amount. This is not a payment or a booking confirmation.
 app.post('/api/split/:token/pledge',async(req,res)=>{let c:PoolClient|undefined;try{
 const token=tokenSchema.parse(req.params.token);c=await db.connect();await c.query('BEGIN');
 const s=await trackingShare(c,'s.token=$1',[token]);
 if(!s||s.mode!=='tracking'||!s.active)throw Error('Tracking link is no longer active');
 const r=await c.query('UPDATE split_shares SET pledged_at=COALESCE(pledged_at,now()) WHERE id=$1 RETURNING pledged_at',[s.id]);await c.query('COMMIT');
 res.set('Cache-Control','no-store').json({pledged_at:r.rows[0].pledged_at,verifiedPayment:false});
 }catch(e){if(c)await c.query('ROLLBACK');res.status(409).json({error:'Tracking link is unavailable or expired'})}finally{c?.release()}});
 // An authenticated booking organizer may record an off-app contribution; never write paid_at/payments.
 app.post('/api/bookings/:id/split/:position/report',async(req,res)=>{let c:PoolClient|undefined;try{
 const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
 const id=idSchema.parse(req.params.id),position=idSchema.max(20).parse(req.params.position),received=z.boolean().parse(req.body.received);
 c=await db.connect();await c.query('BEGIN');
 const s=await trackingShare(c,'s.booking_id=$1 AND s.position=$2 AND b.user_id=$3',[id,position,u.id]);
 if(!s||s.mode!=='tracking'||!s.active)throw Error('No active tracking share for this booking');
 const r=await c.query("UPDATE split_shares SET reported_received_at=CASE WHEN $2::boolean THEN COALESCE(reported_received_at,now()) ELSE NULL END WHERE id=$1 RETURNING reported_received_at",[s.id,received]);await c.query('COMMIT');
 res.set('Cache-Control','no-store').json({reported_received_at:r.rows[0].reported_received_at,verifiedPayment:false});
 }catch(e){if(c)await c.query('ROLLBACK');res.status(409).json({error:'Only the booking organizer can update an active tracking share'})}finally{c?.release()}});
 app.post('/api/split/:token/order',async(req,res)=>{let c:PoolClient|undefined;try{
 const cfg=config();if(!cfg){res.status(503).json({error:'Online checkout is disabled; use the contribution tracker'});return}
 const token=tokenSchema.parse(req.params.token);
 c=await db.connect();await c.query('BEGIN');
 const s=(await c.query("SELECT s.* FROM split_shares s JOIN bookings b ON b.id=s.booking_id WHERE s.token=$1 AND s.mode='test' AND s.paid_at IS NULL AND b.status='held' AND b.expires_at>now() FOR UPDATE OF b,s",[token])).rows[0];
 if(!s)throw Error('Share paid, tracking-only or expired');
 let order=s.provider_order_id;
 if(!order){order=await createOrder(s.amount_paise,'tc-share-'+s.id);await c.query('UPDATE split_shares SET provider_order_id=$2 WHERE id=$1',[s.id,order])}
 await c.query('COMMIT');res.json({checkoutPath:checkoutPath(order,cfg.secret)});
 }catch{if(c)await c.query('ROLLBACK');res.status(409).json({error:'Share unavailable, tracking-only, expired or already paid'})}finally{c?.release()}});
}
