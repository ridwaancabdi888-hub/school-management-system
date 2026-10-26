const test = require('node:test');
const assert = require('node:assert/strict');

const { createRunner } = require('../public/js/latest-request');

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

test('only the latest completed request is accepted', async () => {
  const runner = createRunner();
  const first = deferred();
  const second = deferred();

  const firstRun = runner.run(() => first.promise);
  const secondRun = runner.run(() => second.promise);
  second.resolve('new results');
  first.resolve('old results');

  assert.deepEqual(await secondRun, { accepted: true, value: 'new results' });
  assert.deepEqual(await firstRun, { accepted: false });
});

test('a stale request failure is ignored', async () => {
  const runner = createRunner();
  const first = deferred();
  const second = deferred();

  const firstRun = runner.run(() => first.promise);
  const secondRun = runner.run(() => second.promise);
  first.reject(new Error('stale network failure'));
  second.resolve('current results');

  assert.deepEqual(await firstRun, { accepted: false });
  assert.deepEqual(await secondRun, { accepted: true, value: 'current results' });
});

test('the latest request failure is still reported', async () => {
  const runner = createRunner();

  await assert.rejects(
    runner.run(async () => { throw new Error('current network failure'); }),
    /current network failure/
  );
});

test('invalidating a runner prevents an in-flight response from being accepted', async () => {
  const runner = createRunner();
  const request = deferred();
  const run = runner.run(() => request.promise);

  runner.invalidate();
  request.resolve('detached view');

  assert.deepEqual(await run, { accepted: false });
});
