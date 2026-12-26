"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROLLOUT_READ_CHUNK_BYTES = 64 * 1024;
const MAX_ROLLOUT_LINE_BYTES = 8 * 1024 * 1024;
const MAX_DIRECTORY_ENTRIES = 8192;
const REQUEST_WINDOW_MS = 3600000;
const MAX_REQUEST_LOGS = 512;
const THREAD_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const DATE_SEGMENTS = [/^\d{4}$/, /^\d{2}$/, /^\d{2}$/];

function findRollout(sessionRoot, threadId) {
  const suffix = `-${threadId.toLowerCase()}.jsonl`;
  let remaining = MAX_DIRECTORY_ENTRIES;
  let match;
  function visit(directory, depth) {
    const handle = fs.opendirSync(directory);
    try {
      for (let entry; (entry = handle.readSync()); ) {
        if (--remaining < 0) return false;
        const name = entry.name;
        if (depth < DATE_SEGMENTS.length) {
          if (entry.isDirectory() && DATE_SEGMENTS[depth].test(name) && !visit(path.join(directory, name), depth + 1)) return false;
        } else if (entry.isFile() && name.startsWith("rollout-") && name.toLowerCase().endsWith(suffix)) {
          if (match) return false;
          match = path.join(directory, name);
        }
      }
      return true;
    } finally {
      handle.closeSync();
    }
  }
  return visit(sessionRoot, 0) ? match : undefined;
}

function usageObservation(record) {
  const info = record.payload.info;
  const input = info?.last_token_usage?.input_tokens;
  const window = info?.model_context_window;
  const observed = typeof record.timestamp === "string" ? Date.parse(record.timestamp) : NaN;
  if (!Number.isSafeInteger(input) || input < 0 || !Number.isSafeInteger(window) || window < 1 || input > window ||
      !Number.isSafeInteger(observed) || observed < 0) return undefined;
  return { input_tokens: input, window_tokens: window, observed_at_ms: observed };
}

function isMainRollout(record, threadId) {
  const meta = record.payload;
  return record.type === "session_meta" && typeof meta?.id === "string" &&
    meta.id.toLowerCase() === threadId.toLowerCase() && meta.thread_source === "user" &&
    typeof meta.source === "string" && meta.source !== "subagent";
}

function createRolloutCollector(threadId) {
  let headerSeen = false;
  let context;
  return {
    consume(line) {
      const text = line.toString("utf8").trim();
      if (!text) return;
      const record = JSON.parse(text);
      if (!headerSeen) {
        headerSeen = true;
        if (!isMainRollout(record, threadId)) return false;
        return;
      }
      if (record.type === "session_meta") return false;
      if (record.type === "compacted" || (record.type === "event_msg" && record.payload?.type === "context_compacted")) {
        context = undefined;
      } else if (record.type === "event_msg" && record.payload?.type === "token_count" && record.payload.info != null) {
        context = usageObservation(record);
      }
      return true;
    },
    result() {
      return headerSeen ? (context ? { context } : {}) : undefined;
    },
  };
}

function collectRollout(bytes, threadId) {
  // The writer may still be appending the final record, so only complete lines count.
  const collector = createRolloutCollector(threadId);
  for (let start = 0, end; (end = bytes.indexOf(10, start)) !== -1; start = end + 1) {
    if (end - start > MAX_ROLLOUT_LINE_BYTES || collector.consume(bytes.subarray(start, end)) === false) return undefined;
  }
  return collector.result();
}

function collectRolloutFile(handle, size, threadId) {
  const collector = createRolloutCollector(threadId);
  let pendingChunks = [];
  let pendingLength = 0;
  let offset = 0;
  while (offset < size) {
    const count = Math.min(ROLLOUT_READ_CHUNK_BYTES, size - offset);
    const chunk = Buffer.allocUnsafe(count);
    const read = fs.readSync(handle, chunk, 0, count, offset);
    if (read === 0) return undefined;
    offset += read;
    const data = chunk.subarray(0, read);
    let lineStart = 0;
    for (let lineEnd = data.indexOf(10, lineStart); lineEnd !== -1; lineEnd = data.indexOf(10, lineStart)) {
      const linePart = data.subarray(lineStart, lineEnd);
      const lineLength = pendingLength + linePart.length;
      if (lineLength > MAX_ROLLOUT_LINE_BYTES) return undefined;
      const line = pendingLength ? Buffer.concat([...pendingChunks, linePart], lineLength) : linePart;
      if (collector.consume(line) === false) return undefined;
      pendingChunks = [];
      pendingLength = 0;
      lineStart = lineEnd + 1;
    }
    const tail = data.subarray(lineStart);
    pendingLength += tail.length;
    if (pendingLength > MAX_ROLLOUT_LINE_BYTES) return undefined;
    if (tail.length) pendingChunks.push(tail);
  }
  return collector.result();
}

