import type {Express} from 'express';
import type {Pool} from 'pg';
import {createHash,randomBytes} from 'node:crypto';
import {z} from 'zod';
import {hashPassword} from './auth.js';
type Sender=(email:string,token:string)=>Promise<void>;
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
export function productionSender():Sender|undefined{
 const key=process.env.BREVO_API_KEY,from=process.env.RESET_FROM_EMAIL;
 if(!key||!from)return;
 return async(email,token)=>{
  const link='https://turfconnect-demo.onrender.com/reset-password.html#'+token;
  const response=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':key,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({sender:{name:'TurfConnect',email:from},to:[{email}],subject:'Reset your TurfConnect password',textContent:'Open this one-time link within 30 minutes: '+link+' . If you did not request this, ignore this email.'}),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Email delivery unavailable');
 };
}
export function passwordResetRoutes(app:Express,db:Pool,sender:Sender|undefined=productionSender()){
 app.post('/api/auth/forgot-password',async(req,res)=>{
  res.set('Cache-Control','no-store');
  const parsed=z.object({email:z.string().email().max(254)}).safeParse(req.body);
  if(!parsed.success){res.status(400).json({error:'Enter a valid email address'});return}
  if(!sender){res.status(409).json({error:'Password recovery email is not configured yet. Contact TurfConnect support.'});return}
  // Generic answer regardless of whether the account exists. Per-account cooldown.
  const token=randomBytes(32).toString('hex'),hash=digest(token);
  try{
   const email=parsed.data.email.toLowerCase();
   const r=await db.query("INSERT INTO password_resets(user_id,token_hash,expires_at) SELECT id,$2,now()+interval '30 minutes' FROM users WHERE email=$1 ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,requested_at=now(),expires_at=excluded.expires_at WHERE password_resets.requested_at<now()-interval '5 minutes' RETURNING user_id",[email,hash]);
   if(r.rowCount){try{await sender(email,token)}catch{await db.query('DELETE FROM password_resets WHERE token_hash=$1',[hash]);console.error('Password reset email delivery failed')}}
   res.json({message:'If an account exists, a reset link will be sent. Check your inbox and spam folder.'});
  }catch{res.status(503).json({error:'Password recovery temporarily unavailable'})}
 });
 app.post('/api/auth/reset-password',async(req,res)=>{
  res.set('Cache-Control','no-store');
  const p=z.object({token:z.string().regex(/^[a-f0-9]{64}$/),password:z.string().min(12).max(128)}).safeParse(req.body);
  if(!p.success){res.status(400).json({error:'Invalid reset link or password (12–128 characters required)'});return}
  let c;try{c=await db.connect();await c.query('BEGIN');const r=await c.query('DELETE FROM password_resets WHERE token_hash=$1 AND expires_at>now() RETURNING user_id',[digest(p.data.token)]);
   if(!r.rowCount){await c.query('ROLLBACK');res.status(400).json({error:'Reset link expired or already used'});return}
   const uid=r.rows[0].user_id;await c.query('UPDATE users SET password_hash=$2 WHERE id=$1',[uid,hashPassword(p.data.password)]);await c.query('DELETE FROM sessions WHERE user_id=$1',[uid]);await c.query('COMMIT');res.json({reset:true});
  }catch{if(c)await c.query('ROLLBACK');res.status(503).json({error:'Password reset unavailable'})}finally{c?.release()}
 });
}
