const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const code=ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'../network.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const m={exports:{}};new Function('module','exports',code)(m,m.exports);
const {requestJson,ApiError}=m.exports;
const original=global.fetch;
test('cold start retries safe GET, health preflight, never replays POST, 401 not retried',async()=>{
 let calls=[],wake=0;const responses=[502,200,502,200,502,401];
 global.fetch=async (url,options)=>{calls.push([url,options.method]);const status=responses.shift();return {ok:status===200,status,json:async()=>status===200?{status:'ok'}:null}};
 try{
 assert.deepEqual(await requestJson('https://example.invalid','/api/turfs','',undefined,()=>wake++),{status:'ok'});
 await assert.rejects(()=>requestJson('https://example.invalid','/api/bookings/reserve','token',{},()=>wake++),e=>e instanceof ApiError&&e.status===502&&/Refresh/.test(e.message));
 assert.equal(calls.filter(c=>c[1]==='POST').length,1);assert.equal(wake,2);assert.equal(calls.filter(c=>c[0].endsWith('/health')).length,2);
 await assert.rejects(()=>requestJson('https://example.invalid','/api/session','token'),e=>e.status===401);
 assert.equal(calls.filter(c=>c[0].endsWith('/api/session')).length,1)
 }finally{global.fetch=original}
});
