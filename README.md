# Realtime Session Recovery Lab

The socket opened. That does not mean the current application session is valid.

This zero-dependency TypeScript lab reproduces the difference with two side-by-side status indicators. Everything is simulated in memory: no real tokens, network services, or client data. It is a teaching model, not a production authentication library.

## Run it

Node.js 24 or newer:

```sh
npm start
npm test
```

Open **http://127.0.0.1:4173**. No install step. To build static output run `npm run build` and serve `dist/` using any static web host.

## Try these first

1. Start a session. During the simulated handshake, the transport-only panel says **Connected** before the session-aware panel.
2. Go offline → expire session → go online. The session-aware panel waits for refresh and acceptance, then reports one accepted connection.
3. Inject a reconnect race. Repeated retry requests coalesce, and an acceptance from the previous generation is ignored.
4. Arm **Fail next refresh** or **Time out next refresh**, expire the session, and retry from the explicit blocked state.

## State and boundary

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Refreshing: start
    Refreshing --> Connecting: refresh succeeds
    Connecting --> Connected: current generation accepted
    Connected --> Refreshing: session expires
    Connected --> Offline: network drops
    Connecting --> Offline: network drops
    Refreshing --> Offline: network drops
    Offline --> Refreshing: online + expired session
    Offline --> Connecting: online + valid session
    Refreshing --> Blocked: refresh failure or timeout
    Connecting --> Blocked: refusal or timeout
    Blocked --> Refreshing: retry with expired session
    Blocked --> Connecting: retry with valid session
```

The pure reducer tags async completions with a generation, latches in-flight reconnects, and accepts only a connection matching the current online and valid session. The browser adapter injects delayed completions only for demonstration. The transport-only panel illustrates premature optimism; it is not a reference implementation.

The tests cover transitions, failure recovery, repeat requests, stale callbacks, offline expiry, reset, an invariant across generated event traces, and a built HTTP entry point. A real adapter still needs transport cancellation, bounded retry backoff, observability and server-side authorization.

MIT license.
