import type {Express} from 'express';
import type {Pool} from 'pg';
import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {identify} from './auth.js';
const eligible="b.source='online' AND b.status IN ('confirmed','completed') AND upper(b.slot)<=now() AND EXISTS(SELECT 1 FROM payments p WHERE p.booking_id=b.id AND p.status='captured') AND NOT EXISTS(SELECT 1 FROM booking_reviews r WHERE r.booking_id=b.id)";
const rating=z.number().int().min(1).max(5);
const survey=z.object({bookingRating:rating,ownerRating:rating,turfRating:rating,overallRating:rating,recommend:z.boolean(),comment:z.string().max(1000).default('')});
export function linksRoutes(app:Express,db:Pool){
 app.get('/api/turfs/:id/profile',async(req,res)=>{try{
 const id=z.coerce.number().int().positive().parse(req.params.id);
 const r=await db.query("SELECT t.id,t.name,t.locality,t.description,t.photo_data,t.photo_gallery,t.address,COALESCE(json_agg(json_build_object('id',g.id,'name',g.name,'sports',COALESCE(g.supported_sports,ARRAY[g.sport]),'hourly_paise',g.hourly_paise,'opens_hour',g.opens_hour,'closes_hour',g.closes_hour)) FILTER(WHERE g.id IS NOT NULL),'[]') AS grounds FROM turfs t LEFT JOIN grounds g ON g.turf_id=t.id WHERE t.approved AND t.id=$1 GROUP BY t.id",[id]);
 if(!r.rowCount){res.sendStatus(404);return}res.json(r.rows[0]);
 }catch{res.sendStatus(400)}});
 app.post('/api/bookings/:id/review-link',async(req,res)=>{try{
 const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
 const id=z.coerce.number().int().positive().parse(req.params.id);
 const r=await db.query("INSERT INTO review_links(booking_id,token) SELECT b.id,$3 FROM bookings b WHERE b.id=$1 AND b.user_id=$2 AND "+eligible+" ON CONFLICT(booking_id) DO UPDATE SET token=review_links.token RETURNING token",[id,u.id,randomBytes(32).toString('hex')]);
 if(!r.rowCount){res.sendStatus(409);return}res.set('Cache-Control','no-store').json({path:'/review/'+r.rows[0].token});
 }catch{res.sendStatus(400)}});
 app.get('/api/review-links/:token',async(req,res)=>{try{
 const token=z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.token);
 const r=await db.query("SELECT t.name AS turf,g.name AS ground FROM review_links l JOIN bookings b ON b.id=l.booking_id JOIN grounds g ON g.id=b.ground_id JOIN turfs t ON t.id=g.turf_id WHERE l.token=$1 AND "+eligible,[token]);
 if(!r.rowCount){res.sendStatus(404);return}res.set('Cache-Control','no-store').json(r.rows[0]);
 }catch{res.sendStatus(400)}});
 app.post('/api/review-links/:token',async(req,res)=>{try{
 const token=z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.token),p=survey.parse(req.body);
 const r=await db.query("INSERT INTO booking_reviews(booking_id,booking_rating,owner_rating,turf_rating,overall_rating,recommend,comment) SELECT b.id,$2,$3,$4,$5,$6,$7 FROM review_links l JOIN bookings b ON b.id=l.booking_id WHERE l.token=$1 AND "+eligible+" ON CONFLICT(booking_id) DO NOTHING RETURNING booking_id",[token,p.bookingRating,p.ownerRating,p.turfRating,p.overallRating,p.recommend,p.comment]);
 res.status(r.rowCount?201:409).json({verified:!!r.rowCount});
 }catch{res.sendStatus(400)}});
}
