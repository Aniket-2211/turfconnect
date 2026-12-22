import type {Express} from 'express';
import type {Pool} from 'pg';
import {z} from 'zod';
import {identify} from './auth.js';
const rating=z.number().int().min(1).max(5);
const survey=z.object({bookingRating:rating,ownerRating:rating,turfRating:rating,overallRating:rating,recommend:z.boolean(),comment:z.string().max(1000).default('')});
export function reviewRoutes(app:Express,db:Pool){
app.post('/api/bookings/:id/review',async(req,res)=>{try{const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}const id=z.coerce.number().int().positive().parse(req.params.id),p=survey.parse(req.body);const r=await db.query("INSERT INTO booking_reviews(booking_id,booking_rating,owner_rating,turf_rating,overall_rating,recommend,comment) SELECT b.id,$3,$4,$5,$6,$7,$8 FROM bookings b WHERE b.id=$1 AND b.user_id=$2 AND b.source='online' AND b.status IN ('confirmed','completed') AND upper(b.slot)<=now() AND EXISTS(SELECT 1 FROM payments p WHERE p.booking_id=b.id AND p.status='captured') ON CONFLICT(booking_id) DO NOTHING RETURNING booking_id",[id,u.id,p.bookingRating,p.ownerRating,p.turfRating,p.overallRating,p.recommend,p.comment]);res.status(r.rowCount?201:409).json(r.rowCount?{verified:true}:{error:'Booking not eligible or already reviewed'})}catch{res.status(400).json({error:'Review unavailable or invalid'})}});
app.get('/api/turfs/:id/reviews',async(req,res)=>{try{const id=z.coerce.number().int().positive().parse(req.params.id);const r=await db.query("SELECT r.owner_rating,r.turf_rating,r.overall_rating,r.recommend,r.comment,r.created_at FROM booking_reviews r JOIN bookings b ON b.id=r.booking_id JOIN grounds g ON g.id=b.ground_id JOIN turfs t ON t.id=g.turf_id WHERE t.id=$1 AND t.approved ORDER BY r.created_at DESC LIMIT 100",[id]);res.json(r.rows)}catch{res.sendStatus(503)}});
app.get('/api/admin/reviews',async(req,res)=>{try{const u=await identify(db,req.headers.authorization);if(u?.role!=='admin'){res.sendStatus(403);return}res.json((await db.query('SELECT * FROM booking_reviews ORDER BY created_at DESC LIMIT 100')).rows)}catch{res.sendStatus(503)}});
}
