"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { testWorkUnit } = require("./test-work-unit-fixture");
const { collectRollout, collectRolloutFile, collectTelemetry, readRequestSamples } = require("./collect-telemetry");

const threadId = "11111111-1111-1111-1111-111111111111";
const otherThread = "22222222-2222-2222-2222-222222222222";
const turnA = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const turnB = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const timestamp = "2026-12-08T04:00:00.000Z";
const session = id => ({ type: "session_meta", payload: { id, source: "vscode", thread_source: "user" } });
const usage = { timestamp, type: "event_msg", payload: { type: "token_count", info: {
  last_token_usage: { input_tokens: 82 }, total_token_usage: { input_tokens: 49000 }, model_context_window: 100,
} } };
const records = (...entries) => Buffer.from(entries.map(entry => JSON.stringify(entry)).join("\n") + "\n");
const expectedContext = { context: { input_tokens: 82, window_tokens: 100, observed_at_ms: Date.parse(timestamp) } };
assert.throws(() => collectTelemetry("bad-thread", os.tmpdir()), /CODEX_THREAD_ID/);
assert.throws(() => collectTelemetry(threadId, path.join(os.tmpdir(), "missing-sc-codex-home")), /ENOENT|sessions directory/);
assert.deepEqual(collectRollout(records(session(threadId), usage), threadId), expectedContext);
assert.deepEqual(collectRollout(records(session(threadId), usage, { type: "compacted" }), threadId), {});
assert.deepEqual(collectRollout(records(session(threadId), { type: "event_msg", payload: { type: "context_compacted" } }, usage), threadId), expectedContext,
  "a valid usage observation after compaction restores the current context");
assert.deepEqual(collectRollout(records(session(threadId), { ...usage, payload: { ...usage.payload, info: { ...usage.payload.info, last_token_usage: { input_tokens: 170 } } } }), threadId), {});
assert.equal(collectRollout(records(session(threadId), session(otherThread), usage), threadId), undefined);
const child = { type: "session_meta", payload: { id: threadId, source: { subagent: {} }, thread_source: "subagent" } };
assert.equal(collectRollout(records(child, usage), threadId), undefined);
assert.deepEqual(collectRollout(Buffer.concat([records(session(threadId), usage), Buffer.from('{"timestamp":')]), threadId), expectedContext);

const largeFiller = Buffer.from(JSON.stringify({ type: "noop", value: "x".repeat(65400) }) + "\n");
const largeRollout = Buffer.concat([
  records(session(threadId)),
  ...Array.from({ length: 520 }, () => largeFiller),
  records(usage),
  Buffer.from('{"timestamp":'),
]);
assert.ok(largeRollout.length > 32 * 1024 * 1024, "the streaming fixture must exceed the old rollout size cap");
let readPosition = 0;
const originalReadSync = fs.readSync;
fs.readSync = (_handle, buffer, offset, length, position) => {
  const start = position ?? readPosition;
  const count = Math.min(length, largeRollout.length - start);
  if (count <= 0) return 0;
  largeRollout.copy(buffer, offset, start, start + count);
  readPosition = start + count;
  return count;
};
try {
  assert.deepEqual(collectRolloutFile(1, largeRollout.length, threadId), expectedContext,
    "streaming collection must preserve the latest context in a rollout larger than 32 MiB");
} finally {
  fs.readSync = originalReadSync;
}

