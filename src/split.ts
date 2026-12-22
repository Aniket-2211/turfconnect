import {randomBytes} from 'node:crypto';
import type {Express} from 'express';
import type {Pool} from 'pg';
import {z} from 'zod';
import {identify} from './auth.js';
import {config,createOrder,checkoutPath} from './gateway.js';
export function allocate(total:number,count:number){
 if(!Number.isSafeInteger(total)||!Number.isInteger(count)||count<2||count>20||total<count*100)throw Error('Each test share must be at least ₹1');
 return Array.from({length:count},(_,i)=>Math.floor(total/count)+(i<total%count?1:0));
}
export function splitRoutes(app:Express,db:Pool){
 app.post('/api/bookings/:id/split',async(req,res)=>{
 if(!config()){res.status(503).json({error:'Test checkout is not configured'});return}
 let c;try{
 const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
 const id=z.coerce.number().int().positive().parse(req.params.id),count=z.number().int().min(2).max(20).parse(req.body.count);
 c=await db.connect();await c.query('BEGIN');
 const b=(await c.query("SELECT id,advance_paise FROM bookings WHERE id=$1 AND user_id=$2 AND status='held' AND expires_at>now() AND lower(slot)>now()+interval '5 minutes' FOR UPDATE",[id,u.id])).rows[0];
 if(!b)throw Error('No active reservation');
 if((await c.query('SELECT 1 FROM checkout_orders WHERE booking_id=$1',[id])).rowCount)throw Error('Full checkout already started');
 const existing=await c.query('SELECT 1 FROM split_shares WHERE booking_id=$1',[id]);if(existing.rowCount)throw Error('Split already created; refresh booking');
 const amounts=allocate(b.advance_paise,count);
 for(let i=0;i<amounts.length;i++)await c.query('INSERT INTO split_shares(booking_id,token,position,amount_paise) VALUES($1,$2,$3,$4)',[id,randomBytes(32).toString('hex'),i+1,amounts[i]]);
 await c.query("UPDATE bookings SET expires_at=LEAST(lower(slot),now()+interval '30 minutes') WHERE id=$1",[id]);
 await c.query('COMMIT');res.status(201).json({created:true});
 }catch(e){if(c)await c.query('ROLLBACK');res.status(409).json({error:e instanceof Error?e.message:'Split unavailable'})}finally{c?.release()}
 });
 app.get('/api/bookings/:id/split',async(req,res)=>{try{
 const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
 const id=z.coerce.number().int().positive().parse(req.params.id);
 const r=await db.query("SELECT s.position,s.amount_paise,s.paid_at,s.token,b.status,b.expires_at FROM split_shares s JOIN bookings b ON b.id=s.booking_id WHERE b.id=$1 AND b.user_id=$2 ORDER BY s.position",[id,u.id]);
 res.json(r.rows.map(({token,...r})=>({...r,path:'/split/'+token})));
 }catch{res.sendStatus(400)}});
 app.get('/api/split/:token',async(req,res)=>{try{
 const token=z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.token);
 const r=await db.query("SELECT s.position,s.amount_paise,s.paid_at,b.status,b.expires_at,t.name AS turf,g.name AS ground,lower(b.slot) AS starts FROM split_shares s JOIN bookings b ON b.id=s.booking_id JOIN grounds g ON g.id=b.ground_id JOIN turfs t ON t.id=g.turf_id WHERE s.token=$1",[token]);if(!r.rowCount){res.sendStatus(404);return}res.set('Cache-Control','no-store').json(r.rows[0]);
 }catch{res.sendStatus(400)}});
 app.post('/api/split/:token/order',async(req,res)=>{let c;try{
 const cfg=config();if(!cfg){res.status(503).json({error:'Test checkout not configured'});return}
 const token=z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.token);
 c=await db.connect();await c.query('BEGIN');
 const s=(await c.query("SELECT s.* FROM split_shares s JOIN bookings b ON b.id=s.booking_id WHERE s.token=$1 AND s.paid_at IS NULL AND b.status='held' AND b.expires_at>now() FOR UPDATE OF b,s",[token])).rows[0];
 if(!s)throw Error('Share paid or expired');
 let order=s.provider_order_id;
 if(!order){order=await createOrder(s.amount_paise,'tc-share-'+s.id);await c.query('UPDATE split_shares SET provider_order_id=$2 WHERE id=$1',[s.id,order])}
 await c.query('COMMIT');res.json({checkoutPath:checkoutPath(order,cfg.secret)});
 }catch{if(c)await c.query('ROLLBACK');res.status(409).json({error:'Share unavailable, expired or already paid'})}finally{c?.release()}});
}
