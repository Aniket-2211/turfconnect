import type {Express} from 'express';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
type Policy={slug:string;label:string;title:string;sections:[string,string][];links:{label:string;url:string}[]};
const data=JSON.parse(readFileSync(resolve('mobile/policies.json'),'utf8')) as {updated:string;supportEmail:string;policies:Policy[]};
const escape=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function policyRoutes(app:Express){
 for(const policy of data.policies){
  app.get('/'+policy.slug,(_req,res)=>{
   const links=data.policies.map(p=>'<a href="/'+escape(p.slug)+'">'+escape(p.label)+'</a>').join('');
   const sections=policy.sections.map(([heading,body])=>'<section><h2>'+escape(heading)+'</h2><p>'+escape(body)+'</p></section>').join('');
   const external=policy.links.map(l=>'<p><a rel="noopener noreferrer" href="'+escape(l.url)+'">'+escape(l.label)+'</a></p>').join('');
   res.set('Cache-Control','no-store').set('Referrer-Policy','no-referrer').set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'").type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(policy.title)+' | TurfConnect</title><style> *{box-sizing:border-box}body{margin:0;background:#f5f7f5;color:#19382a;font:16px/1.65 Arial,sans-serif}header{background:#06482f;color:white;padding:18px}header a{color:white;font-weight:bold;text-decoration:none}main{max-width:760px;margin:auto;padding:20px 16px 36px}article{background:white;border:1px solid #dce7df;border-radius:12px;padding:20px}h1{font-size:26px;line-height:1.25;margin:0 0 8px}h2{font-size:18px;line-height:1.4;margin:22px 0 6px}p{margin:0 0 12px}a{color:#08613c;overflow-wrap:anywhere}footer{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}small{color:#526b5a}</style></head><body><header><a href="/">TurfConnect · Home</a></header><main><article><h1>'+escape(policy.title)+'</h1><small>Updated '+escape(data.updated)+'</small>'+sections+external+'<h2>Support</h2><p><a href="mailto:'+escape(data.supportEmail)+'">'+escape(data.supportEmail)+'</a></p></article><footer aria-label="TurfConnect policies">'+links+'</footer></main></body></html>');
  });
 }
}