function readRequestSamples(database, threadId, now) {
  const cutoff = now - REQUEST_WINDOW_MS;
  // Copy only the lifecycle classification, exact turn ID and timestamp out of SQLite.
  const rows = database.prepare(`
      WITH candidates AS (
        SELECT id, ts, ts_nanos, ts * 1000 + CAST(ts_nanos / 1000000 AS INTEGER) AS observed_at_ms,
          substr(feedback_log_body, 1, 4096) AS marker,
          instr(substr(feedback_log_body, 1, 4096), ' turn.id=') AS span_offset,
          CASE target WHEN 'codex_core::session::turn' THEN '}: post sampling token usage '
            ELSE '}: stream disconnected ' END AS event_prefix,
          CASE target WHEN 'codex_core::session::turn' THEN 'completed' ELSE 'retry' END AS event_kind
        FROM logs
        WHERE thread_id = ? AND ts BETWEEN ? AND ?
          AND ts_nanos BETWEEN 0 AND 999999999 AND module_path = target
          AND ((target = 'codex_core::session::turn' AND level = 'TRACE')
            OR (target = 'codex_core::responses_retry' AND level = 'WARN'))
      ), events AS (
        SELECT *, substr(marker, instr(marker, event_prefix) + length(event_prefix) - 1) AS event_body
        FROM candidates
        WHERE observed_at_ms BETWEEN ? AND ? AND instr(marker, event_prefix) > span_offset
      ), lifecycle AS (
        SELECT *, instr(event_body, ' turn_id=') AS turn_offset,
          instr(event_body, ' sampling_error=') AS error_offset
        FROM events
        WHERE (event_kind = 'completed' AND instr(event_body, ' model_needs_follow_up=') > 0
            AND instr(event_body, ' total_usage_tokens=') > 0)
          OR (event_kind = 'retry' AND instr(event_body, ' retrying ') > 0
            AND instr(event_body, ' max_retries=') > 0 AND instr(event_body, ' retries=') > 0)
      )
      SELECT event_kind, observed_at_ms,
        CASE WHEN span_offset > 0
          AND turn_offset > 0 AND (error_offset = 0 OR turn_offset < error_offset)
          AND substr(event_body, turn_offset + 45, 1) = ' '
          AND (
            (substr(marker, span_offset + 9, 1) = '"' AND substr(marker, span_offset + 46, 1) = '"'
              AND substr(marker, span_offset + 10, 36) = substr(event_body, turn_offset + 9, 36))
            OR (substr(marker, span_offset + 45, 1) IN (' ', '}')
              AND substr(marker, span_offset + 9, 36) = substr(event_body, turn_offset + 9, 36))
          )
          THEN substr(event_body, turn_offset + 9, 36) END AS turn_id
      FROM lifecycle
      ORDER BY ts DESC, ts_nanos DESC, id DESC
      LIMIT ?
  `).all(threadId, Math.floor(cutoff / 1000), Math.floor(now / 1000), cutoff, now, MAX_REQUEST_LOGS + 1);
  // Truncated or unlinked lifecycle records cannot establish an unambiguous sample.
  if (rows.length > MAX_REQUEST_LOGS || rows.some(row => !THREAD_ID.test(row.turn_id))) throw new Error("Telemetry lifecycle records are truncated or unlinked");
  const retriedTurns = new Set();
  const samples = [];
  for (const { event_kind, observed_at_ms, turn_id } of rows.reverse()) {
    const turn = turn_id.toLowerCase();
    if (event_kind === "retry") retriedTurns.add(turn);
    else samples.push({ observed_at_ms, retried: retriedTurns.delete(turn) });
  }
  return samples.slice(-10);
}

function collectRequestSamples(codexHome, threadId, now) {
  const file = path.join(codexHome, "logs_2.sqlite");
  if (!fs.lstatSync(file).isFile()) throw new Error("Telemetry SQLite log is missing");
  const { DatabaseSync } = require("node:sqlite");
  const database = new DatabaseSync(file, { readOnly: true });
  try { return readRequestSamples(database, threadId, now); }
  finally { database.close(); }
}

function collectTelemetry(threadId, codexHome) {
  if (typeof threadId !== "string" || !THREAD_ID.test(threadId)) throw new TypeError("CODEX_THREAD_ID must be a valid thread UUID");
  if (typeof codexHome !== "string" || !path.isAbsolute(codexHome)) throw new TypeError("CODEX_HOME must be an absolute directory path");
  const codexRoot = fs.realpathSync(codexHome);
  const root = path.join(codexRoot, "sessions");
  if (!fs.lstatSync(root).isDirectory()) throw new Error("Codex sessions directory is missing");
  const file = findRollout(root, threadId);
  if (!file) throw new Error("Current main rollout was not found");
  const handle = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
  try {
    const stat = fs.fstatSync(handle), { size } = stat;
    if (!stat.isFile() || size === 0) throw new Error("Current main rollout is empty");
    const telemetry = collectRolloutFile(handle, size, threadId);
    if (telemetry === undefined) throw new Error("Current main rollout cannot be read as a complete main-session stream");
    const now = Date.now();
    const observed = telemetry.context?.observed_at_ms;
    if (observed < now - REQUEST_WINDOW_MS || observed > now) delete telemetry.context;
    // An unavailable request log must not discard a verified context observation.
    try {
      const samples = collectRequestSamples(codexRoot, threadId, now);
      if (samples.length) telemetry.request_samples = samples;
    } catch {
      // Leave request status unknown; never infer success from a missing log.
    }
    return telemetry;
  } finally {
    fs.closeSync(handle);
  }
}

function collectViewTelemetry(threadId) {
  // Only the host's per-call identity binds an update to a session, never the server's environment.
  if (typeof threadId !== "string" || !THREAD_ID.test(threadId)) return null;
  try {
    const codexHome = process.env.CODEX_HOME ?? path.join(os.homedir(), ".codex");
    const telemetry = collectTelemetry(threadId, codexHome);
    return Object.keys(telemetry).length ? telemetry : null;
  } catch {
    // No verified main session: clear the indicators without exposing local log contents or paths.
    return null;
  }
}

if (require.main === module) {
  const telemetry = collectTelemetry(process.env.CODEX_THREAD_ID, process.env.CODEX_HOME);
  process.stdout.write(`${JSON.stringify(telemetry)}\n`);
}

module.exports = { collectRollout, collectRolloutFile, collectTelemetry, collectViewTelemetry, readRequestSamples };
