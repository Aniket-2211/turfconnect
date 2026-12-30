import {createHmac,timingSafeEqual} from 'node:crypto';import type {Pool,PoolClient} from 'pg';
export function validSignature(raw:Buffer,signature:string,secret:string){if(!/^[a-f0-9]{64}$/i.test(signature)||!secret)return false;return timingSafeEqual(Buffer.from(signature,'hex'),createHmac('sha256',secret).update(raw).digest())}
// Expiration releases the slot and flags every captured advance for refund review.
export async function expireHeld(db:Pool|PoolClient,groundId?:number){
 const borrowed='release' in db;
 const c=borrowed?db:await db.connect();
 try{
  if(!borrowed)await c.query('BEGIN');
  // Lock booking rows first, in the same transaction as the payment update.
  await c.query("UPDATE bookings SET status='expired' WHERE status='held' AND expires_at<=now() AND ($1::bigint IS NULL OR ground_id=$1)",[groundId??null]);
  // A separate statement also observes payments committed while acquiring the booking locks.
  await c.query("UPDATE payments p SET status='refund_required' FROM bookings b WHERE p.booking_id=b.id AND b.status='expired' AND p.status='captured' AND ($1::bigint IS NULL OR b.ground_id=$1)",[groundId??null]);
  if(!borrowed)await c.query('COMMIT');
 }catch(e){if(!borrowed)await c.query('ROLLBACK');throw e}
 finally{if(!borrowed)c.release()}
}
export async function capture(pool:Pool,eventId:string,payment:{id:string;order_id:string;amount:number;currency:string;status:string}){
 if(payment.currency!=='INR'||payment.status!=='captured'||!Number.isSafeInteger(payment.amount)||payment.amount<=0)throw Error('Invalid payment');
 const c=await pool.connect();try{await c.query('BEGIN');
 const event=await c.query('INSERT INTO payment_events(event_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING event_id',[eventId]);if(!event.rowCount){await c.query('COMMIT');return 'duplicate'}
 const normal=(await c.query('SELECT b.id,b.status,b.expires_at,o.amount_paise FROM checkout_orders o JOIN bookings b ON b.id=o.booking_id WHERE o.provider_order_id=$1 FOR UPDATE OF b',[payment.order_id])).rows[0];
 const share=normal?null:(await c.query("SELECT s.id AS share_id,s.paid_at,b.id,b.status,b.expires_at,s.amount_paise,b.advance_paise FROM split_shares s JOIN bookings b ON b.id=s.booking_id WHERE s.provider_order_id=$1 AND s.mode='test' FOR UPDATE OF b,s",[payment.order_id])).rows[0];
 const b=normal||share;if(!b||b.amount_paise!==payment.amount)throw Error('Order mismatch');
 const existing=await c.query('SELECT id FROM payments WHERE provider_payment_id=$1',[payment.id]);if(existing.rowCount){await c.query('COMMIT');return 'duplicate'}
 const valid=b.status==='held'&&new Date(b.expires_at).getTime()>Date.now()&&(!share||!share.paid_at);
 const status=valid?'captured':'refund_required';
 await c.query('INSERT INTO payments(booking_id,provider_payment_id,amount_paise,status) VALUES($1,$2,$3,$4)',[b.id,payment.id,payment.amount,status]);
 let result:string=status;
 if(valid&&share){
 await c.query('UPDATE split_shares SET paid_at=now(),provider_payment_id=$2 WHERE id=$1',[share.share_id,payment.id]);
 const total=(await c.query('SELECT COALESCE(sum(amount_paise) FILTER (WHERE paid_at IS NOT NULL),0)::int AS paid FROM split_shares WHERE booking_id=$1',[b.id])).rows[0].paid;
 if(total===b.advance_paise)await c.query("UPDATE bookings SET status='confirmed' WHERE id=$1",[b.id]);else result='partial';
 }else if(valid)await c.query("UPDATE bookings SET status='confirmed' WHERE id=$1",[b.id]);
 else if(b.status==='held'||b.status==='expired'){
 if(b.status==='held')await c.query("UPDATE bookings SET status='expired' WHERE id=$1",[b.id]);
 await c.query("UPDATE payments SET status='refund_required' WHERE booking_id=$1 AND status='captured'",[b.id]);
 }
 await c.query('COMMIT');return result;
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
