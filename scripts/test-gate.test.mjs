import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  evaluateGate,
  countTsErrors,
  idsMatch,
  loadKnownFailing,
  FAKE_FAIL_ID,
} from './test-gate-lib.mjs';
import { aloneRunSpawn, collectFailedIds } from './test-gate.mjs';

const listed = [
  { id: 'a.test.ts > suite > hard fail name', class: 'L', reason: 'floor' },
  { id: 'b.test.ts > suite > flake name', class: 'F', reason: 'flicker' },
];

describe('test-gate-lib', () => {
  it('unknown failure fails the gate', () => {
    const r = evaluateGate({
      failedIds: ['c.test.ts > x > new'],
      listed,
      typecheckErrorCount: 660,
    });
    assert.equal(r.ok, false);
    assert.ok(r.unexpectedFails.length >= 1);
  });

  it('listed hard fail only → pass', () => {
    const r = evaluateGate({
      failedIds: [listed[0].id],
      listed,
      typecheckErrorCount: 660,
    });
    assert.equal(r.ok, true);
  });

  it('listed hard fail now passing → fail and report drop', () => {
    const r = evaluateGate({
      failedIds: [],
      listed,
      typecheckErrorCount: 660,
    });
    assert.equal(r.ok, false);
    assert.ok(r.dropCandidates.some((d) => d.class !== 'F'));
  });

  it('typecheck above 660 → fail', () => {
    const r = evaluateGate({
      failedIds: [listed[0].id],
      listed,
      typecheckErrorCount: 661,
    });
    assert.equal(r.ok, false);
    assert.ok(r.reasons.some((x) => /typecheck/.test(x)));
  });

  it('listed flake that failed then passed on re-run → pass', () => {
    // CLI removes flake from failedIds after alone-pass re-run
    const r = evaluateGate({
      failedIds: [listed[0].id],
      listed,
      typecheckErrorCount: 660,
    });
    assert.equal(r.ok, true);
  });

  it('fake fail fails the gate', () => {
    const r = evaluateGate({
      failedIds: [listed[0].id],
      listed,
      typecheckErrorCount: 660,
      fakeFail: true,
    });
    assert.equal(r.ok, false);
    assert.ok(r.unexpectedFails.includes(FAKE_FAIL_ID));
  });

  it('countTsErrors counts error TS lines', () => {
    assert.equal(countTsErrors('error TS2304: x\nerror TS1234: y\nok'), 2);
  });

  it('idsMatch allows truncated 85-list titles', () => {
    assert.ok(idsMatch(
      'src/game/mainGameLane.test.ts > main game lane > fast-travels only to a visited place, adds a mountain turn, and stops inside the allowance',
      'src/game/mainGameLane.test.ts > main game lane > fast-travels only to a visited place, adds a mountain turn,',
    ));
  });

  it('loadKnownFailing parses array JSON', () => {
    const rows = loadKnownFailing(JSON.stringify(listed));
    assert.equal(rows.length, 2);
    assert.equal(rows[0].class, 'L');
  });

  it('collectFailedIds includes suite load failures with no assertions', () => {
    const failed = collectFailedIds({
      testResults: [
        {
          name: 'C:/repo/src/game/playtestOpen6RootCause.test.ts',
          status: 'failed',
          message: 'snapshot missing',
          assertionResults: [],
        },
      ],
    });
    assert.ok(failed.some((id) => id.includes('playtestOpen6RootCause.test.ts')));
  });

  it('alone re-run passes a title with spaces and a colon as one -t argument, without a shell', () => {
    const title = 'must-fail-first: Thornferry commits every legal spine exit';
    const { cmd, args, options } = aloneRunSpawn('src/game/q79SpinePad.test.ts', title);
    assert.equal(options.shell, undefined);
    const t = args.indexOf('-t');
    assert.ok(t > 0);
    assert.equal(args[t + 1], title);
    assert.equal(args.length, t + 2);
    // Spawn as the gate does and read back the argv the child received.
    const echo = spawnSync(cmd, ['-e', 'console.log(JSON.stringify(process.argv.slice(1)))', ...args.slice(1)], options);
    const received = JSON.parse(echo.stdout);
    assert.equal(received[received.indexOf('-t') + 1], title);
  });
});
