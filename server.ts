import {passwordResetRoutes} from './src/password-reset.js';
import {policyRoutes} from './src/policies.js';
import {expireHeld} from './src/checkout.js';
import {queryCoords} from './src/turf-location.js';
import {ownerManagementRoutes} from './src/owner-management.js';
import {teamRoutes} from './src/teams.js';
import {readFile} from 'node:fs/promises';
import {config} from './src/gateway.js';
import {splitRoutes} from './src/split.js';
import {linksRoutes} from './src/links.js';
import {resolve} from 'node:path';
import {reviewRoutes} from './src/reviews.js';
import {communityRoutes} from './src/community.js';
import {availabilityRoutes} from './src/availability.js';
import {receiptRoutes} from './src/receipts.js';
import {paymentWebhook,paymentRoutes,hostedCheckout} from './src/razorpay.js';
import {partnerRoutes} from './src/partners.js';
import {registerRoutes} from './src/routes.js';
import express from 'express';import pg from 'pg';import {quote} from './src/pricing.js';const app=express();const db=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:12000});db.on('error',()=>console.error('Idle database connection interrupted; reconnecting on next request'));paymentWebhook(app,db);app.use('/api/partner/turfs',express.json({limit:'160kb'}));app.use(express.json({limit:'32kb'}));app.get('/health',(_req,res)=>res.json({status:'ok',livePayments:false,testPaymentsConfigured:!!config(),trackingSplitsAvailable:true,teamManagementAvailable:true,ownerCalendarAvailable:true}));app.get('/api/turfs',async(req,res)=>{try{
 const str=(v:unknown)=>typeof v==='string'?v.trim().slice(0,120):'';
 const locality=str(req.query.locality), search=str(req.query.search), sport=str(req.query.sport), preferredArea=str(req.query.preferredArea);
 const turfId=typeof req.query.turf==='string'&&/^\d+$/.test(req.query.turf)?req.query.turf:null;
 const groundId=typeof req.query.ground==='string'&&/^\d+$/.test(req.query.ground)?req.query.ground:null;
 const near=queryCoords(req.query.nearLat,req.query.nearLon);
 if((req.query.nearLat!==undefined||req.query.nearLon!==undefined)&&!near){res.status(400).json({error:'Invalid search location'});return}
 const result=await db.query(`WITH listings AS (
  SELECT t.id,t.name,t.locality,g.id AS ground_id,g.name AS ground_name,g.sport,g.hourly_paise,
  COALESCE(g.supported_sports,ARRAY[g.sport]) AS sports,t.photo_data,t.description,t.address,t.latitude,t.longitude,g.opens_hour,g.closes_hour,
  CASE WHEN $6::double precision IS NULL OR t.latitude IS NULL THEN NULL ELSE
   6371*2*asin(sqrt(least(1.0,greatest(0.0,power(sin(radians(t.latitude-$6::double precision)/2),2)+cos(radians($6::double precision))*cos(radians(t.latitude))*power(sin(radians(t.longitude-$7::double precision)/2),2))))) END AS distance_km
  FROM turfs t JOIN grounds g ON g.turf_id=t.id WHERE t.approved AND (t.locality ILIKE $1 OR COALESCE(t.address,'') ILIKE $1)
  AND ($2::bigint IS NULL OR t.id=$2) AND ($3::bigint IS NULL OR g.id=$3)
  AND ($4='' OR concat_ws(' ',t.name,t.locality,t.address,g.name,g.sport,array_to_string(g.supported_sports,' ')) ILIKE '%'||$4||'%')
  AND ($5='' OR $5=ANY(COALESCE(g.supported_sports,ARRAY[g.sport])))
 ) SELECT * FROM listings ORDER BY CASE WHEN $8<>'' AND locality ILIKE '%'||$8||'%' THEN 0 ELSE 1 END,
 distance_km NULLS LAST,name,ground_id LIMIT 100`,['%'+locality+'%',turfId,groundId,search,sport,near?.latitude??null,near?.longitude??null,preferredArea]);
 res.json(result.rows)
 }catch{res.status(503).json({error:'Database unavailable'})}});
app.post('/api/quote',(req,res)=>{try{res.json(quote(req.body.totalPaise,req.body.commissionBps))}catch{res.status(400).json({error:'Invalid quote'})}});registerRoutes(app,db);passwordResetRoutes(app,db);partnerRoutes(app,db);ownerManagementRoutes(app,db);paymentRoutes(app,db);receiptRoutes(app,db);availabilityRoutes(app,db);communityRoutes(app,db);teamRoutes(app,db);reviewRoutes(app,db);splitRoutes(app,db);linksRoutes(app,db);hostedCheckout(app,db);app.get(['/turf/:id','/split/:token','/review/:token','/checkout/:order/:proof'],(_req,res)=>{res.set('Referrer-Policy','no-referrer').set('Cache-Control','no-store').sendFile(resolve('public/link.html'))});policyRoutes(app);app.use(express.static('public'));async function start(){
 const c=await db.connect();
 try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(81022110)');await c.query(await readFile(resolve('db/010_share_links.sql'),'utf8'));await c.query(await readFile(resolve('db/011_tracking_only_splits.sql'),'utf8'));await c.query(await readFile(resolve('db/012_team_management.sql'),'utf8'));await c.query(await readFile(resolve('db/013_turf_location.sql'),'utf8'));await c.query(await readFile(resolve('db/014_gallery_recovery.sql'),'utf8'));if(!config())await c.query("UPDATE split_shares s SET mode='tracking' FROM bookings b WHERE b.id=s.booking_id AND b.status='held' AND b.expires_at>now() AND s.mode='test' AND NOT EXISTS(SELECT 1 FROM checkout_orders o WHERE o.booking_id=b.id) AND NOT EXISTS(SELECT 1 FROM split_shares x WHERE x.booking_id=b.id AND (x.provider_order_id IS NOT NULL OR x.provider_payment_id IS NOT NULL OR x.paid_at IS NOT NULL))");await c.query('COMMIT')}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 const expire=()=>expireHeld(db).catch(()=>console.error('Booking expiry sweep failed'));
 await expire();setInterval(expire,60000).unref();
 app.listen(Number(process.env.PORT||3000),'0.0.0.0');
}
async function boot(){for(let attempt=0;attempt<4;attempt++){try{await start();return}catch(e){console.error('TurfConnect schema startup failed:',e instanceof Error?e.message:'unknown error');if(attempt===3){process.exit(1);return}await new Promise(resolve=>setTimeout(resolve,2500*(attempt+1)))}}}
void boot();

