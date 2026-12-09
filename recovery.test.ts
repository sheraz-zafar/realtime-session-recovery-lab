import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, isConnected, reduce } from './recovery.ts';
import type { RecoveryEvent, State } from './recovery.ts';

const start = () => reduce(initialState, {type:'start'});
const step = (state: State, type: 'refreshed' | 'accepted' | 'timeout' | 'refresh-failed' | 'connect-failed') => reduce(state, {type, epoch:state.epoch});
const live = () => step(step(start(),'refreshed'),'accepted');

test('does not show connected until current session is refreshed and accepted', () => {
  const refreshing = start();
  assert.equal(isConnected(refreshing), false);
  assert.equal(step(refreshing,'accepted'), refreshing);
  const connecting = step(refreshing,'refreshed');
  assert.equal(isConnected(connecting), false);
  const connected = step(connecting,'accepted');
  assert.equal(isConnected(connected), true);
  assert.equal(connected.connection, connected.epoch);
});

test('coalesces duplicate start/reconnect requests in every in-flight phase', () => {
  for (const state of [start(), step(start(),'refreshed'), live()]) {
    assert.equal(reduce(state,{type:'reconnect'}),state);
    assert.equal(reduce(state,{type:'start'}),state);
  }
});

test('offline expiry requires refresh and ignores old acknowledgments', () => {
  const first = live();
  const offline = reduce(first,{type:'offline'});
  assert.equal(offline.connection,null);
  assert.equal(isConnected(offline),false);
  const expired = reduce(offline,{type:'expired'});
  assert.equal(reduce(expired,{type:'reconnect'}),expired);
  const back = reduce(expired,{type:'online'});
  assert.equal(back.phase,'refreshing');
  assert.equal(reduce(back,{type:'accepted',epoch:first.epoch}),back);
  const recovered = step(step(back,'refreshed'),'accepted');
  assert.equal(isConnected(recovered),true);
  assert.notEqual(recovered.connection,first.connection);
});

test('online expiry invalidates even the current in-flight attempt', () => {
  const old = step(start(),'refreshed');
  const next = reduce(old,{type:'expired'});
  assert.equal(next.phase,'refreshing');
  assert.equal(reduce(next,{type:'accepted',epoch:old.epoch}),next);
  assert.equal(isConnected(next),false);
});

test('refresh failure and timeout are explicit and retry starts a new generation', () => {
  for (const error of ['refresh-failed','timeout'] as const) {
    const attempt = start();
    const failed = step(attempt,error);
    assert.equal(failed.phase,'blocked');
    assert.equal(isConnected(failed),false);
    const retried = reduce(failed,{type:'reconnect'});
    assert.equal(retried.epoch,attempt.epoch+1);
    assert.equal(reduce(retried,{type:'refreshed',epoch:attempt.epoch}),retried);
    assert.equal(isConnected(step(step(retried,'refreshed'),'accepted')),true);
  }
});

test('reset cannot re-admit already issued callbacks', () => {
  const old = step(start(),'refreshed');
  const cleared = reduce(old,{type:'reset'});
  const next = reduce(cleared,{type:'start'});
  assert.equal(reduce(next,{type:'accepted',epoch:old.epoch}),next);
  assert.equal(isConnected(next),false);
});

test('single-connection and honest-status invariants hold across many event traces', () => {
  let frontier = new Map([[JSON.stringify(initialState),initialState]]);
  for(let round=0;round<7;round++){
    const next = new Map<string,State>();
    for(const state of frontier.values()){
      const events: RecoveryEvent[] = [{type:'start'},{type:'offline'},{type:'online'},{type:'expired'},{type:'reconnect'},{type:'reset'}];
      for(const epoch of [state.epoch, state.epoch-1]) {
        for(const type of ['refreshed','accepted','timeout','refresh-failed','connect-failed'] as const) events.push({type,epoch});
      }
      for(const event of events){
        const result = reduce(state,event);
        assert.equal(result.phase==='connected',isConnected(result));
        assert.equal(result.connection!==null,isConnected(result));
        assert.ok(result.epoch >= state.epoch);
        next.set(JSON.stringify(result),result);
      }
    }
    frontier=next;
  }
  assert.ok(frontier.size>30);
});


test('an interrupted acknowledgment cannot connect after the network comes back', () => {
  const pending = step(start(), 'refreshed');
  const offline = reduce(pending, {type:'offline'});
  assert.equal(reduce(offline, {type:'accepted', epoch:pending.epoch}), offline);

  // The session is still valid, so recovery bypasses refresh but needs a fresh acknowledgment.
  const reconnecting = reduce(offline, {type:'online'});
  assert.equal(reconnecting.phase, 'connecting');
  assert.equal(reconnecting.sessionValid, true);
  assert.equal(isConnected(reconnecting), false);
  assert.equal(reduce(reconnecting, {type:'accepted', epoch:pending.epoch}), reconnecting);
  const recovered = step(reconnecting, 'accepted');
  assert.equal(isConnected(recovered), true);
  assert.equal(recovered.connection, reconnecting.epoch);
});
