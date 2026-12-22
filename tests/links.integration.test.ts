import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {spawn} from 'node:child_process';
import {capture} from '../src/checkout.js';
import {allocate} from '../src/split.js';
import {sign,same} from '../src/gateway.js';
test('split preserves total paise and gateway proof rejects tampering',()=>{
 assert.deepEqual(allocate(10001,3),[3334,3334,3333]);
 assert.throws(()=>allocate(100,2));
 assert.equal(same(sign('checkout:order_fake','secret'),sign('checkout:order_other','secret')),false);
});
test('isolated PostgreSQL HTTP workflow: publish, hold, split, capture, receipt, review', {skip:!process.env.QA_DATABASE_URL,timeout:60000}, async()=>{
 const db=new pg.Pool({connectionString:process.env.QA_DATABASE_URL});
 const port=3317,base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['--import','tsx','server.ts'],{env:{...process.env,PORT:String(port),DATABASE_URL:process.env.QA_DATABASE_URL,RAZORPAY_KEY_ID:'rzp_test_FICTIONAL',RAZORPAY_KEY_SECRET:'fixture-only'},stdio:'inherit'});
 async function call(path:string,body?:unknown,token?:string){const r=await fetch(base+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Authorization:token?'Bearer '+token:''},body:body===undefined?undefined:JSON.stringify(body)});const raw=await r.text();let data;try{data=JSON.parse(raw)}catch{data=raw}return {status:r.status,data}}
 async function ok(path:string,body?:unknown,token?:string){const r=await call(path,body,token);assert.ok(r.status>=200&&r.status<300,path+': '+JSON.stringify(r));return r.data}
 try{
 for(let i=0;i<50;i++){try{if((await fetch(base+'/health')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
 const owner=(await ok('auth/register',{email:'fixture-owner@example.invalid',password:'fixture-owner-password'})).token;
 const player=(await ok('auth/register',{email:'fixture-player@example.invalid',password:'fixture-player-password'})).token;
 const turf=await ok('partner/apply',{name:'QA fictional turf',locality:'QA locality'},owner);
 assert.equal((await call('partner/turfs/'+turf.id+'/publish',{},player)).status,400);
 await ok('partner/turfs/'+turf.id+'/publish',{photo:'data:image/png;base64,iVBORw0KGgo=',description:'Fictional QA',groundName:'Court A',sports:['Football'],hourlyPaise:200000,opensHour:6,closesHour:22},owner);
 const profile=await ok('turfs/'+turf.id+'/profile');
 assert.equal(profile.name,'QA fictional turf');const groundId=Number(profile.grounds[0].id);
 const date=new Date(Date.now()+86400000+19800000).toISOString().slice(0,10);
 const slots=await ok('grounds/'+groundId+'/slots?date='+date);
 const slot=slots.find((s:any)=>s.available);
 const b=await ok('bookings/reserve',{groundId,start:slot.start,end:slot.end},player);
 assert.equal((await call('bookings/reserve',{groundId,start:slot.start,end:slot.end},player)).status,409);
 await ok('bookings/'+b.id+'/split',{count:3},player);
 let shares=await ok('bookings/'+b.id+'/split',undefined,player);
 assert.equal(shares.length,3);assert.equal(shares.reduce((sum:number,s:any)=>sum+s.amount_paise,0),b.advancePaise);
 assert.equal((await ok('bookings/'+b.id+'/split',undefined,owner)).length,0);
 assert.equal((await call('payments/order',{bookingId:Number(b.id)},player)).status,409);
 assert.equal((await ok(shares[0].path.slice(1))).position,1);
 for(let i=0;i<shares.length;i++){const payment={id:'pay_QA'+i,order_id:'order_QA'+i,amount:shares[i].amount_paise,currency:'INR',status:'captured'};await db.query('UPDATE split_shares SET provider_order_id=$1 WHERE booking_id=$2 AND position=$3',[payment.order_id,b.id,i+1]);assert.equal(await capture(db,'event'+i,payment),i===shares.length-1?'captured':'partial');assert.equal(await capture(db,'event'+i,payment),'duplicate')}
 shares=await ok('bookings/'+b.id+'/split',undefined,player);assert.ok(shares.every((s:any)=>s.paid_at));
 assert.equal((await ok('bookings',undefined,player))[0].status,'confirmed');
 const receipt=await fetch(base+'/api/bookings/'+b.id+'/receipt',{headers:{Authorization:'Bearer '+player}});assert.equal(receipt.status,200);assert.equal((await receipt.arrayBuffer()).byteLength>100,true);
 assert.equal((await call('bookings/'+b.id+'/review-link',{},player)).status,409);
 await db.query("UPDATE bookings SET slot=tstzrange(now()-interval '2 hours',now()-interval '1 hour','[)') WHERE id=$1",[b.id]);
 const link=await ok('bookings/'+b.id+'/review-link',{},player);assert.equal(link.path,(await ok('bookings/'+b.id+'/review-link',{},player)).path);
 const path=link.path.replace('/review/','review-links/');assert.equal((await ok(path)).turf,'QA fictional turf');
 const survey={bookingRating:5,ownerRating:4,turfRating:5,overallRating:5,recommend:true,comment:'QA only'};
 await ok(path,survey);assert.equal((await call(path,survey)).status,409);assert.equal((await ok('turfs/'+turf.id+'/reviews')).length,1);
 assert.equal((await ok('partner/bookings',undefined,owner))[0].status,'confirmed');
 // Verify ordinary checkout captures exactly once without contacting Razorpay.
 const b2=await ok('bookings/reserve',{groundId,start:slot.start,end:slot.end},player);
 await db.query('INSERT INTO checkout_orders(booking_id,provider_order_id,amount_paise) VALUES($1,$2,$3)',[b2.id,'order_QANORMAL',b2.advancePaise]);
 const normal={id:'pay_QANORMAL',order_id:'order_QANORMAL',amount:b2.advancePaise,currency:'INR',status:'captured'};
 await assert.rejects(capture(db,'wrong-amount',{...normal,amount:normal.amount+1}));
 assert.equal(await capture(db,'normal',normal),'captured');assert.equal(await capture(db,'normal-retry',normal),'duplicate');
 assert.equal((await ok('bookings',undefined,player)).find((r:any)=>r.id===b2.id).status,'confirmed');
 // Partial advance must never confirm a booking; expiration flags test payments for refund review.
 const slot2=slots.find((s:any)=>s.available&&s.start!==slot.start);
 const b3=await ok('bookings/reserve',{groundId,start:slot2.start,end:slot2.end},player);
 await ok('bookings/'+b3.id+'/split',{count:2},player);
 const share3=(await ok('bookings/'+b3.id+'/split',undefined,player))[0];
 await db.query("UPDATE split_shares SET provider_order_id='order_QAEXPIRE' WHERE booking_id=$1 AND position=1",[b3.id]);
 assert.equal(await capture(db,'partial-expire',{id:'pay_QAEXPIRE',order_id:'order_QAEXPIRE',amount:share3.amount_paise,currency:'INR',status:'captured'}),'partial');
 await db.query("UPDATE bookings SET status='expired' WHERE id=$1",[b3.id]);
 assert.equal((await db.query("SELECT status FROM payments WHERE provider_payment_id='pay_QAEXPIRE'")).rows[0].status,'refund_required');
 }finally{child.kill();await db.end()}
});
