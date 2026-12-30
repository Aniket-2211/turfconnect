import test from 'node:test';
import assert from 'node:assert/strict';
import {config} from '../src/gateway.js';
test('checkout remains disabled unless test credentials and webhook secret are configured',()=>{
 const keys=['RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET'] as const;
 const old=keys.map(k=>process.env[k]);
 try{
  process.env.RAZORPAY_KEY_ID='rzp_test_fixture';
  process.env.RAZORPAY_KEY_SECRET='fictional-fixture-secret';
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.equal(config(),null);
  process.env.RAZORPAY_WEBHOOK_SECRET='fictional-fixture-webhook';
  assert.ok(config());
  process.env.RAZORPAY_KEY_ID='rzp_live_fixture';
  assert.equal(config(),null);
 }finally{keys.forEach((k,i)=>old[i]===undefined?delete process.env[k]:process.env[k]=old[i])}
});
