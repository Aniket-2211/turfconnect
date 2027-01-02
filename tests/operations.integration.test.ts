import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {capture,expireHeld} from '../src/checkout.js';
import {spawn} from 'node:child_process';

test('isolated owner calendar, listing management, recruitment, matches and session revocation',{skip:!process.env.QA_DATABASE_URL,timeout:90000},async()=>{
 const db=new pg.Pool({connectionString:process.env.QA_DATABASE_URL});
 const port=3319,base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['--import','tsx','server.ts'],{env:{...process.env,PORT:String(port),DATABASE_URL:process.env.QA_DATABASE_URL,RAZORPAY_KEY_ID:'',RAZORPAY_KEY_SECRET:'',RAZORPAY_WEBHOOK_SECRET:''},stdio:'inherit'});
 async function call(path:string,body?:unknown,token?:string){const r=await fetch(base+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Authorization:token?'Bearer '+token:''},body:body===undefined?undefined:JSON.stringify(body)});const raw=await r.text();let data;try{data=JSON.parse(raw)}catch{data=raw}return {status:r.status,data}}
 async function ok(path:string,body?:unknown,token?:string){const r=await call(path,body,token);assert.ok(r.status>=200&&r.status<300,path+': '+JSON.stringify(r));return r.data}
 try{
 for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
 for(const [slug,title] of [["privacy-policy","Privacy Policy"],["terms-and-conditions","Terms and Conditions"],["cancellation-refund-policy","Cancellation and Refund Policy"],["payment-commission-policy","Payment and Commission Policy"],["about","About TurfConnect"],["contact","Contact TurfConnect"]]){
  const response=await fetch(base+'/'+slug);assert.equal(response.status,200,slug);
  const html=await response.text();assert.ok(html.includes('<h1>'+title+'</h1>'),slug);assert.ok(html.includes('aniketdhandore55@gmail.com'),slug);
  assert.equal(response.headers.get('cache-control'),'no-store');
  if(slug==='privacy-policy'){assert.ok(html.includes('https://razorpay.com/privacy-policy/'));assert.ok(html.includes('Online payments are currently disabled'))}
  if(slug==='cancellation-refund-policy')assert.ok(html.includes('They are not active'));
 }
 for(const path of ['/','/split/test-only']){
  const page=await fetch(base+path);assert.equal(page.status,200);const html=await page.text();
  assert.ok(html.includes('href="/privacy-policy"'));assert.ok(html.includes('href="/cancellation-refund-policy"'));
 }
 const owner=(await ok('auth/register',{email:'ops-owner@example.invalid',password:'fixture-owner-password'})).token;
 const captain=(await ok('auth/register',{email:'ops-captain@example.invalid',password:'fixture-captain-password'})).token;
 const player=(await ok('auth/register',{email:'ops-player@example.invalid',password:'fixture-player-password'})).token;
 const other=(await ok('auth/register',{email:'ops-other@example.invalid',password:'fixture-other-password'})).token;
 assert.equal((await ok('session',undefined,captain)).role,'customer');
 const t=await ok('partner/apply',{name:'Operations fictional turf',locality:'QA locality',address:'QA Landmark Street',location:{latitude:18.6,longitude:73.8}},owner);
 const photo='data:image/png;base64,iVBORw0KGgo=';
 await ok('partner/turfs/'+t.id+'/publish',{photo,photos:[photo,'data:image/png;base64,iVBORw0KGgoAA='],description:'QA turf',groundName:'QA Court',sports:['Football'],hourlyPaise:200000,opensHour:6,closesHour:22},owner);
 const profile=await ok('turfs/'+t.id+'/profile'),gid=Number(profile.grounds[0].id);assert.equal(profile.address,'QA Landmark Street');assert.equal(profile.photo_gallery.length,2);assert.equal(profile.photo_data,photo);assert.ok((await ok('turfs?search=QA%20Landmark')).some((x:any)=>String(x.id)===String(t.id)));
 assert.equal((await call('partner/turfs/'+t.id+'/edit',{name:'Unauthorized',locality:'QA',description:''},player)).status,403);
 await ok('partner/turfs/'+t.id+'/edit',{name:'Operations updated turf',locality:'QA locality',description:'Updated QA listing'},owner);
 const edit=await ok('turfs/'+t.id+'/profile');assert.equal(edit.name,'Operations updated turf');assert.equal(edit.description,'Updated QA listing');assert.equal(edit.photo_data,photo);
 const distant=await ok('partner/apply',{name:'A distant QA turf',locality:'Far QA area',location:{latitude:19.5,longitude:74.7}},owner);
 await ok('partner/turfs/'+distant.id+'/publish',{photo,description:'Distant fictional turf',groundName:'Distant QA Court',sports:['Football'],hourlyPaise:200000,opensHour:6,closesHour:22},owner);
 const locationRank=await ok('turfs?nearLat=18.6&nearLon=73.8&search=QA');assert.ok(locationRank.find((x:any)=>String(x.id)===String(t.id)));assert.ok(locationRank.findIndex((x:any)=>String(x.id)===String(t.id))<locationRank.findIndex((x:any)=>String(x.id)===String(distant.id)));
 const areaRank=await ok('turfs?preferredArea=Far%20QA%20area&sport=Football');assert.equal(String(areaRank[0].id),String(distant.id));
 assert.equal((await call('turfs?nearLat=91&nearLon=73')).status,400);
 assert.equal((await call('partner/apply',{name:'Invalid coordinate turf',locality:'QA',location:{latitude:91,longitude:73}},owner)).status,400);
 const ownerList=await ok('partner/turfs',undefined,owner);assert.equal(Number(ownerList.find((x:any)=>String(x.id)===String(t.id)).latitude),18.6);
 const settings={name:'Court updated',sports:['Football','Cricket'],hourlyPaise:180000,opensHour:8,closesHour:20};
 await ok('partner/grounds/'+gid+'/settings',settings,owner);
 const additional=await ok('partner/turfs/'+t.id+'/add-ground',{...settings,name:'Court B'},owner);assert.ok(additional.id);
 const date=new Date(Date.now()+86400000+19800000).toISOString().slice(0,10);
 const cal='partner/grounds/'+gid+'/calendar?date='+date;
 assert.equal((await call(cal,undefined,player)).status,403);
 let slots=await ok(cal,undefined,owner);assert.equal(slots.length,12);const slot=slots.find((x:any)=>x.available);
 assert.ok(slot);assert.equal(slot.totalPaise,180000);
 const block=await ok('partner/offline-bookings',{groundId:gid,start:slot.start,end:slot.end,reference:'QA owner block'},owner);
 let row=(await ok(cal,undefined,owner)).find((s:any)=>s.start===slot.start);assert.equal(row.available,false);assert.equal(String(row.bookings[0].id),String(block.id));
 assert.equal((await call('bookings/reserve',{groundId:gid,start:slot.start,end:slot.end},captain)).status,409);
 assert.equal((await call('partner/grounds/'+gid+'/settings',{...settings,opensHour:9},owner)).status,409);
 assert.equal((await call('partner/offline-bookings/'+block.id+'/cancel',{},player)).status,403);
 await ok('partner/offline-bookings/'+block.id+'/cancel',{},owner);assert.equal((await ok(cal,undefined,owner)).find((s:any)=>s.start===slot.start).available,true);
 const team=await ok('teams',{name:'QA United',sport:'Football',locality:'QA locality',description:'Fictional recruitment',capacity:2,displayName:'Captain QA'},captain);
 const tid=team.id;assert.equal((await ok('teams?locality=QA',undefined,captain)).find((x:any)=>x.id===tid).captain,true);
 assert.equal((await call('teams/'+tid+'/members',undefined,other)).status,403);
 await ok('teams/'+tid+'/join',{displayName:'Player QA'},player);
 await ok('teams/'+tid+'/join',{displayName:'Player QA'},player);
 assert.equal((await call('teams/'+tid+'/join',{displayName:'Other QA'},other)).status,409);
 assert.equal((await ok('teams/'+tid+'/members',undefined,captain)).length,2);
 assert.equal((await call('teams/'+tid+'/recruitment',{accepting:false},player)).status,403);
 await ok('teams/'+tid+'/recruitment',{accepting:false},captain);
 await ok('teams/'+tid+'/leave',{},player);
 assert.equal((await call('teams/'+tid+'/join',{displayName:'Other QA'},other)).status,409);
 await ok('teams/'+tid+'/recruitment',{accepting:true},captain);
 await ok('teams/'+tid+'/join',{displayName:'Other QA'},other);
 const members=await ok('teams/'+tid+'/members',undefined,captain);
 await ok('teams/'+tid+'/remove',{userId:Number(members.find((m:any)=>!m.captain).user_id)},captain);
 assert.equal((await ok('teams/'+tid+'/members',undefined,captain)).length,1);
 // Preserve booking rules: a held online booking cannot publish a scheduled match.
 const booking=await ok('bookings/reserve',{groundId:gid,start:slot.start,end:slot.end},captain);
 assert.equal((await ok('bookings',undefined,captain)).find((b:any)=>String(b.id)===String(booking.id)).review_eligible,false);
 const match={bookingId:Number(booking.id),title:'QA scheduled match',capacity:2,contributionPaise:0};
 assert.equal((await call('matches',match,captain)).status,409);
 // Isolated synthetic confirmed fixture (never a real transaction or production write).
 await db.query("UPDATE bookings SET status='confirmed',expires_at=NULL WHERE id=$1",[booking.id]);
 const matchId=(await ok('matches',match,captain)).id;
 assert.equal((await ok('matches/'+matchId+'/join',{},player)).status,'joined');
 assert.equal((await ok('matches/'+matchId+'/join',{},other)).status,'waitlisted');
 assert.equal((await ok('matches',undefined,captain)).find((m:any)=>m.id===matchId).joined,2);
 const signed=(await ok('auth/login',{email:'ops-player@example.invalid',password:'fixture-player-password'})).token;
 assert.equal((await ok('session',undefined,signed)).role,'customer');
 await ok('session/logout',{},signed);assert.equal((await call('session',undefined,signed)).status,401);
 assert.equal((await ok('session',undefined,player)).role,'customer');
 assert.equal((await db.query('SELECT count(*)::int AS n FROM payments WHERE booking_id=$1',[booking.id])).rows[0].n,0);
 // A partially paid sandbox split must not confirm the reservation, and every
 // captured contribution must be flagged when the hold expires.
 const nextSlot=(await ok(cal,undefined,owner)).find((x:any)=>x.available);
 const partial=await ok('bookings/reserve',{groundId:gid,start:nextSlot.start,end:nextSlot.end},captain);
 const first=Math.floor(partial.advancePaise/2),second=partial.advancePaise-first;
 const partOrder='order_QAexpired1',lateOrder='order_QAexpired2';
 await db.query("INSERT INTO split_shares(booking_id,token,position,amount_paise,mode,provider_order_id) VALUES($1,$2,1,$3,'test',$4),($1,$5,2,$6,'test',$7)",[partial.id,randomBytes(32).toString('hex'),first,partOrder,randomBytes(32).toString('hex'),second,lateOrder]);
 assert.equal(await capture(db,'qa-expiry-first',{id:'pay_QAexpired1',order_id:partOrder,amount:first,currency:'INR',status:'captured'}),'partial');
 assert.equal((await db.query('SELECT status FROM bookings WHERE id=$1',[partial.id])).rows[0].status,'held');
 await db.query("UPDATE bookings SET expires_at=now()-interval '1 second' WHERE id=$1",[partial.id]);
 await expireHeld(db,gid);
 assert.equal((await db.query('SELECT status FROM bookings WHERE id=$1',[partial.id])).rows[0].status,'expired');
 assert.equal((await db.query('SELECT status FROM payments WHERE booking_id=$1',[partial.id])).rows[0].status,'refund_required');
 assert.equal(await capture(db,'qa-expiry-late',{id:'pay_QAexpired2',order_id:lateOrder,amount:second,currency:'INR',status:'captured'}),'refund_required');
 assert.equal(await capture(db,'qa-expiry-replay',{id:'pay_QAexpired2',order_id:lateOrder,amount:second,currency:'INR',status:'captured'}),'duplicate');
 assert.equal((await db.query("SELECT count(*)::int AS n FROM payments WHERE booking_id=$1 AND status='refund_required'",[partial.id])).rows[0].n,2);
 assert.equal((await db.query('SELECT status FROM bookings WHERE id=$1',[partial.id])).rows[0].status,'expired');
 }finally{child.kill();await db.end()}
});
