import test from 'node:test';
import assert from 'node:assert/strict';
import {Timestamp} from 'firebase/firestore';
import {readingResetListener} from '../src/lib/readingResetListener.js';

const snapshot=(value,{fromCache=false,hasPendingWrites=false}={})=>({
  metadata:{fromCache,hasPendingWrites},
  data:()=>value===undefined?undefined:{readingResetAt:value}
});

test('reading cutoff emits only distinct server-confirmed values, including no reset',()=>{
  const seen=[];
  const receive=readingResetListener(value=>seen.push(value));
  receive(snapshot(undefined,{fromCache:true}));
  receive(snapshot(Timestamp.fromMillis(100),{hasPendingWrites:true}));
  assert.deepEqual(seen,[]);
  receive(snapshot(undefined));
  receive(snapshot(null));
  assert.deepEqual(seen,[null]);
  receive(snapshot(Timestamp.fromMillis(100)));
  receive(snapshot(Timestamp.fromMillis(100)));
  receive(snapshot(Timestamp.fromMillis(200),{fromCache:true}));
  receive(snapshot(Timestamp.fromMillis(200)));
  assert.deepEqual(seen.map(value=>value?.toMillis()??null),[null,100,200]);
  receive(snapshot(null));
  assert.equal(seen.at(-1),null);
  assert.equal(seen.length,4);
});