const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync(":memory:");
try {
  db.exec("CREATE TABLE logs(id INTEGER PRIMARY KEY, ts INTEGER, ts_nanos INTEGER, level TEXT, target TEXT, module_path TEXT, thread_id TEXT, feedback_log_body TEXT)");
  const insert = db.prepare("INSERT INTO logs(ts,ts_nanos,level,target,module_path,thread_id,feedback_log_body) VALUES (?,?,?, ?,?,?,?)");
  const now = 4000000000;
  let tick = 0;
  const log = (kind, turn, offset = 0, thread = threadId) => {
    const event = kind === "complete"
      ? 'post sampling token usage turn_id=' + turn + ' total_usage_tokens=100 model_needs_follow_up=false'
      : 'stream disconnected - retrying the stream turn_id=' + turn + ' retries=1 max_retries=5';
    const body = 'turn{span=1 turn.id="' + turn + '"}: ' + event;
    const ms = now + offset;
    insert.run(Math.floor(ms / 1000), (ms % 1000) * 1000000, kind === "complete" ? "TRACE" : "WARN",
      kind === "complete" ? "codex_core::session::turn" : "codex_core::responses_retry",
      kind === "complete" ? "codex_core::session::turn" : "codex_core::responses_retry", thread, body);
  };
  const read = () => readRequestSamples(db, threadId, now + tick);
  for (const retryCount of [0, 3, 4, 7, 8, 10]) {
    db.exec("DELETE FROM logs");
    tick = 0;
    for (let index = 0; index < 10; index++) {
      if (index < retryCount) log("retry", turnA, tick++);
      log("complete", turnA, tick++);
    }
    const samples = read();
    assert.equal(samples.length, 10);
    assert.equal(samples.filter(sample => sample.retried).length, retryCount, retryCount + " retries must map one-to-one to their completed request");
  }

  db.exec("DELETE FROM logs");
  tick = 0;
  log("complete", turnA, tick++);
  log("retry", turnA, tick++);
  log("retry", turnA, tick++);
  log("complete", turnB, tick++);
  log("complete", turnA, tick++);
  log("complete", turnA, tick++);
  log("retry", turnB, tick++);
  log("complete", turnB, tick++);
  log("retry", turnA, tick++, otherThread);
  log("complete", turnA, tick++);
  assert.deepEqual(read().map(sample => sample.retried), [false, false, true, false, true, false],
    "multiple retry events count once and retry flags never bleed across turns");

  db.exec("DELETE FROM logs");
  tick = 0;
  for (let index = 0; index < 6; index++) log("complete", turnA, tick++);
  assert.equal(read().length, 6, "fewer than ten complete requests remain available as an unknown-state sample");

  db.exec("DELETE FROM logs");
  tick = 0;
  log("complete", turnA, -3600001);
  log("complete", turnA, -3600000);
  log("complete", turnA, 0);
  log("complete", turnA, 1);
  assert.deepEqual(read().map(sample => sample.observed_at_ms), [now - 3600000, now],
    "include each window boundary and exclude stale and future completions at millisecond precision");
  for(let index=0;index<12;index++)log("complete",turnA,index+2);
  tick=13;
  assert.deepEqual(read().map(sample => sample.observed_at_ms),Array.from({length:10},(_,index)=>now+index+4),
    "keep only the ten most recent completed requests");
} finally {
  db.close();
}

function checkViewResponses(root, primary, secondary) {
  const snapshot = {
    view_id: "sc-task-view:test", state: "planned",
    work_unit: testWorkUnit({ roles: [], telemetry: { final_disconnect_at_ms: Date.now() } }),
  };
  const cases = [
    [threadId, primary], [otherThread, secondary], [undefined, null],
    ["bad-thread", null], [turnA, null], [threadId, primary],
  ];
  const requests = cases.map(([id], index) => JSON.stringify({
    jsonrpc: "2.0", id: index, method: "tools/call",
    params: { name: "show_sc_task_view", _meta: { threadId: id }, arguments: { snapshot } },
  }));
  const run = spawnSync(process.execPath, [path.join(__dirname, "server.js")], {
    env: { ...process.env, CODEX_HOME: root, CODEX_THREAD_ID: otherThread },
    input: requests.join("\n") + "\n", encoding: "utf8", timeout: 10000,
  });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr);
  const replies = run.stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.equal(replies.length, cases.length);
  for (const [index, reply] of replies.entries()) {
    assert.equal(reply.id, index);
    assert.equal(reply.error, undefined);
    const { _meta, ...visible } = reply.result;
    assert.deepEqual(_meta, { "survey-corps/telemetry": cases[index][1] });
    assert.equal(visible.structuredContent.snapshot.view_id, snapshot.view_id);
    assert.doesNotMatch(JSON.stringify(visible), /telemetry|input_tokens|request_samples|final_disconnect_at_ms/);
    assert.ok(!JSON.stringify(reply).includes(threadId) && !JSON.stringify(reply).includes(otherThread));
  }
}

const telemetryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sc-telemetry-large-rollout-"));
try {
  const now = Date.now();
  const [year, month, day] = new Date(now).toISOString().slice(0, 10).split("-");
  const sessionDirectory = path.join(telemetryRoot, "sessions", year, month, day);
  fs.mkdirSync(sessionDirectory, { recursive: true });
  const recentUsage = { ...usage, timestamp: new Date(now).toISOString() };
  const rollout = Buffer.concat([
    records(session(threadId)),
    ...Array.from({ length: 520 }, () => largeFiller),
    records(recentUsage),
    Buffer.from('{"timestamp":'),
  ]);
  fs.writeFileSync(path.join(sessionDirectory, `rollout-large-${threadId}.jsonl`), rollout);

  const secondFile = path.join(sessionDirectory, `rollout-second-${otherThread}.jsonl`);
  const secondTime = new Date(now - 500).toISOString();
  const secondary = { context: { input_tokens: 82, window_tokens: 100, observed_at_ms: now - 500 } };
  fs.writeFileSync(secondFile, records(session(otherThread), { ...usage, timestamp: secondTime }));
  assert.deepEqual(collectTelemetry(otherThread, telemetryRoot), secondary, "missing SQLite must not hide context");
  fs.writeFileSync(path.join(sessionDirectory, `rollout-child-${turnA}.jsonl`),
    records({ ...child, payload: { ...child.payload, id: turnA } }, recentUsage));

  const database = new DatabaseSync(path.join(telemetryRoot, "logs_2.sqlite"));
  try {
    database.exec("CREATE TABLE logs(id INTEGER PRIMARY KEY, ts INTEGER, ts_nanos INTEGER, level TEXT, target TEXT, module_path TEXT, thread_id TEXT, feedback_log_body TEXT)");
    const turnId = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    const marker = `turn{span=1 turn.id=\"${turnId}\"}: post sampling token usage turn_id=${turnId} total_usage_tokens=100 model_needs_follow_up=false`;
    database.prepare("INSERT INTO logs(ts,ts_nanos,level,target,module_path,thread_id,feedback_log_body) VALUES (?,?,?,?,?,?,?)")
      .run(Math.floor(now / 1000), (now % 1000) * 1000000, "TRACE", "codex_core::session::turn", "codex_core::session::turn", threadId, marker);
  } finally {
    database.close();
  }

  const telemetry = collectTelemetry(threadId, telemetryRoot);
  assert.deepEqual(telemetry.context, {
    input_tokens: 82,
    window_tokens: 100,
    observed_at_ms: now,
  }, "large rollout collection must return a recent context observation");
  assert.deepEqual(telemetry.request_samples, [{ observed_at_ms: now, retried: false }],
    "large rollout collection must continue through to recent request samples");
  checkViewResponses(telemetryRoot, telemetry, secondary);
  for (const offset of [-3600001, 3600000]) {
    fs.appendFileSync(secondFile, records({ ...usage, timestamp: new Date(now + offset).toISOString() }));
    assert.deepEqual(collectTelemetry(otherThread, telemetryRoot), {}, "stale and future contexts are discarded");
  }
} finally {
  fs.rmSync(telemetryRoot, { recursive: true, force: true });
}
console.log("Request sampler isolates turn retries, aggregates one retry flag per completion, and keeps bounded window samples.");
