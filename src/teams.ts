import type {Express} from 'express';
import type {Pool} from 'pg';
import {z} from 'zod';
import {identify} from './auth.js';
const id=z.coerce.number().int().positive();
const sports=z.enum(['Cricket','Football','Badminton','Pickleball','Basketball','Tennis','Volleyball','Hockey']);
const name=z.string().trim().min(2).max(60);
const team=z.object({name:z.string().trim().min(3).max(100),sport:sports,locality:z.string().trim().min(2).max(100),description:z.string().trim().max(500).default(''),capacity:z.number().int().min(2).max(100),displayName:name});
export function teamRoutes(app:Express,db:Pool){
 app.get('/api/teams',async(req,res)=>{try{
  const u=await identify(db,req.headers.authorization),q=typeof req.query.locality==='string'?req.query.locality.slice(0,100):'';
  res.json((await db.query(`SELECT t.id,t.name,t.sport,t.locality,t.description,t.capacity,t.accepting,
    (SELECT count(*)::int FROM team_members tm WHERE tm.team_id=t.id) AS members,
    COALESCE(t.captain_id=$1,false) AS captain,
    EXISTS(SELECT 1 FROM team_members tm WHERE tm.team_id=t.id AND tm.user_id=$1) AS joined
    FROM teams t WHERE ((t.accepting AND t.locality ILIKE $2) OR t.captain_id=$1 OR EXISTS(SELECT 1 FROM team_members tm WHERE tm.team_id=t.id AND tm.user_id=$1))
    ORDER BY (t.captain_id=$1) DESC NULLS LAST,t.id DESC LIMIT 100`,[u?.id??null,'%'+q+'%'])).rows);
 }catch{res.status(503).json({error:'Teams unavailable'})}});
 app.post('/api/teams',async(req,res)=>{let c;try{
  const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
  const p=team.parse(req.body);c=await db.connect();await c.query('BEGIN');
  const r=await c.query('INSERT INTO teams(captain_id,name,sport,locality,description,capacity) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[u.id,p.name,p.sport,p.locality,p.description,p.capacity]);
  await c.query('INSERT INTO team_members(team_id,user_id,display_name) VALUES($1,$2,$3)',[r.rows[0].id,u.id,p.displayName]);await c.query('COMMIT');res.status(201).json(r.rows[0]);
 }catch{if(c)await c.query('ROLLBACK');res.status(400).json({error:'Check team details'})}finally{c?.release()}});
 app.post('/api/teams/:id/join',async(req,res)=>{let c;try{
  const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
  const tid=id.parse(req.params.id),p=z.object({displayName:name}).parse(req.body);c=await db.connect();await c.query('BEGIN');
  const t=(await c.query('SELECT capacity,accepting FROM teams WHERE id=$1 FOR UPDATE',[tid])).rows[0];
  if(!t){await c.query('ROLLBACK');res.sendStatus(404);return}
  if((await c.query('SELECT 1 FROM team_members WHERE team_id=$1 AND user_id=$2',[tid,u.id])).rowCount){await c.query('COMMIT');res.json({joined:true});return}
  const n=(await c.query('SELECT count(*)::int AS n FROM team_members WHERE team_id=$1',[tid])).rows[0].n;
  if(!t.accepting||n>=t.capacity){await c.query('ROLLBACK');res.status(409).json({error:'Recruitment is closed or team is full'});return}
  await c.query('INSERT INTO team_members(team_id,user_id,display_name) VALUES($1,$2,$3)',[tid,u.id,p.displayName]);await c.query('COMMIT');res.json({joined:true});
 }catch{if(c)await c.query('ROLLBACK');res.status(400).json({error:'Could not join team'})}finally{c?.release()}});
 app.get('/api/teams/:id/members',async(req,res)=>{try{
  const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
  const tid=id.parse(req.params.id);
  if(!(await db.query('SELECT 1 FROM teams t WHERE t.id=$1 AND (t.captain_id=$2 OR EXISTS(SELECT 1 FROM team_members WHERE team_id=t.id AND user_id=$2))',[tid,u.id])).rowCount){res.sendStatus(403);return}
  res.json((await db.query('SELECT tm.user_id,tm.display_name,(tm.user_id=t.captain_id) AS captain FROM team_members tm JOIN teams t ON t.id=tm.team_id WHERE tm.team_id=$1 ORDER BY captain DESC,tm.user_id',[tid])).rows);
 }catch{res.sendStatus(400)}});
 app.post('/api/teams/:id/recruitment',async(req,res)=>{try{
  const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
  const tid=id.parse(req.params.id),p=z.object({accepting:z.boolean()}).parse(req.body);
  const r=await db.query('UPDATE teams SET accepting=$3 WHERE id=$1 AND captain_id=$2 RETURNING id',[tid,u.id,p.accepting]);res.status(r.rowCount?200:403).json({updated:!!r.rowCount});
 }catch{res.sendStatus(400)}});
 app.post('/api/teams/:id/leave',async(req,res)=>{try{
  const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
  const tid=id.parse(req.params.id);
  const r=await db.query('DELETE FROM team_members tm USING teams t WHERE tm.team_id=t.id AND t.id=$1 AND tm.user_id=$2 AND t.captain_id<>$2 RETURNING tm.user_id',[tid,u.id]);res.status(r.rowCount?200:409).json({left:!!r.rowCount});
 }catch{res.sendStatus(400)}});
 app.post('/api/teams/:id/remove',async(req,res)=>{try{
  const u=await identify(db,req.headers.authorization);if(!u){res.sendStatus(401);return}
  const tid=id.parse(req.params.id),player=id.parse(req.body.userId);
  const r=await db.query('DELETE FROM team_members tm USING teams t WHERE tm.team_id=t.id AND t.id=$1 AND t.captain_id=$2 AND tm.user_id=$3 AND tm.user_id<>t.captain_id RETURNING tm.user_id',[tid,u.id,player]);res.status(r.rowCount?200:403).json({removed:!!r.rowCount});
 }catch{res.sendStatus(400)}});
}
