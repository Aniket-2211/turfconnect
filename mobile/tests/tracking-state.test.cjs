// Presentational fixture checks — no network, credentials, or payment calls.
const fs=require('node:fs'),ts=require('typescript'),assert=require('node:assert/strict'),events=[];
const rn={View:'View',Text:'Text',TextInput:'TextInput',Image:'Image',StyleSheet:{create:x=>x},Pressable:'Pressable',Share:{share:async x=>events.push(['share',x])},Clipboard:{setString:x=>events.push(['copy',x])},Linking:{openURL:async x=>events.push(['link',x])},Alert:{alert:(...x)=>events.push(['alert',x])}};
const source=fs.readFileSync(require('node:path').join(__dirname,'../BookingScreens.tsx'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
const m={exports:{}};new Function('require','module','exports',js)(id=>id==='react-native'?rn:id.includes('vector-icons')?'Icon':require(id),m,m.exports);const c=m.exports;
const b={id:1,status:'held',starts:'2026-12-23T13:30:00Z',ends:'2026-12-23T14:30:00Z',totalPaise:50000,advancePaise:10000,turf:'Fixture',ground:'Pitch A'};
const turf={name:'Fixture',locality:'Wakad',sport:'Football',ground_name:'Pitch A'};
const shares=[{position:1,amount_paise:5000,mode:'tracking',active:true,pledged_at:'2026-12-22',reported_received_at:'2026-12-22',paid_at:null,path:'/split/one'},{position:2,amount_paise:5000,mode:'tracking',active:true,paid_at:null,path:'/split/two'}];
const noop=()=>{};
function flatten(r,a=[]){if(r==null||typeof r==='boolean')return a;if(Array.isArray(r)){r.forEach(x=>flatten(x,a));return a}if(typeof r==='string'||typeof r==='number'){a.push(r);return a}if(typeof r.type==='function')return flatten(r.type(r.props),a);a.push(r);flatten(r.props?.children,a);return a}
const txt=n=>n.filter(x=>typeof x==='string'||typeof x==='number').join(' ').replace(/\s+/g,' ');
const button=(n,l)=>n.find(x=>x?.type==='Pressable'&&txt(flatten(x.props.children)).includes(l));
const detail=flatten(c.DetailsScreen({b,turf,count:'2',onCount:noop,onSplit:noop,onCheckout:noop,onGround:noop,onBookings:noop,testCheckoutEnabled:false}));
assert.ok(button(detail,'Split with team'));assert.doesNotMatch(txt(detail),/Pay advance · Razorpay test/);
const share=flatten(c.ShareScreen({shares,api:'https://example.invalid',position:2,onPosition:noop,onRefresh:noop,onTrack:noop,onNotice:noop,onOpen:noop,busy:false,notice:'',testCheckoutEnabled:false}));
assert.match(txt(share),/Share Contribution Link/);assert.match(txt(share),/https:\/\/example.invalid\/split\/two/);assert.match(txt(share),/No online payment or booking confirmation/);
button(share,'Copy Link').props.onPress();assert.deepEqual(events.pop(),['copy','https://example.invalid/split/two']);
const props={shares,api:'https://example.invalid',onRefresh:noop,onSelect:noop,onGround:noop,onNotice:noop,onReport:(position,received)=>events.push(['report',position,received]),onCreate:noop,canCreate:true,busy:false};
const track=flatten(c.ContributionsScreen(props));assert.match(txt(track),/1 of 2 players reported received/);assert.match(txt(track),/1 of 2 players acknowledged/);assert.match(txt(track),/No verified payment/);assert.doesNotMatch(txt(track),/players paid/);
button(track,'Mark received manually').props.onPress();const alert=events.pop();assert.equal(alert[0],'alert');alert[1][2][1].onPress();assert.deepEqual(events.pop(),['report',2,true]);
button(track,'Undo reported receipt').props.onPress();assert.deepEqual(events.pop(),['report',1,false]);
const expired=flatten(c.ContributionsScreen({...props,shares:shares.map(s=>({...s,active:false}))}));assert.match(txt(expired),/read-only/);assert.equal(button(expired,'Mark received manually'),undefined);assert.equal(button(expired,'Send Reminder').props.disabled,true);
const empty=flatten(c.ContributionsScreen({...props,shares:[]}));assert.ok(button(empty,'Create split links'));
const held=flatten(c.ConfirmedScreen({b,turf,players:'2',onBookings:noop,onPDF:noop,onNotice:noop}));assert.match(txt(held),/Booking pending/);assert.doesNotMatch(txt(held),/Booking Confirmed!/);
assert.equal(events.length,0);console.log('PASS: tracking-only link sharing, acknowledgment/report totals, organizer action, expiry, and booking confirmation guard.');
