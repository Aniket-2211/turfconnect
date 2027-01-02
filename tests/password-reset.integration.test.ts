import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import pg from 'pg';
import {once} from 'node:events';
import {passwordResetRoutes} from '../src/password-reset.js';
import {registerRoutes} from '../src/routes.js';
import {hashPassword,verifyPassword,session} from '../src/auth.js';
test('password recovery with isolated fake delivery, expiry, cooldown, replay and session revocation',{skip:!process.env.QA_DATABASE_URL,timeout:30000},async()=>{
 const db=new pg.Pool({connectionString:process.env.QA_DATABASE_URL});const email='password-reset-owner@example.invalid',old='fixture-old-password',next='fixture-new-password';const sent:string[]=[];
 const app=express();app.use(express.json());passwordResetRoutes(app,db,async(to,token)=>{assert.equal(to,email);sent.push(token)});registerRoutes(app,db);
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');const addr=server.address();assert.ok(addr&&typeof addr!=='string');const base='http://127.0.0.1:'+addr.port+'/api/';
 let uid:number|undefined;
 try{
  const u=await db.query("INSERT INTO users(email,role,password_hash) VALUES($1,'owner',$2) RETURNING id",[email,hashPassword(old)]);uid=u.rows[0].id;
  const oldToken=await session(db,uid!);
  const post=async(path:string,body:unknown)=>{const r=await fetch(base+'auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
  const unknown=await post('forgot-password',{email:'not-existing-reset@example.invalid'});const known=await post('forgot-password',{email});assert.deepEqual(known,unknown);assert.equal(sent.length,1);
  await post('forgot-password',{email});assert.equal(sent.length,1);
  const saved=(await db.query('SELECT token_hash FROM password_resets WHERE user_id=$1',[uid])).rows[0].token_hash;assert.notEqual(saved,sent[0]);
  await db.query("UPDATE password_resets SET expires_at=now()-interval '1 minute',requested_at=now()-interval '6 minutes' WHERE user_id=$1",[uid]);assert.equal((await post('reset-password',{token:sent[0],password:next})).status,400);
  assert.equal((await post('forgot-password',{email})).status,200);assert.equal(sent.length,2);
  assert.equal((await post('reset-password',{token:sent[1],password:next})).status,200);assert.equal((await post('reset-password',{token:sent[1],password:next})).status,400);
  assert.equal((await fetch(base+'session',{headers:{Authorization:'Bearer '+oldToken}})).status,401);
  const updated=(await db.query('SELECT role,password_hash FROM users WHERE id=$1',[uid])).rows[0];assert.equal(updated.role,'owner');assert.ok(verifyPassword(next,updated.password_hash));assert.ok(!verifyPassword(old,updated.password_hash));
 }finally{if(uid)await db.query('DELETE FROM users WHERE id=$1',[uid]);await new Promise<void>(r=>server.close(()=>r()));await db.end()}
});
