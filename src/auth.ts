import {randomBytes,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import type {Pool} from 'pg';
export function hashPassword(password:string){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex')}
export function verifyPassword(password:string,stored:string){try{const [salt,key]=stored.split(':');const expected=Buffer.from(key,'hex');return expected.length===64&&timingSafeEqual(expected,scryptSync(password,salt,64))}catch{return false}}
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
export async function session(pool:Pool,userId:number){const token=randomBytes(32).toString('hex');await pool.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 days')",[digest(token),userId]);return token}
export async function identify(pool:Pool,authorization:string|undefined){if(!authorization?.startsWith('Bearer '))return null;const token=authorization.slice(7);if(!/^[a-f0-9]{64}$/.test(token))return null;const r=await pool.query('SELECT u.id,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()',[digest(token)]);return r.rows[0]??null}

export async function revokeSession(pool:Pool,authorization:string|undefined){if(authorization?.startsWith('Bearer ')&&/^[a-f0-9]{64}$/.test(authorization.slice(7)))await pool.query('DELETE FROM sessions WHERE token_hash=$1',[digest(authorization.slice(7))])}
