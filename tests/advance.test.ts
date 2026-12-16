import {test} from 'node:test';import assert from 'node:assert/strict';import {quote,splitShares} from '../src/pricing.js';
test('minimum advance is not all commission',()=>{const q=quote(100000,500);assert.equal(q.advancePaise,10000);assert.equal(q.commissionPaise,5000);assert.equal(q.ownerAdvancePaise,5000);assert.equal(q.balancePaise,90000)});
test('higher commission and low total',()=>{assert.equal(quote(200000,1000).advancePaise,20000);assert.equal(quote(5000,0).advancePaise,5000)});
test('split preserves exact total',()=>assert.equal(splitShares(200001,6).reduce((a,b)=>a+b,0),200001));
