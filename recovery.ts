export type Phase = 'idle' | 'offline' | 'refreshing' | 'connecting' | 'connected' | 'blocked';
export type State = Readonly<{ phase: Phase; epoch: number; online: boolean; sessionValid: boolean; connection: number | null; reason: string }>;
export type RecoveryEvent =
  | { type: 'start' | 'offline' | 'online' | 'expired' | 'reconnect' | 'reset' }
  | { type: 'refreshed' | 'refresh-failed' | 'accepted' | 'connect-failed' | 'timeout'; epoch: number };
export const initialState: State = { phase: 'idle', epoch: 0, online: true, sessionValid: false, connection: null, reason: 'Start a simulated session.' };

export function reduce(state: State, event: RecoveryEvent): State {
  switch (event.type) {
    case 'reset':
      return { ...initialState, epoch: state.epoch + 1 };
    case 'offline':
      return state.online
        ? { ...state, online: false, phase: 'offline', epoch: state.epoch + 1, connection: null, reason: 'Waiting for the network.' }
        : state;
    case 'online':
      if (state.online) return state;
      return begin({ ...state, online: true });
    case 'expired':
      if (!state.online) return { ...state, sessionValid: false, reason: 'Offline; session expired.' };
      // Invalidates both the old transport and any callbacks already in flight.
      return begin({ ...state, sessionValid: false });
    case 'start':
    case 'reconnect':
      if (!state.online || state.phase === 'refreshing' || state.phase === 'connecting' || state.phase === 'connected') return state;
      return begin(state);
    default:
      if (!('epoch' in event) || event.epoch !== state.epoch || !state.online) return state;
      switch (event.type) {
        case 'refreshed':
          return state.phase === 'refreshing'
            ? { ...state, sessionValid: true, phase: 'connecting', reason: 'Session refreshed. Waiting for acceptance.' }
            : state;
        case 'accepted':
          return state.phase === 'connecting' && state.sessionValid
            ? { ...state, phase: 'connected', connection: state.epoch, reason: 'The simulator accepted the current session.' }
            : state;
        case 'refresh-failed':
          return state.phase === 'refreshing' ? blocked(state, 'Session refresh failed. Retry when ready.') : state;
        case 'connect-failed':
          return state.phase === 'connecting' ? blocked(state, 'Connection was refused. Retry when ready.') : state;
        case 'timeout':
          return state.phase === 'refreshing' || state.phase === 'connecting'
            ? blocked(state, 'The attempt timed out. Retry when ready.')
            : state;
      }
  }
}

function begin(state: State): State {
  return { ...state, epoch: state.epoch + 1, connection: null,
    phase: state.sessionValid ? 'connecting' : 'refreshing',
    reason: state.sessionValid ? 'Waiting for acceptance.' : 'Refreshing the synthetic session.' };
}

function blocked(state: State, reason: string): State {
  return { ...state, phase: 'blocked', connection: null, reason };
}

export function isConnected(state: State): boolean {
  return state.phase === 'connected' && state.online && state.sessionValid && state.connection === state.epoch;
}
