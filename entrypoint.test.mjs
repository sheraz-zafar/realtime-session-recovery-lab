import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from './build.mjs';
import { createDemoServer } from './serve.mjs';

test('built demo serves entry point, stylesheet and executable module assets', async () => {
  const path = await mkdtemp(join(tmpdir(), 'recovery-lab-'));
  const root = pathToFileURL(path + sep);
  let server;
  try {
    await build(root);
    server = createDemoServer(root);
    await new Promise((resolve,reject) => server.listen(0,'127.0.0.1',resolve).once('error',reject));
    const base = 'http://127.0.0.1:' + server.address().port;
    const home = await fetch(base);
    assert.equal(home.status,200);
    const markup = await home.text();
    assert.match(markup, /<button id="race"/);
    assert.match(markup, /aria-live="polite"/);
    assert.match(markup, /src="\.\/demo.js"/);
    const client = await fetch(base+'/demo.js');
    assert.match(client.headers.get('content-type'), /javascript/);
    assert.match(await client.text(), /from '\.\/recovery\.js'/);
    const module = await import(new URL('recovery.js',root));
    assert.equal(module.isConnected(module.initialState),false);
    assert.equal((await fetch(base+'/style.css')).status,200);
    assert.equal((await fetch(base+'/missing')).status,404);
  } finally {
    if(server) await new Promise((resolve,reject) => server.close(e => e ? reject(e) : resolve()));
    await rm(path,{recursive:true,force:true});
  }
});

test('browser adapter displays the race, invalid session and recovered session without real traffic', async () => {
  const path = await mkdtemp(join(tmpdir(), 'recovery-ui-'));
  const root = pathToFileURL(path + sep);
  class Element {
    textContent = '';
    dataset = {};
    children = [];
    events = new Map();
    addEventListener(event, action) {this.events.set(event, action)}
    click() {if(!this.disabled) this.events.get('click')?.()}
    setAttribute() {}
    prepend(node) {this.children.unshift(node);node.remove=()=>{this.children = this.children.filter(e => e!==node)}}
    replaceChildren() {this.children=[]}
    get lastElementChild(){return this.children.at(-1)}
  }
  const ids = 'events status reason network naive epoch count fail timeout retry offline online start expire race reset'.split(' ');
  const dom = Object.fromEntries(ids.map(id => [id,new Element()]));
  const timers = [];
  const oldDocument=globalThis.document, oldWindow=globalThis.window;
  try{
    await build(root);
    globalThis.document={getElementById: id => dom[id],createElement:()=>new Element()};
    globalThis.window={setTimeout: callback => timers.push(callback)};
    await import(new URL('demo.js',root));
    dom.start.click();
    assert.equal(dom.status.textContent,'refreshing');
    timers.shift()();
    assert.equal(dom.naive.textContent,'Connected');
    assert.equal(dom.status.textContent,'connecting');
    assert.equal(dom.count.textContent,'0');
    timers.shift()();
    assert.equal(dom.status.textContent,'Connected');
    dom.race.click();
    assert.equal(dom.status.textContent,'refreshing');
    assert.equal(dom.count.textContent,'0');
    assert.equal(timers.length,1);
    assert.match(dom.events.children[0].textContent,/accepted.*ignored/);
    dom.offline.click();
    timers.shift()();
    assert.equal(dom.status.textContent,'offline');
    dom.online.click();
    timers.shift()();
    timers.shift()();
    assert.equal(dom.status.textContent,'Connected');
    assert.equal(dom.count.textContent,'1');
  } finally {
    if(oldDocument===undefined) delete globalThis.document; else globalThis.document=oldDocument;
    if(oldWindow===undefined) delete globalThis.window; else globalThis.window=oldWindow;
    await rm(path,{recursive:true,force:true});
  }
});
