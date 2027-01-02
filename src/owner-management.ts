import {coordinatePair} from './turf-location.js';
import type {Express} from 'express';
import type {Pool} from 'pg';
import {z} from 'zod';
import {identify} from './auth.js';
import {slotPrice} from './rates.js';
const id=z.coerce.number().int().positive();
const photo=z.string().max(24000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/);
const sports=z.array(z.enum(['Cricket','Football','Badminton','Pickleball','Basketball','Tennis','Volleyball','Hockey'])).min(1).max(8);
const settings=z.object({name:z.string().trim().min(1).max(100),sports,hourlyPaise:z.number().int().positive().max(100000000),opensHour:z.number().int().min(0).max(23),closesHour:z.number().int().min(1).max(24)}).refine(p=>p.opensHour<p.closesHour,'Opening hour must precede closing hour');
export function ownerManagementRoutes(app:Express,db:Pool){
 app.post('/api/partner/turfs/:id/edit',async(req,res)=>{try{
  const u=await identify(db,req.headers.authorization);if(u?.role!=='owner'){res.sendStatus(403);return}
  const tid=id.parse(req.params.id);const p=z.object({name:z.string().trim().min(3).max(120),locality:z.string().trim().min(2).max(100),description:z.string().max(1000),photo:photo.optional(),photos:z.array(photo).min(1).max(5).optional(),address:z.string().trim().max(300).optional(),location:coordinatePair.nullable().optional()}).parse(req.body);
  const r=await db.query('UPDATE turfs SET name=$3,locality=$4,description=$5,photo_data=COALESCE($6,photo_data),latitude=CASE WHEN $7::boolean THEN $8::double precision ELSE latitude END,longitude=CASE WHEN $7::boolean THEN $9::double precision ELSE longitude END,address=CASE WHEN $10::boolean THEN $11 ELSE address END,photo_gallery=COALESCE($12::text[],CASE WHEN $6::text IS NOT NULL THEN ARRAY[$6::text] || COALESCE(photo_gallery[2:cardinality(photo_gallery)],ARRAY[]::text[]) ELSE photo_gallery END) WHERE id=$1 AND owner_id=$2 AND approved RETURNING id',[tid,u.id,p.name,p.locality,p.description,p.photos?.[0]??p.photo??null,p.location!==undefined,p.location?.latitude??null,p.location?.longitude??null,p.address!==undefined,p.address||null,p.photos??null]);res.status(r.rowCount?200:404).json({updated:!!r.rowCount});
 }catch{res.status(400).json({error:'Check listing details'})}});
 app.post('/api/partner/turfs/:id/add-ground',async(req,res)=>{try{
  const u=await identify(db,req.headers.authorization);if(u?.role!=='owner'){res.sendStatus(403);return}
  const tid=id.parse(req.params.id),p=settings.parse(req.body);
  const r=await db.query('INSERT INTO grounds(turf_id,name,sport,supported_sports,hourly_paise,opens_hour,closes_hour) SELECT id,$3,$4,$5,$6,$7,$8 FROM turfs WHERE id=$1 AND owner_id=$2 AND approved RETURNING id',[tid,u.id,p.name,p.sports[0],[...new Set(p.sports)],p.hourlyPaise,p.opensHour,p.closesHour]);res.status(r.rowCount?201:404).json(r.rows[0]??{});
 }catch{res.status(400).json({error:'Check ground settings'})}});
 app.post('/api/partner/grounds/:id/settings',async(req,res)=>{let c;try{
  const u=await identify(db,req.headers.authorization);if(u?.role!=='owner'){res.sendStatus(403);return}
  const gid=id.parse(req.params.id),p=settings.parse(req.body);c=await db.connect();await c.query('BEGIN');
  if(!(await c.query('SELECT g.id FROM grounds g JOIN turfs t ON t.id=g.turf_id WHERE g.id=$1 AND t.owner_id=$2 AND t.approved FOR UPDATE OF g',[gid,u.id])).rowCount){await c.query('ROLLBACK');res.sendStatus(404);return}
  // Never invalidate an existing active reservation when changing opening hours.
  const conflict=await c.query(`SELECT 1 FROM bookings WHERE ground_id=$1 AND upper(slot)>now() AND
    (status='confirmed' OR (status='held' AND expires_at>now()))
    AND (extract(hour from lower(slot) AT TIME ZONE 'Asia/Kolkata')*60+extract(minute from lower(slot) AT TIME ZONE 'Asia/Kolkata')<$2*60 OR
    extract(hour from lower(slot) AT TIME ZONE 'Asia/Kolkata')*60+extract(minute from lower(slot) AT TIME ZONE 'Asia/Kolkata')+extract(epoch from upper(slot)-lower(slot))/60>$3*60) LIMIT 1`,[gid,p.opensHour,p.closesHour]);
  if(conflict.rowCount){await c.query('ROLLBACK');res.status(409).json({error:'New hours conflict with an existing reservation'});return}
  await c.query('UPDATE grounds SET name=$2,sport=$3,supported_sports=$4,hourly_paise=$5,opens_hour=$6,closes_hour=$7 WHERE id=$1',[gid,p.name,p.sports[0],[...new Set(p.sports)],p.hourlyPaise,p.opensHour,p.closesHour]);await c.query('COMMIT');res.json({updated:true});
 }catch{if(c)await c.query('ROLLBACK');res.status(400).json({error:'Check ground settings'})}finally{c?.release()}});
 app.get('/api/partner/grounds/:id/calendar',async(req,res)=>{let c;try{
  const u=await identify(db,req.headers.authorization);if(u?.role!=='owner'){res.sendStatus(403);return}
  const gid=id.parse(req.params.id),day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(req.query.date),start=new Date(day+'T00:00:00+05:30');
  if(!Number.isFinite(+start)||new Date(+start+19800000).toISOString().slice(0,10)!==day)throw Error('Invalid date');
  c=await db.connect();const g=(await c.query('SELECT g.* FROM grounds g JOIN turfs t ON t.id=g.turf_id WHERE g.id=$1 AND t.owner_id=$2 AND t.approved',[gid,u.id])).rows[0];if(!g){res.sendStatus(404);return}
  const bookings=(await c.query(`SELECT id,source,status,offline_reference,lower(slot) AS starts,upper(slot) AS ends FROM bookings WHERE ground_id=$1 AND slot && tstzrange($2,$3,'[)') AND (status IN ('confirmed','completed') OR (status='held' AND expires_at>now())) ORDER BY lower(slot)`,[gid,start,new Date(+start+86400000)])).rows;
  const slots=[];for(let h=g.opens_hour;h<g.closes_hour;h++){const a=new Date(+start+h*3600000),b=new Date(+a+3600000),rows=bookings.filter((x:any)=>+new Date(x.starts)<+b&&+new Date(x.ends)>+a);slots.push({start:a.toISOString(),end:b.toISOString(),available:+a>Date.now()&&!rows.length,bookings:rows,totalPaise:await slotPrice(c,gid,a,b,g.hourly_paise)})}
  res.json(slots);
 }catch{res.status(400).json({error:'Could not load calendar; check date'})}finally{c?.release()}});
 app.post('/api/partner/offline-bookings/:id/cancel',async(req,res)=>{try{
  const u=await identify(db,req.headers.authorization);if(u?.role!=='owner'){res.sendStatus(403);return}
  const bid=id.parse(req.params.id);
  const r=await db.query("UPDATE bookings b SET status='cancelled' FROM grounds g JOIN turfs t ON t.id=g.turf_id WHERE b.id=$1 AND b.ground_id=g.id AND t.owner_id=$2 AND b.source='offline' AND b.status='confirmed' AND lower(b.slot)>now() RETURNING b.id",[bid,u.id]);res.status(r.rowCount?200:409).json({cancelled:!!r.rowCount});
 }catch{res.sendStatus(400)}});
}
