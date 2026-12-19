import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveQueryStore, EMPTY_QUERY } from '../src/lib/liveQueryStore.js';

function source() {
  const callbacks = [];
  let stopped = 0;
  return {
    callbacks,
    get stopped() { return stopped; },
    watch(next, error) {
      callbacks.push({next,error});
      return () => { stopped++; };
    },
  };
}

test('identical active and briefly idle queries share one subscription and immediate live data', () => {
  const store = createLiveQueryStore();
  const s = source();
  assert.equal(store.snapshot('loans'), EMPTY_QUERY);
  const unsubscribe = store.subscribe('loans', s.watch, ()=>{});
  const second = store.subscribe('loans', s.watch, ()=>{});
  s.callbacks[0].next(['a'],true);
  assert.deepEqual(store.snapshot('loans').values,[['a'],true]);
  unsubscribe(); second();
  s.callbacks[0].next(['b'],false);
  const third = store.subscribe('loans',s.watch,()=>{});
  assert.equal(s.callbacks.length,1);
  assert.deepEqual(store.snapshot('loans').values,[['b'],false]);
  third(); store.clear();
  assert.equal(s.stopped,1);
  assert.equal(store.snapshot('loans'), EMPTY_QUERY);
});

test('different query keys never share results and idle entries are bounded', () => {
  const store = createLiveQueryStore({maxIdle:1});
  const a=source(),b=source();
  const offA=store.subscribe('active:50',a.watch,()=>{});
  const offB=store.subscribe('returned:50',b.watch,()=>{});
  a.callbacks[0].next(['active']);
  b.callbacks[0].next(['returned']);
  assert.deepEqual(store.snapshot('returned:50').values,[['returned']]);
  offA();offB();
  assert.equal(a.stopped,1);
  assert.equal(store.snapshot('active:50'),EMPTY_QUERY);
  store.clear();
});

test('idle listeners are detached after the short reuse window', async () => {
  const store=createLiveQueryStore({idleMs:10});
  const s=source();
  const off=store.subscribe('members',s.watch,()=>{});
  off();
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(s.stopped,1);
  assert.equal(store.snapshot('members'),EMPTY_QUERY);
  store.clear();
});

test('permission errors clear data; retry and session teardown ignore old callbacks', () => {
  const store=createLiveQueryStore(),s=source();
  const off=store.subscribe('private',s.watch,()=>{});
  s.callbacks[0].next(['private']);
  s.callbacks[0].error(new Error('permission denied'));
  assert.equal(store.snapshot('private').status,'error');
  assert.equal(store.snapshot('private').values,null);
  store.retry('private');
  assert.equal(s.stopped,1);
  s.callbacks[0].next(['old']);
  assert.equal(store.snapshot('private'),EMPTY_QUERY);
  s.callbacks[1].next(['fresh']);
  assert.deepEqual(store.snapshot('private').values,[['fresh']]);
  store.clear();
  s.callbacks[1].next(['late']);
  assert.equal(store.snapshot('private'),EMPTY_QUERY);
  const nextSession=createLiveQueryStore();
  assert.equal(nextSession.snapshot('private'),EMPTY_QUERY);
  off();
});
