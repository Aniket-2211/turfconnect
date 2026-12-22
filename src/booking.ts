import {slotPrice} from './rates.js';
import type {Pool} from 'pg';import {quote} from './pricing.js';
export async function reserve(pool:Pool,userId:number,groundId:number,start:Date,end:Date){
const minutes=(end.getTime()-start.getTime())/60000;
if(!Number.isFinite(minutes)||minutes<60||minutes>480||minutes%30!==0||start.getTime()%1800000!==0||start.getTime()<=Date.now())throw new Error('Invalid slot');
const c=await pool.connect();try{await c.query('BEGIN');
const r=await c.query('SELECT g.hourly_paise,g.opens_hour,g.closes_hour,t.commission_bps FROM grounds g JOIN turfs t ON t.id=g.turf_id WHERE g.id=$1 AND t.approved FOR UPDATE OF g',[groundId]);if(!r.rowCount)throw new Error('Ground unavailable');
const localStart=new Date(start.getTime()+19800000),localEnd=new Date(end.getTime()+19800000);if(localStart.getUTCHours()<r.rows[0].opens_hour||localStart.getUTCHours()*60+localStart.getUTCMinutes()+minutes>r.rows[0].closes_hour*60)throw new Error('Outside published hours');
await c.query("UPDATE bookings SET status='expired' WHERE ground_id=$1 AND status='held' AND expires_at<=now()",[groundId]);
const q=quote(await slotPrice(c,groundId,start,end,r.rows[0].hourly_paise),r.rows[0].commission_bps);
const b=await c.query("INSERT INTO bookings(ground_id,user_id,slot,status,expires_at,total_paise,commission_bps,advance_paise) VALUES($1,$2,tstzrange($3,$4,'[)'),'held',now()+interval '5 minutes',$5,$6,$7) RETURNING id,expires_at",[groundId,userId,start,end,q.totalPaise,q.commissionBps,q.advancePaise]);await c.query('COMMIT');return {...b.rows[0],...q};
}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
