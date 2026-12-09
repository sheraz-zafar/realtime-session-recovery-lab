import { initialState, isConnected, reduce } from './recovery.js';
import type { RecoveryEvent, State } from './recovery.js';

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('Missing demo control: ' + id);
  return node as T;
}
let state: State = initialState;
let failNext = false;
let suppressNext = false;
const output = byId('events');
const status = byId('status');
const reason = byId('reason');
const network = byId('network');
const naive = byId('naive');
const generation = byId('epoch');
const count = byId('count');
const fail = byId<HTMLButtonElement>('fail');
const timeout = byId<HTMLButtonElement>('timeout');
const retry = byId<HTMLButtonElement>('retry');
const offline = byId<HTMLButtonElement>('offline');
const online = byId<HTMLButtonElement>('online');
let rawTransportOpened = false;

function paint() {
  const connected = isConnected(state);
  status.textContent = connected ? 'Connected' : state.phase === 'idle' ? 'Not started' : state.phase;
  status.dataset.phase = state.phase;
  reason.textContent = state.reason;
  network.textContent = state.online ? 'Online' : 'Offline';
  generation.textContent = String(state.epoch);
  count.textContent = String(connected ? 1 : 0);
  naive.textContent = rawTransportOpened && state.online ? 'Connected' : 'Disconnected';
  fail.setAttribute('aria-pressed', String(failNext));
  timeout.setAttribute('aria-pressed', String(suppressNext));
  retry.disabled = !state.online;
  offline.disabled = !state.online;
  online.disabled = state.online;
}

function log(message: string) {
  const item = document.createElement('li');
  item.textContent = message;
  output.prepend(item);
  while (output.children.length > 20) output.lastElementChild?.remove();
}

function dispatch(event: RecoveryEvent) {
  const previous = state;
  state = reduce(state, event);
  if (event.type === 'reset' || event.type === 'offline') rawTransportOpened = false;
  log(event.type + ('epoch' in event ? ' #' + event.epoch : '') + ' → ' + (state === previous ? 'ignored' : state.phase));
  if (state !== previous && (state.phase !== previous.phase || state.epoch !== previous.epoch)) {
    const epoch = state.epoch;
    if (state.phase === 'refreshing') {
      const shouldFail = failNext;
      const shouldTimeout = suppressNext;
      failNext = false;
      suppressNext = false;
      window.setTimeout(() => dispatch({ type: shouldTimeout ? 'timeout' : shouldFail ? 'refresh-failed' : 'refreshed', epoch }), shouldTimeout ? 1400 : 550);
    } else if (state.phase === 'connecting') {
      rawTransportOpened = true; // This alone must not set the recovery status to Connected.
      window.setTimeout(() => dispatch({ type: 'accepted', epoch }), 450);
    }
  }
  paint();
}

byId('start').addEventListener('click', () => dispatch({type: 'start'}));
offline.addEventListener('click', () => dispatch({type: 'offline'}));
online.addEventListener('click', () => dispatch({type: 'online'}));
byId('expire').addEventListener('click', () => dispatch({type: 'expired'}));
retry.addEventListener('click', () => dispatch({type: 'reconnect'}));
byId('race').addEventListener('click', () => {
  dispatch({type: 'expired'});
  dispatch({type: 'reconnect'});
  dispatch({type: 'reconnect'});
  dispatch({type: 'accepted', epoch: state.epoch - 1});
});
fail.addEventListener('click', () => {
  failNext = !failNext;
  if (failNext) suppressNext = false;
  log(failNext ? 'Next refresh will fail.' : 'Refresh failure cleared.');
  paint();
});
timeout.addEventListener('click', () => {
  suppressNext = !suppressNext;
  if (suppressNext) failNext = false;
  log(suppressNext ? 'Next refresh will time out.' : 'Refresh timeout cleared.');
  paint();
});
byId('reset').addEventListener('click', () => {
  output.replaceChildren();
  failNext = suppressNext = false;
  dispatch({type: 'reset'});
});
paint();
