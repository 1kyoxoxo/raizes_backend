// Executa os cenários e as verificações Postman suportadas contra o manipulador local.
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { openDatabase, seed } from '../server/infrastructure/database.js';
import { createHandler } from '../server/api/http.js';

const collection = JSON.parse(readFileSync(new URL('./Raizes.postman_collection.json', import.meta.url)));
const variables = new Map(collection.variable.map(v => [v.key, v.value]));
const interpolate = value => value.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
  assert.ok(variables.has(key), 'Variável ausente: ' + key);
  return String(variables.get(key));
});
const db = openDatabase(':memory:');
let passed = 0, failed = 0;
try {
  seed(db);
  const handler = createHandler(db);
  for (const folder of collection.item) for (const item of folder.item) {
    try {
      const url = new URL(interpolate(item.request.url));
      const raw = item.request.body ? interpolate(item.request.body.raw) : '';
      const req = Readable.from(raw ? [raw] : []);
      req.method = item.request.method;
      req.url = url.pathname + url.search;
      req.headers = Object.fromEntries(
        (item.request.header ?? []).map(h => [h.key.toLowerCase(), interpolate(h.value)])
      );
      let code, data;
      await handler(req, { writeHead(status) { code = status; }, end(body) { data = body ? JSON.parse(body) : null; } });
      const pm = {
        response: { code, json: () => data, to: { have: { status: expected => assert.equal(code, expected) } } },
        collectionVariables: { set: (key, value) => variables.set(key, value) },
        test: (_, fn) => fn(),
        expect: value => ({ to: { equal: expected => assert.equal(value, expected),
          have: { all: { keys: (...keys) => keys.forEach(key => assert.ok(key in value)) } } } })
      };
      for (const event of item.event ?? []) if (event.listen === 'test')
        runInNewContext(event.script.exec.join('\n'), { pm }, { timeout: 1000 });
      console.log('OK ' + item.name);
      passed++;
    } catch (error) {
      console.error('FALHOU ' + item.name + ': ' + error.message);
      failed++;
    }
  }
} finally { db.close(); }
console.log(`${passed} cenários aprovados; ${failed} falhas.`);
if (failed) process.exitCode = 1;
