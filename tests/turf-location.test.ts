import test from 'node:test';
import assert from 'node:assert/strict';
import {queryCoords,coordinatePair} from '../src/turf-location.js';
test('coordinate pairs reject invalid or incomplete values',()=>{
 assert.equal(queryCoords('','73'),null);
 assert.equal(queryCoords('91','73'),null);
 assert.equal(queryCoords('18.6','Infinity'),null);
 assert.equal(queryCoords(undefined,'73'),null);
 assert.equal(coordinatePair.safeParse({latitude:18.6}).success,false);
 assert.deepEqual(queryCoords('18.6','73.8'),{latitude:18.6,longitude:73.8});
});
