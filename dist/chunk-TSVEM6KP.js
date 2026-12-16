import {
  linkShape,
  renameParameterTokens,
  scanParameters,
  shapeTables,
  tableName
} from "./chunk-4OGG2HHN.js";
import {
  BulkWriteError,
  LiveQueryClosed,
  LiveRegistrationError,
  StatementConflict,
  StatementDecodeError,
  StatementRequestError,
  StatementScopeError,
  StatementUnsupported,
  StatementWriteOutcomeError,
  TransactionOutcomeUnknown,
  UnsupportedCapability,
  WatchQueryClosed,
  assertBindingName,
  causedBy,
  changesOf,
  checkValues,
  classify,
  committedNote,
  countOf,
  decode,
  decodeOutcome,
  encode,
  firstFailure,
  isAuthenticationFailure,
  isClosedSession,
  isCollateralFailure,
  isDefiniteRejection,
  isUnsupported,
  make,
  makeRequestError
} from "./chunk-FS7E2H2C.js";
import {
  codecIssueText
} from "./chunk-FSN235F6.js";
import {
  AnalyzeError,
  closingOf,
  lex,
  statementsIn
} from "./chunk-RZEHGQLS.js";

// src/client/timing.ts
import { Context, Effect } from "effect";
var timingCollectors = Context.Reference("effect-surrealkit/TimingCollectors", { defaultValue: () => [] });
var timed = (effect) => Effect.gen(function* () {
  const outer = yield* timingCollectors;
  const timings = [];
  let active = timings;
  const append = (timing) => {
    active?.push(timing);
  };
  const value = yield* Effect.provideService(effect, timingCollectors, [
    ...outer,
    append
  ]).pipe(
    Effect.ensuring(
      Effect.sync(() => {
        active = void 0;
      })
    )
  );
  return [value, timings];
});

// src/client/internal/trace.ts
import { Clock as Clock2, Duration, Effect as Effect3, Metric } from "effect";

// src/client/internal/span.ts
import {
  Cause,
  Channel,
  Clock,
  Effect as Effect2,
  Exit,
  References,
  Scope,
  Stream,
  Tracer
} from "effect";
var spanExit = (exit) => {
  if (Exit.isSuccess(exit)) return Exit.void;
  if (Cause.hasInterruptsOnly(exit.cause)) return Exit.interrupt();
  if (Cause.hasDies(exit.cause)) return Exit.die("Defect");
  return Exit.fail("Failure");
};
var end = (span, exit, clock, timingEnabled) => Effect2.sync(() => {
  if (span.status._tag === "Ended") return;
  span.end(
    timingEnabled ? clock.currentTimeNanosUnsafe() : 0n,
    spanExit(exit)
  );
});
var start = (name2, options) => Effect2.gen(function* () {
  const span = yield* Effect2.makeSpan(name2, options);
  const clock = yield* Clock.Clock;
  const timingEnabled = yield* References.TracerTimingEnabled;
  return { span, clock, timingEnabled };
});
var withClientSpan = (name2, options) => (effect) => Effect2.acquireUseRelease(
  start(name2, options),
  ({ span }) => effect.pipe(Effect2.withParentSpan(span)),
  ({ span, clock, timingEnabled }, exit) => end(span, exit, clock, timingEnabled)
);
var withClientStreamSpan = (name2, options) => (stream2) => Stream.fromChannel(
  Channel.fromTransformBracket(
    Effect2.fnUntraced(function* (upstream, _scope, channelScope) {
      const { span, streamScope } = yield* Effect2.uninterruptible(
        Effect2.gen(function* () {
          const { span: span2, clock, timingEnabled } = yield* start(
            name2,
            options
          );
          const streamScope2 = yield* Scope.make("sequential");
          yield* Scope.addFinalizerExit(
            channelScope,
            (exit) => Scope.close(streamScope2, exit).pipe(
              Effect2.withParentSpan(span2),
              Effect2.ensuring(
                end(
                  span2,
                  exit,
                  clock,
                  timingEnabled
                )
              )
            )
          );
          return { span: span2, streamScope: streamScope2 };
        })
      );
      const channel = Stream.toChannel(stream2).pipe(
        Channel.provideService(Tracer.ParentSpan, span)
      );
      return yield* Channel.toTransform(channel)(
        upstream,
        streamScope
      );
    })
  )
);

// src/client/internal/trace.ts
var metrics = {
  runs: Metric.counter("effect_surrealkit_statement_runs", {
    description: "Statements run, by statement name and outcome",
    incremental: true
  }),
  duration: Metric.timer("effect_surrealkit_statement_duration", {
    description: "Time to run a statement, by statement name"
  }),
  retries: Metric.counter("effect_surrealkit_statement_retries", {
    description: "Requests sent again after a transaction conflict",
    incremental: true
  })
};
var { runs, duration: durations, retries } = metrics;
var traced = (name2, sql, sources, variant, rows, effect, group) => Effect3.gen(function* () {
  const started = yield* Clock2.currentTimeNanos;
  const record = (outcome) => Effect3.gen(function* () {
    const ended = yield* Clock2.currentTimeNanos;
    for (const [index, member] of (group?.names ?? [name2]).entries()) {
      yield* Metric.update(
        Metric.withAttributes(runs, {
          statement: member,
          outcome: outcome(index)
        }),
        1
      );
    }
    const statement = { statement: name2 };
    yield* Metric.update(
      Metric.withAttributes(durations, statement),
      Duration.nanos(ended - started)
    );
  });
  return yield* effect.pipe(
    Effect3.tap(
      (result) => rows && Array.isArray(result) ? Effect3.annotateCurrentSpan(
        "db.response.returned_rows",
        result.length
      ) : Effect3.void
    ),
    Effect3.tapError(
      (error) => Effect3.annotateCurrentSpan("error.type", error._tag)
    ),
    withClientSpan(name2, {
      kind: "client",
      attributes: {
        "db.system.name": "surrealdb",
        "db.operation.name": name2,
        // Static text: values travel as bindings and are not recorded.
        "db.query.text": sql,
        ...sources !== void 0 && sources.length > 0 && {
          "code.file.path": sources.join(", ")
        },
        // A family variant's declared key: never a binding value.
        ...variant !== void 0 && {
          "effect_surrealkit.statement.variant": variant
        }
      }
    }),
    Effect3.tap(
      (result) => record((index) => group?.outcome(result, index) ?? "success")
    ),
    Effect3.tapError((error) => record(() => error._tag)),
    Effect3.onInterrupt(() => record(() => "interrupted"))
  );
});
var encodeDuration = Metric.timer(
  "effect_surrealkit_statement_encode_duration"
);
var serverDuration = Metric.timer(
  "effect_surrealkit_statement_server_duration"
);
var decodeDuration = Metric.timer(
  "effect_surrealkit_statement_decode_duration"
);
var micros = (duration) => Duration.toMillis(duration) * 1e3;
var report = (timing) => Effect3.gen(function* () {
  const { name: name2, sends, encode: encode2, wait, server, decode: decode2 } = timing;
  yield* Effect3.annotateCurrentSpan({
    "effect_surrealkit.encode_us": micros(encode2),
    "effect_surrealkit.wait_us": micros(wait),
    ...server === void 0 ? {} : { "effect_surrealkit.server_us": micros(server) },
    "effect_surrealkit.decode_us": micros(decode2),
    "effect_surrealkit.sends": sends
  });
  const tags = { statement: name2 };
  if (sends > 1 && (timing.kind === "run" || timing.kind === "transaction" || timing.kind === "bulk")) {
    yield* Metric.update(
      Metric.withAttributes(retries, tags),
      sends - 1
    );
  }
  yield* Metric.update(
    Metric.withAttributes(encodeDuration, tags),
    encode2
  );
  yield* Metric.update(
    Metric.withAttributes(decodeDuration, tags),
    decode2
  );
  if (server !== void 0) {
    yield* Metric.update(
      Metric.withAttributes(serverDuration, tags),
      server
    );
  }
  if (sends > 0) {
    const collectors = yield* timingCollectors;
    for (const collect of collectors) collect(timing);
  }
});
var measure = (effect, save, onStart) => Effect3.uninterruptibleMask(
  (restore) => Effect3.gen(function* () {
    const start2 = yield* Clock2.currentTimeNanos;
    onStart?.();
    return yield* restore(effect).pipe(
      Effect3.ensuring(
        Effect3.gen(function* () {
          save(
            Duration.nanos(
              (yield* Clock2.currentTimeNanos) - start2
            )
          );
        })
      )
    );
  })
);
var startRecording = (kind, name2) => Effect3.gen(function* () {
  const start2 = yield* Clock2.currentTimeNanos;
  const statements = [];
  let sends = 0;
  let encode2 = Duration.zero;
  let wait = Duration.zero;
  let decode2 = Duration.zero;
  let parseNanos = 0n;
  let server;
  const recorder = {
    parsed: (nanos) => {
      parseNanos += nanos;
    },
    encode: (effect) => measure(effect, (elapsed) => {
      encode2 = Duration.sum(encode2, elapsed);
    }),
    wait: (effect, dispatched) => measure(effect, (elapsed) => {
      if (dispatched && !dispatched()) return;
      wait = elapsed;
      sends++;
    }),
    pull: (effect) => measure(
      effect,
      (elapsed) => {
        wait = Duration.sum(wait, elapsed);
      },
      () => {
        sends = 1;
      }
    ),
    decode: (effect) => measure(effect, (elapsed) => {
      decode2 = Duration.sum(decode2, elapsed);
    }),
    server: (statement, duration) => Effect3.sync(() => {
      statements.push(
        duration === void 0 ? { statement } : { statement, server: duration }
      );
      if (duration !== void 0) {
        server = server === void 0 ? duration : Duration.sum(server, duration);
      }
    }),
    rows: (statement, rows) => Effect3.sync(() => {
      const index = statements.length - 1;
      const part = statements[index];
      if (part?.statement === statement)
        statements[index] = { ...part, rows };
    })
  };
  const finish = Effect3.gen(function* () {
    const total = Duration.nanos(
      (yield* Clock2.currentTimeNanos) - start2
    );
    yield* report({
      kind,
      name: name2,
      sends,
      encode: encode2,
      wait,
      decode: parseNanos === 0n ? decode2 : Duration.sum(decode2, Duration.nanos(parseNanos)),
      total,
      statements: statements.slice(),
      ...server === void 0 ? {} : { server }
    });
  });
  return { recorder, finish };
});
var recording = (kind, name2, use) => Effect3.flatMap(
  startRecording(kind, name2),
  ({ recorder, finish }) => use(recorder).pipe(Effect3.ensuring(finish))
);
var recordingScoped = (kind, name2) => Effect3.acquireRelease(
  startRecording(kind, name2),
  ({ finish }) => finish
).pipe(Effect3.map(({ recorder }) => recorder));
var recordExecution = (request) => Effect3.gen(function* () {
  const collectors = yield* timingCollectors;
  if (collectors.length === 0) return yield* request;
  const start2 = yield* Clock2.currentTimeNanos;
  const result = yield* request;
  const total = Duration.nanos((yield* Clock2.currentTimeNanos) - start2);
  const name2 = "transaction.execute";
  for (const collect of collectors)
    collect({
      name: name2,
      kind: "interactive",
      sends: 1,
      total,
      wait: total,
      encode: Duration.zero,
      decode: Duration.zero,
      statements: [{ statement: name2 }]
    });
  return result;
}).pipe(
  withClientSpan("transaction.execute", {
    kind: "client",
    attributes: { "db.system.name": "surrealdb" }
  })
);

// src/client/watch-query.ts
import { Cause as Cause2, Deferred, Duration as Duration2, Effect as Effect6, Queue as Queue2, Stream as Stream3 } from "effect";

// src/client/live.ts
import { Effect as Effect5, Queue, Schema, Stream as Stream2 } from "effect";

// src/client/internal/join.ts
import { Effect as Effect4 } from "effect";

// src/client/internal/early-return.ts
var word = (token) => token?.kind === "word" ? token.value.toUpperCase() : "";
var punct = (token, value) => token?.kind === "punct" && token.value === value;
var localEnd = (tokens, start2, end2) => {
  for (let i = start2; i < end2; i++) {
    if (punct(tokens[i], ";") || punct(tokens[i], "}")) return i;
    if (punct(tokens[i], "(") || punct(tokens[i], "[") || punct(tokens[i], "{"))
      i = closingOf(tokens, i);
  }
  return end2;
};
var functionBody = (tokens, i) => {
  if (word(tokens[i]) === "FUNCTION" && punct(tokens[i + 1], "(")) {
    const body = closingOf(tokens, i + 1) + 1;
    if (punct(tokens[body], "{")) return body;
  }
  if (punct(tokens[i], "|") && punct(tokens[i + 1], "-") && punct(tokens[i + 2], ">")) {
    for (let j = i + 3; j < tokens.length; j++) {
      if (punct(tokens[j], "{")) return j;
      if (punct(tokens[j], ";") || punct(tokens[j], "}")) break;
    }
  }
  return void 0;
};
var queryScopes = /* @__PURE__ */ new Set([
  "DEFINE",
  "CREATE",
  "INSERT",
  "UPDATE",
  "UPSERT",
  "DELETE",
  "RELATE"
]);
var branchReturns = (tokens, first, end2) => {
  let start2 = first;
  while (punct(tokens[start2], "(")) start2++;
  if (word(tokens[start2]) === "RETURN") return true;
  if (queryScopes.has(word(tokens[first]))) return false;
  for (let i = start2; i < end2; i++) {
    const previous = tokens[i - 1];
    const body = functionBody(tokens, i);
    if (body !== void 0) {
      i = closingOf(tokens, body);
      continue;
    }
    if (i !== first && word(tokens[i]) === "LET" && tokens[i + 1]?.kind === "param") {
      i = localEnd(tokens, i + 2, end2);
      continue;
    }
    if (punct(tokens[i], "{") && punct(previous, "|")) {
      i = closingOf(tokens, i);
      continue;
    }
    if (word(tokens[i]) !== "RETURN" || punct(tokens[i + 1], ":")) continue;
    if (punct(previous, "{") || punct(previous, "[") || punct(previous, ";") || punct(previous, "(") || word(previous) === "THEN" || word(previous) === "ELSE")
      return true;
  }
  return false;
};
var earlyReturn = (sql, wrapped, followed) => {
  if (!/return/iu.test(sql)) return false;
  try {
    const { tokens } = lex(sql.replace(/[\r\u0085\u2028\u2029]/gu, "\n"));
    const statements = statementsIn(tokens, 0, tokens.length);
    return statements.some(
      ({ start: start2, first, end: end2 }, index) => (followed || index + 1 < statements.length) && (word(tokens[start2]) === "RETURN" ? wrapped : branchReturns(tokens, first, end2))
    );
  } catch (error) {
    if (error instanceof AnalyzeError) return true;
    throw error;
  }
};

// src/client/internal/join.ts
var planRenames = (statements) => Effect4.gen(function* () {
  const used = /* @__PURE__ */ new Set();
  const shared = /* @__PURE__ */ new Set();
  const scopes = statements.map(({ statement }) => {
    const names = /* @__PURE__ */ new Set([
      ...Object.keys(statement.params),
      ...statement.defines
    ]);
    for (const name2 of names) {
      if (used.has(name2)) shared.add(name2);
      used.add(name2);
    }
    return names;
  });
  const plans = /* @__PURE__ */ new Map();
  if (shared.size === 0) return plans;
  for (const binding of shared) {
    try {
      assertBindingName(binding);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      const owner = statements.find(
        ({ statement }) => Object.hasOwn(statement.params, binding) || statement.defines.includes(binding)
      );
      return yield* Effect4.fail(
        new StatementScopeError({
          statement: owner?.statement.name ?? "join",
          binding,
          message: `${error.message}; cannot rename a shared parameter`
        })
      );
    }
  }
  const scanned = [];
  for (const { statement } of statements) {
    const scan = scanParameters(statement.sql);
    if (scan === void 0) {
      return yield* Effect4.fail(
        new StatementScopeError({
          statement: statement.name,
          message: `cannot tokenize \`${statement.name}\` with certainty while renaming shared parameters`
        })
      );
    }
    const { tokens, recordNames } = scan;
    for (const token of tokens) used.add(token.value);
    for (const binding of recordNames) {
      if (shared.has(binding)) {
        return yield* Effect4.fail(
          new StatementScopeError({
            statement: statement.name,
            binding,
            message: `cannot rename shared parameter \`$${binding}\` inside a quoted record literal in \`${statement.name}\``
          })
        );
      }
      used.add(binding);
    }
    scanned.push({ statement, tokens });
  }
  for (const [index, { statement, tokens }] of scanned.entries()) {
    const names = /* @__PURE__ */ new Map();
    for (const name2 of scopes[index] ?? []) {
      if (!shared.has(name2)) continue;
      let alias = `${name2}__${index + 1}`;
      while (used.has(alias)) alias += "_";
      used.add(alias);
      names.set(name2, alias);
    }
    if (names.size !== 0) {
      plans.set(index, {
        sql: renameParameterTokens(statement.sql, tokens, names),
        names
      });
    }
  }
  return plans;
});
var requestPart = (statement, bindings, offset, slots, names) => ({
  statement,
  bindings,
  sent: Object.fromEntries(
    Object.keys(bindings).map((name2) => [name2, names?.get(name2) ?? name2])
  ),
  offset,
  slots
});
var joinWith = (statements, options) => Effect4.gen(function* () {
  if (options.refuseTransactional) {
    const own = statements.find(
      ({ statement }) => statement.transactional
    )?.statement;
    if (own !== void 0)
      return yield* Effect4.fail(
        new StatementScopeError({
          statement: own.name,
          message: `\`${own.name}\` writes its own BEGIN, COMMIT or CANCEL, so it cannot run inside a transaction; run it on its own`
        })
      );
  }
  const wrapped = options.wrap !== void 0;
  if (wrapped || options.mode === "atomic") {
    const unsafe = statements.find(
      ({ statement }, index) => earlyReturn(
        statement.sql,
        wrapped,
        !wrapped && index + 1 < statements.length
      )
    );
    if (unsafe !== void 0)
      return yield* Effect4.fail(
        new StatementScopeError({
          statement: unsafe.statement.name,
          message: "Cannot establish that RETURN leaves all later statements reachable in this transaction. Use a bare branch value instead."
        })
      );
  }
  const plans = yield* planRenames(statements);
  const bindings = /* @__PURE__ */ new Map();
  const sql = [];
  const parts = [];
  let offset = 0;
  for (const [
    index,
    { statement, bindings: encoded }
  ] of statements.entries()) {
    const planned = plans.get(index);
    const mine = yield* encoded;
    for (const [binding, value] of Object.entries(mine)) {
      const key = planned?.names.get(binding) ?? binding;
      if (options.mode === "atomic" && key === "__proto__") {
        return yield* Effect4.fail(
          new StatementScopeError({
            statement: statement.name,
            binding,
            message: `the SurrealDB SDK drops \`$${key}\` bound by \`${statement.name}\` when sending an atomic transaction; rename the binding`
          })
        );
      }
      bindings.set(key, value);
    }
    const wrap2 = options.wrap;
    const slots = statement.slots + (wrap2 === void 0 ? 0 : 2);
    parts.push(
      requestPart(statement, mine, offset, slots, planned?.names)
    );
    offset += slots;
    const text = planned?.sql ?? statement.sql;
    if (wrap2 === void 0) {
      sql.push(text);
    } else {
      sql.push(wrap2.before, text, wrap2.after);
    }
  }
  return {
    mode: options.mode,
    sql: sql.join("\n"),
    bindings: Object.fromEntries(bindings),
    parts
  };
});

// src/client/live.ts
var unsupported = (statement, cause) => new StatementUnsupported({
  feature: "live query",
  statement,
  message: "the connection cannot listen for live queries",
  ...cause !== void 0 && { cause }
});
var requestError = (statement, cause) => isUnsupported(cause) ? unsupported(statement, cause) : makeRequestError(statement, cause);
var closed = (statement, reason) => new LiveQueryClosed({
  statement,
  reason,
  message: {
    killed: `the engine killed live query \`${statement}\``,
    disconnected: `the connection for live query \`${statement}\` closed`,
    gap: `live query \`${statement}\` has a notification gap`,
    overflow: `live query \`${statement}\` overflowed`
  }[reason]
});
var liveIterator = (handle, onError) => Effect5.try({
  try: () => handle.messages[Symbol.asyncIterator](),
  catch: onError
});
var consumeFrames = (statement, iterator, consume, onError) => Effect5.forever(
  Effect5.gen(function* () {
    const frame = yield* Effect5.tryPromise({
      try: () => iterator.next(),
      catch: onError
    });
    if (frame.done)
      return yield* Effect5.fail(closed(statement, "disconnected"));
    const { action, id, value } = frame.value;
    if (action === "GAP")
      return yield* Effect5.fail(closed(statement, "gap"));
    if (action === "OVERFLOW")
      return yield* Effect5.fail(closed(statement, "overflow"));
    if (action === "KILLED")
      return yield* Effect5.fail(closed(statement, "killed"));
    yield* consume({ action, id, value });
  })
);
var consumeLive = (statement, handle, consume, onError) => liveIterator(handle, onError).pipe(
  Effect5.flatMap(
    (iterator) => consumeFrames(statement, iterator, consume, onError)
  )
);
var decodeField = (statement, field, codec, value) => Schema.decodeUnknownEffect(codec)(value, {
  onExcessProperty: "error"
}).pipe(
  Effect5.mapError(
    (error) => new StatementDecodeError({
      statement,
      slot: 1,
      committed: false,
      message: `live event ${field}: ${codecIssueText(error.issue, codec.ast)}`
    })
  )
);
var changes = (statement, handle) => Effect5.gen(function* () {
  const disconnected = () => closed(statement, "disconnected");
  const iterator = yield* liveIterator(handle, disconnected);
  const queue = yield* Queue.unbounded();
  yield* Effect5.addFinalizer(() => Queue.shutdown(queue));
  yield* Effect5.forkScoped(
    consumeFrames(
      statement,
      iterator,
      (frame) => Queue.offer(queue, frame),
      disconnected
    ).pipe(Effect5.catch((error) => Queue.fail(queue, error))),
    { startImmediately: true }
  );
  return Stream2.fromQueue(queue);
});
var register = (open, descriptor, input, connectionSignal) => {
  const { name: name2, sql } = descriptor;
  const operation = `live(${name2})`;
  return recording(
    "run",
    operation,
    (recorder) => Effect5.gen(function* () {
      const bindings = yield* Effect5.interruptible(
        recorder.encode(
          encode(descriptor, input).pipe(
            Effect5.tap(
              (encoded) => checkValues(encoded, () => name2, void 0)
            )
          )
        )
      );
      yield* recorder.server(name2, void 0);
      return yield* recorder.wait(
        Effect5.tryPromise({
          try: (signal) => open(
            {
              mode: "query",
              sql,
              bindings,
              parts: [
                requestPart(descriptor, bindings, 0, 1)
              ]
            },
            signal,
            connectionSignal
          ),
          catch: (cause) => requestError(name2, cause)
        })
      );
    })
  ).pipe(withClientSpan(operation, { kind: "client" }));
};
var acquireLive = (transport, statement, input, connectionSignal) => {
  const open = transport.live;
  const { name: name2, sql, params } = statement;
  if (open === void 0) return Effect5.fail(unsupported(name2));
  const descriptor = make({
    name: name2,
    sql,
    params,
    result: Schema.Unknown,
    writes: false
  });
  return Effect5.acquireRelease(
    register(open, descriptor, input, connectionSignal),
    (subscribed) => kill(name2, subscribed)
  );
};
var kill = (name2, handle) => {
  const operation = `kill(${name2})`;
  return recording(
    "run",
    operation,
    (recorder) => recorder.wait(Effect5.tryPromise(() => handle.kill())).pipe(
      Effect5.catch(
        () => Effect5.logWarning(
          "live query cleanup could not be confirmed"
        ).pipe(Effect5.annotateLogs({ statement: name2 }))
      )
    )
  ).pipe(withClientSpan(operation, { kind: "client" }));
};
var scoped = (transport) => (statement, ...args) => Effect5.gen(function* () {
  const { name: name2 } = statement;
  const input = args[0] ?? {};
  const handle = yield* acquireLive(transport, statement, input);
  const messages = yield* changes(name2, handle);
  return messages.pipe(
    Stream2.mapEffect(
      ({ action, id, value }) => Effect5.gen(function* () {
        const recordId = yield* decodeField(
          name2,
          "id",
          statement.id,
          id
        );
        const row = yield* decodeField(
          name2,
          "value",
          statement.row,
          value
        );
        return { action, id: recordId, value: row };
      })
    )
  );
});
var makeLive = (transport) => {
  const liveScoped = scoped(transport);
  return {
    liveScoped,
    live: (statement, ...args) => Stream2.unwrap(liveScoped(statement, ...args))
  };
};

// src/client/watch-query.ts
var bindLive = (statement, ...input) => ({ statement, input: input[0] ?? {} });
var closed2 = (statement, reason) => new WatchQueryClosed({
  statement,
  reason,
  message: {
    disconnected: "the observer connection closed",
    "session-closed": "the observer session closed",
    "identity-changed": "the observer session credentials or database selection changed",
    authentication: "the observer session authentication failed or was invalidated",
    "source-overflow": "a live source reported notification overflow",
    "source-gap": "a live source reported a notification gap"
  }[reason]
});
var intervalOf = (input) => {
  const interval = Duration2.fromInput(input);
  if (interval._tag === "None") return;
  const millis = Duration2.toMillis(interval.value);
  if (Number.isFinite(millis) && millis > 0) return interval.value;
};
var watchFailure = (name2, error) => {
  if (isAuthenticationFailure(error)) return closed2(name2, "authentication");
  if (isClosedSession(error)) return closed2(name2, "session-closed");
  if (error instanceof LiveQueryClosed && error.reason === "gap")
    return closed2(name2, "source-gap");
  if (error instanceof LiveQueryClosed && error.reason === "overflow" || causedBy(error, (cause) => cause.name === "LiveQueryOverflowError"))
    return closed2(name2, "source-overflow");
  return error;
};
var lossGrace = Duration2.seconds(5);
var lostWithConnection = (error) => error instanceof LiveQueryClosed && error.reason === "disconnected";
var sessionIsValid = (transport) => {
  const check = transport.isWatchSessionValid;
  if (check === void 0) return Effect6.succeed(true);
  return Effect6.promise(() => Promise.resolve(check()).catch(() => true));
};
var notificationFailure = (name2, cause) => {
  const error = watchFailure(name2, cause);
  return error instanceof WatchQueryClosed ? error : closed2(name2, "disconnected");
};
var newConnectionController = () => new globalThis.AbortController();
var maintain = (name2, transport, sources, interval, read, generation, publish, onFailure) => Effect6.scoped(
  Effect6.gen(function* () {
    const dirty = yield* Queue2.dropping(1);
    const failed = yield* Deferred.make();
    const markDirty = () => Queue2.offerUnsafe(dirty, void 0);
    const invalidate = Effect6.sync(() => {
      generation.revision++;
      markDirty();
    });
    yield* Effect6.forkScoped(
      Effect6.forever(
        Effect6.sleep(interval).pipe(
          Effect6.andThen(sessionIsValid(transport)),
          Effect6.andThen(
            (valid) => Effect6.sync(() => {
              if (valid) markDirty();
              else onFailure(closed2(name2, "session-closed"));
            })
          )
        )
      ),
      { startImmediately: true }
    );
    return yield* Effect6.raceFirst(
      Deferred.await(failed),
      Effect6.gen(function* () {
        const verify = transport.verifyWatchOwner;
        if (verify !== void 0) {
          const verified = yield* Effect6.tryPromise({
            try: verify,
            catch: (cause) => makeRequestError(name2, cause)
          });
          if (!verified)
            return yield* Effect6.fail(
              new StatementScopeError({
                statement: name2,
                message: "watchQuery requires the connection that owns the session"
              })
            );
        }
        for (const { statement, input } of sources) {
          const handle = yield* acquireLive(
            transport,
            statement,
            input,
            generation.connection.signal
          );
          yield* Effect6.forkScoped(
            consumeLive(
              statement.name,
              handle,
              () => invalidate,
              (cause) => notificationFailure(statement.name, cause)
            ).pipe(
              Effect6.catch(
                (error) => Deferred.fail(failed, error)
              )
            ),
            { startImmediately: true }
          );
        }
        yield* Queue2.poll(dirty);
        yield* Effect6.forever(
          Effect6.gen(function* () {
            if (!(yield* sessionIsValid(transport)))
              return yield* Effect6.fail(
                closed2(name2, "session-closed")
              );
            const revision = generation.revision;
            const value = yield* read;
            if (!(yield* sessionIsValid(transport)))
              return yield* Effect6.fail(
                closed2(name2, "session-closed")
              );
            if (revision === generation.revision)
              publish(value);
            yield* Queue2.take(dirty);
          })
        );
      })
    ).pipe(
      Effect6.mapError((error) => watchFailure(name2, error)),
      Effect6.tapError((error) => Effect6.sync(() => onFailure(error)))
    );
  })
);
var observer = (name2, transport, watch, sources, interval, read) => Effect6.gen(function* () {
  const output = yield* Queue2.sliding(1);
  const lifecycle = yield* Queue2.dropping(1);
  let generation;
  let supervised;
  let status;
  let currentPublished = false;
  let stale = false;
  let finished = false;
  const publishStale = () => {
    if (stale) return;
    stale = true;
    Queue2.offerUnsafe(output, { _tag: "Stale" });
  };
  const fail = (cause, wasConnected = false) => {
    if (finished) return;
    finished = true;
    if (currentPublished || wasConnected) publishStale();
    Queue2.failCauseUnsafe(output, cause);
  };
  const notify = (event) => {
    if (event === "reconnecting" || event === "disconnected" || event === "session-closed") {
      generation?.connection.abort();
      supervised?.connection.abort();
    }
    if (finished) return;
    if (event === status) return;
    status = event;
    if (event === "connected") {
      generation = {
        revision: 0,
        ended: Deferred.makeUnsafe(),
        connection: newConnectionController()
      };
    } else {
      const previous = generation;
      generation = void 0;
      if (previous !== void 0)
        Deferred.doneUnsafe(previous.ended, Effect6.void);
      if (event === "reconnecting") publishStale();
      else
        fail(
          Cause2.fail(closed2(name2, event)),
          previous !== void 0
        );
    }
    Queue2.offerUnsafe(lifecycle, void 0);
  };
  yield* Effect6.acquireRelease(
    Effect6.try({
      try: () => watch(notify),
      catch: () => closed2(name2, "disconnected")
    }),
    (stop) => Effect6.sync(stop)
  );
  yield* Effect6.forkScoped(
    Effect6.forever(
      Effect6.gen(function* () {
        const active = generation;
        if (active === void 0)
          return yield* Queue2.take(lifecycle);
        supervised = active;
        let lost = false;
        yield* Effect6.raceFirst(
          Deferred.await(active.ended),
          maintain(
            name2,
            transport,
            sources,
            interval,
            read,
            active,
            (value) => {
              if (generation !== active || finished) return;
              currentPublished = true;
              stale = false;
              Queue2.offerUnsafe(output, {
                _tag: "Current",
                value,
                generation: active,
                revision: active.revision
              });
            },
            (error) => {
              if (generation !== active) return;
              if (error instanceof WatchQueryClosed && error.reason === "session-closed")
                notify("session-closed");
              else if (lostWithConnection(error)) lost = true;
              else fail(Cause2.fail(error));
            }
          )
        ).pipe(
          Effect6.ensuring(
            Effect6.sync(() => {
              supervised = void 0;
            })
          ),
          Effect6.catchCause(
            (cause) => generation !== active ? Effect6.void : !lost ? Effect6.failCause(cause) : (
              // A source can end before the connection reports its drop. A
              // drop ends the generation (Stale, then a fresh one); without
              // one in time, the loss is final.
              Effect6.raceFirst(
                Deferred.await(active.ended),
                Effect6.sleep(
                  Duration2.min(
                    interval,
                    lossGrace
                  )
                )
              ).pipe(
                Effect6.andThen(
                  Effect6.suspend(
                    () => generation === active ? Effect6.failCause(
                      cause
                    ) : Effect6.void
                  )
                )
              )
            )
          )
        );
      })
    ).pipe(
      Effect6.catchCause((cause) => Effect6.sync(() => fail(cause)))
    ),
    { startImmediately: true }
  );
  const emit = (state) => Effect6.suspend(() => {
    if (state._tag === "Stale") return Effect6.succeed(state);
    const next = Queue2.take(output).pipe(Effect6.flatMap(emit));
    const current = () => state.generation === generation && state.revision === generation.revision && !finished;
    if (!current()) return next;
    return Effect6.flatMap(sessionIsValid(transport), (valid) => {
      if (!valid) notify("session-closed");
      else if (current())
        return Effect6.succeed({
          _tag: "Current",
          value: state.value
        });
      return next;
    });
  });
  const states = Stream3.fromEffectRepeat(
    Queue2.take(output).pipe(Effect6.flatMap(emit))
  );
  return Stream3.concat(
    Stream3.succeed({ _tag: "Loading" }),
    states
  );
});
var makeWatchQuery = (transport, run2) => (statement, options, ...input) => Stream3.unwrap(
  Effect6.gen(function* () {
    const { name: name2, writes } = statement;
    const scopeError2 = (message) => new StatementScopeError({ statement: name2, message });
    if (writes !== false)
      return yield* Effect6.fail(
        scopeError2(
          "watchQuery requires a statement declared with writes: false"
        )
      );
    if (options.sources.length === 0)
      return yield* Effect6.fail(
        scopeError2(
          "watchQuery requires at least one live source"
        )
      );
    const interval = intervalOf(
      options.reconcileEvery ?? "30 seconds"
    );
    if (interval === void 0)
      return yield* Effect6.fail(
        scopeError2(
          "watchQuery reconcileEvery must be positive and finite"
        )
      );
    const watch = transport.watch;
    if (watch === void 0 || transport.live === void 0)
      return yield* Effect6.fail(
        new StatementUnsupported({
          feature: "live query",
          statement: name2,
          message: "watchQuery requires live queries and connection lifecycle events"
        })
      );
    return yield* observer(
      name2,
      transport,
      watch,
      options.sources,
      interval,
      run2(statement, ...input)
    );
  })
);

// src/client/client.ts
import {
  Context as Context3,
  Effect as Effect12,
  Layer,
  Stream as Stream8
} from "effect";

// src/client/bulk.ts
import {
  Cause as Cause4,
  Duration as Duration5,
  Effect as Effect9,
  Exit as Exit4,
  Pull,
  Stream as Stream6
} from "effect";
import {
  BoundQuery as BoundQuery2,
  deliveryOf,
  HttpQueryBudget,
  isSurrealError
} from "surrealdb";

// src/client/interactive.ts
import { Context as Context2, Duration as Duration3, Effect as Effect7, Exit as Exit2, Stream as Stream4 } from "effect";
import {
  Capability,
  inTransactionScope,
  isTransactionHandle,
  Surreal
} from "surrealdb";
var name = "withTransaction";
var commitDeadline = "30 seconds";
var activeTransaction = Context2.Reference(
  "effect-surrealkit/activeTransaction",
  { defaultValue: () => false }
);
var scopeError = (operation) => new StatementScopeError({
  statement: operation,
  message: `${operation} cannot run inside an interactive transaction`
});
var unsupported2 = (cause) => new StatementUnsupported({
  feature: "interactive transaction",
  message: "the connection does not support interactive transactions",
  ...cause !== void 0 && { cause }
});
var requestError2 = (cause) => makeRequestError(name, cause);
var commitUnknown = (cause) => new TransactionOutcomeUnknown({
  message: "The transaction commit was not acknowledged. Read back the data before retrying.",
  cause
});
var commitError = (cause) => {
  const classified = classify(name, [], cause);
  if (classified instanceof StatementConflict) return classified;
  if (isDefiniteRejection(cause)) return requestError2(cause);
  return commitUnknown(cause);
};
var recordControl = (operation, request) => {
  const span = `${name}.${operation}`;
  return recording(
    "interactive",
    span,
    (recorder) => recorder.wait(request)
  ).pipe(
    withClientSpan(span, {
      kind: "client",
      attributes: {
        "db.system.name": "surrealdb",
        "db.operation.name": operation
      }
    })
  );
};
var commit = (handle) => recordControl(
  "commit",
  Effect7.interruptible(
    Effect7.tryPromise({
      try: () => handle.commit(),
      catch: commitError
    })
  ).pipe(
    Effect7.timeoutOrElse({
      duration: commitDeadline,
      orElse: () => Effect7.fail(
        commitUnknown(
          new Error(
            `No acknowledgement within ${commitDeadline}`
          )
        )
      )
    })
  )
);
var cancel = (handle) => recordControl(
  "cancel",
  Effect7.tryPromise({
    try: () => handle.cancel(),
    catch: (cause) => cause
  })
).pipe(
  Effect7.catch(
    () => Effect7.annotateCurrentSpan("effect_surrealkit.cancel_failed", true)
  )
);
var serverTime = (answers) => {
  let total;
  for (const { server } of answers) {
    if (server !== void 0)
      total = total === void 0 ? server : Duration3.sum(total, server);
  }
  return total;
};
var execute = (send, conflicts, requestName, statements, options) => recording(
  "interactive",
  requestName,
  (recorder) => Effect7.gen(function* () {
    if (statements.length === 0) return [];
    const request = yield* recorder.encode(
      Effect7.gen(function* () {
        const request2 = yield* joinWith(
          statements.map(({ statement, input }) => ({
            statement,
            bindings: Effect7.suspend(
              () => encode(statement, input)
            )
          })),
          { mode: "query", refuseTransactional: true }
        );
        for (const part of request2.parts) {
          yield* checkValues(
            part.bindings,
            () => part.statement.name,
            options
          );
        }
        return request2;
      })
    );
    const failureOf2 = (cause) => {
      if (cause instanceof StatementScopeError) return cause;
      const error = classify(
        requestName,
        statements.map(({ statement }) => statement),
        cause
      );
      if (error instanceof StatementConflict) conflicts?.add(error);
      return error;
    };
    const answers = yield* recorder.wait(
      Effect7.tryPromise({
        try: (signal) => send(request, signal),
        catch: failureOf2
      })
    );
    const recordServer = ({ offset, slots, statement }) => recorder.server(
      statement.name,
      serverTime(answers.slice(offset, offset + slots))
    );
    const failure = firstFailure(answers);
    if (failure !== void 0) {
      yield* Effect7.forEach(request.parts, recordServer, {
        discard: true
      });
      return yield* Effect7.fail(failureOf2(failure.error));
    }
    return yield* recorder.decode(
      Effect7.gen(function* () {
        const values = yield* countOf(
          requestName,
          answers.map(
            (slot) => slot.ok ? slot.value : void 0
          ),
          request.parts.reduce(
            (total, part) => total + part.slots,
            0
          ),
          "none"
        );
        const decoded = [];
        for (const part of request.parts) {
          const { statement, offset } = part;
          yield* recordServer(part);
          const value = yield* decode(
            statement,
            values,
            offset,
            "none"
          );
          if (Array.isArray(value))
            yield* recorder.rows(statement.name, value.length);
          decoded.push(value);
        }
        return decoded;
      })
    );
  })
).pipe(withClientSpan(requestName, { kind: "client" }));
var transactionClient = (send, conflicts) => ({
  run: (statement, ...args) => {
    const input = args[0] ?? {};
    const bound2 = { statement, input };
    return execute(send, conflicts, statement.name, [bound2], args[1]).pipe(
      Effect7.map(([value]) => value)
    );
  },
  transaction: (given, options) => {
    const statements = given;
    const labels = statements.map(({ statement }) => statement.name).join(", ");
    return execute(
      send,
      conflicts,
      `transaction(${labels})`,
      statements,
      options
    );
  },
  bulk: makeBulk({ transaction: { send }, conflicts })
});
var beginTransaction = (begin) => recordControl(
  "begin",
  Effect7.tryPromise({
    try: (signal) => begin(signal),
    catch: (cause) => isUnsupported(cause) ? unsupported2(cause) : requestError2(cause)
  })
);
var attempt = (begin, body, conflicts) => Effect7.uninterruptibleMask(
  (restore) => Effect7.gen(function* () {
    const handle = yield* beginTransaction(begin);
    let open = true;
    const send = (request, signal) => open ? handle.send(request, signal) : Promise.reject(
      new StatementScopeError({
        statement: request.parts[0]?.statement.name ?? name,
        message: "the interactive transaction has already ended"
      })
    );
    const tx = transactionClient(send, conflicts);
    const result = yield* Effect7.exit(
      restore(
        Effect7.suspend(() => body(tx)).pipe(
          Effect7.provideService(activeTransaction, true)
        )
      )
    );
    open = false;
    if (Exit2.isFailure(result)) {
      yield* cancel(handle);
      return yield* Effect7.failCause(result.cause);
    }
    yield* commit(handle).pipe(
      Effect7.tapError((error) => {
        if (error instanceof StatementConflict)
          conflicts?.add(error);
        return error instanceof TransactionOutcomeUnknown ? Effect7.void : cancel(handle);
      })
    );
    return result.value;
  })
);
var makeWithTransaction = (transport) => (body, options) => Effect7.gen(function* () {
  if ((yield* activeTransaction) || (yield* inTransactionScope))
    return yield* Effect7.fail(scopeError(name));
  const begin = transport.begin;
  if (begin === void 0) return yield* Effect7.fail(unsupported2());
  const retry = options?.retry;
  if (retry === void 0) return yield* attempt(begin, body);
  let conflicts;
  const run2 = Effect7.suspend(() => {
    conflicts = /* @__PURE__ */ new WeakSet();
    return attempt(begin, body, conflicts);
  });
  return yield* Effect7.retry(run2, {
    schedule: retry,
    while: (error) => error instanceof StatementConflict && conflicts.has(error)
  });
}).pipe(
  withClientSpan(name, {
    kind: "client",
    attributes: { "db.system.name": "surrealdb" }
  })
);
var contextClient = (tx) => ({
  run: tx.run,
  transaction: tx.transaction,
  // The scoped sender always uses the existing transaction and its retry
  // policy. Preserve the caller's hook methods and their receiver.
  bulk: tx.bulk,
  pipeline: () => Effect7.fail(scopeError("pipeline")),
  withTransaction: () => Effect7.fail(scopeError(name)),
  stream: () => Stream4.fail(scopeError("stream")),
  live: () => Stream4.fail(scopeError("live")),
  liveScoped: () => Effect7.fail(scopeError("liveScoped")),
  watchQuery: () => Stream4.fail(scopeError("watchQuery"))
});
var withTransactionContext = (client, effect, options) => client.withTransaction(
  (tx) => Effect7.provideService(effect, SurrealClient, contextClient(tx)),
  options
);
var runOnTransaction = (tx, statement, ...args) => Effect7.gen(function* () {
  if (!isTransactionHandle(tx))
    return yield* Effect7.fail(
      new StatementScopeError({
        statement: "transaction.execute",
        message: "runOnTransaction requires the Effect transaction handle issued by the SDK."
      })
    );
  return yield* recordExecution(tx.execute(statement, ...args));
});
var scopedExecutor = (tx) => (statement, ...args) => recordExecution(tx.execute(statement, ...args));
var withScopedTransaction = (body, options) => Effect7.gen(function* () {
  if ((yield* activeTransaction) || (yield* inTransactionScope))
    return yield* Effect7.fail(scopeError("withScopedTransaction"));
  if ((yield* Effect7.serviceOption(Capability.Transactions))._tag === "None")
    return yield* Effect7.fail(unsupported2());
  const db = yield* Surreal;
  return yield* db.withTransaction(
    (tx) => body(Object.freeze({ execute: scopedExecutor(tx) })),
    options
  );
}).pipe(
  withClientSpan("withScopedTransaction", {
    kind: "client",
    attributes: { "db.system.name": "surrealdb" }
  })
);

// src/client/internal/transport.ts
import {
  Cause as Cause3,
  Deferred as Deferred2,
  Duration as Duration4,
  Effect as Effect8,
  Exit as Exit3,
  Fiber,
  Option,
  Scope as Scope2,
  Stream as Stream5
} from "effect";
import {
  BoundQuery,
  Capability as Capability2,
  LiveQueryId,
  Surreal as Surreal2,
  Duration as SurrealDuration,
  Uuid
} from "surrealdb";
var promiseRunner = (db) => (effect, signal) => Promise.resolve(
  db.runEffect(effect, signal === void 0 ? void 0 : { signal })
);
var contextRunner = (context) => (effect, signal) => Effect8.runPromiseExitWith(context)(
  effect,
  signal === void 0 ? void 0 : { signal }
).then((exit) => {
  if (Exit3.isSuccess(exit)) return exit.value;
  throw Cause3.squash(exit.cause);
});
var sdkDuration = (value) => {
  const [seconds = 0n, nanos = 0n] = value.toCompact();
  return Duration4.nanos(seconds * 1000000000n + nanos);
};
var answerSlots = (answers) => answers.map((answer) => {
  const timing = answer.stats === void 0 ? {} : { server: sdkDuration(answer.stats.duration) };
  return answer.ok ? { ok: true, value: answer.value, ...timing } : { ok: false, error: answer.error, ...timing };
});
var bound = (request) => new BoundQuery(request.sql, { ...request.bindings });
var newController = () => new globalThis.AbortController();
var Cancelled = class {
  _tag = "Cancelled";
};
var sdkTransport = (source) => {
  const run2 = typeof source === "function" ? source : promiseRunner(source);
  const requests = /* @__PURE__ */ new WeakMap();
  const boundOf = (request) => {
    let query = requests.get(request);
    if (query === void 0) {
      query = bound(request);
      requests.set(request, query);
    }
    return query;
  };
  const collectAtomic = (request, signal) => {
    const once = boundOf(request);
    return run2(
      Effect8.flatMap(
        Effect8.service(Surreal2),
        (db) => db.transaction([once])
      ),
      signal
    );
  };
  const answers = (request, signal) => {
    const once = boundOf(request);
    return run2(
      Effect8.flatMap(
        Effect8.service(Surreal2),
        (db) => db.queryAnswers(once)
      ),
      signal
    );
  };
  const collect = (request, signal) => {
    const once = boundOf(request);
    return run2(
      Effect8.flatMap(Effect8.service(Surreal2), (db) => db.query(once)),
      signal
    );
  };
  return {
    watch: (notify) => {
      const controller = newController();
      const events = Effect8.flatMap(
        Effect8.service(Surreal2),
        (db) => Stream5.runForEach(
          Stream5.mergeAll(
            [
              Stream5.map(
                Stream5.filter(
                  db.status.changes,
                  (status) => status !== "connecting"
                ),
                (status) => status === "connected" ? "connected" : status === "reconnecting" ? "reconnecting" : "disconnected"
              ),
              Stream5.map(
                Stream5.drop(db.using.changes, 1),
                () => "identity-changed"
              ),
              Stream5.map(
                Stream5.drop(db.tokens.changes, 1),
                (tokens) => tokens === void 0 ? "authentication" : "identity-changed"
              )
            ],
            { concurrency: "unbounded" }
          ),
          (event) => Effect8.sync(() => notify(event))
        )
      );
      run2(events, controller.signal).then(
        () => notify("session-closed"),
        () => {
          if (!controller.signal.aborted) notify("disconnected");
        }
      );
      return () => controller.abort();
    },
    // The session's own flag: a closed session refuses its calls and
    // publishes nothing. A client that cannot run the check any more
    // answers open, and the read that follows fails as it is.
    isWatchSessionValid: () => run2(
      Effect8.flatMap(Effect8.service(Surreal2), (db) => db.closed),
      void 0
    ).then(
      (closed3) => !closed3,
      () => true
    ),
    collect: (request, signal) => request.mode === "atomic" ? collectAtomic(request, signal) : collect(request, signal),
    send: async (request, signal) => {
      if (request.mode === "atomic") {
        const values = await collectAtomic(request, signal);
        return values.map((value) => ({ ok: true, value }));
      }
      return answerSlots(await answers(request, signal));
    },
    begin: async (signal) => {
      signal.throwIfAborted();
      let resolveOpened;
      let rejectOpened;
      const openedPromise = new Promise((resolve, reject) => {
        resolveOpened = resolve;
        rejectOpened = reject;
      });
      const opened = {
        promise: openedPromise,
        resolve: resolveOpened,
        reject: rejectOpened
      };
      const end2 = Deferred2.makeUnsafe();
      const outcome = run2(
        Effect8.flatMap(
          Effect8.service(Surreal2),
          (db) => Effect8.flatMap(
            Effect8.serviceOption(Capability2.Transactions),
            (capability) => Option.isNone(capability) ? Effect8.die(
              new UnsupportedCapability(
                "transactions"
              )
            ) : db.withTransaction(
              (tx2) => Effect8.gen(function* () {
                const context2 = yield* Effect8.context();
                opened.resolve({
                  context: context2,
                  tx: tx2
                });
                const how = yield* Deferred2.await(end2);
                if (how === "cancel")
                  return yield* Effect8.fail(
                    new Cancelled()
                  );
              })
            ).pipe(
              Effect8.provideService(
                Capability2.Transactions,
                capability.value
              )
            )
          )
        ),
        void 0
      );
      void outcome.catch((error) => opened.reject(error));
      const { context, tx } = await opened.promise;
      const finish = async (how) => {
        Deferred2.doneUnsafe(end2, Exit3.succeed(how));
        try {
          await outcome;
        } catch (error) {
          if (!(error instanceof Cancelled)) throw error;
        }
      };
      return {
        send: async (request, signal2) => answerSlots(
          await Effect8.runPromiseWith(context)(
            tx.queryAnswers(bound(request)),
            { signal: signal2 }
          )
        ),
        commit: () => finish("commit"),
        cancel: () => finish("cancel")
      };
    },
    live: async (request, signal, connectionSignal) => {
      signal.throwIfAborted();
      const ids = await collect(
        { ...request, mode: "query" },
        connectionSignal
      );
      const [id] = ids;
      if (ids.length !== 1 || !(id instanceof Uuid))
        throw new LiveRegistrationError("missing-id");
      const scope = Scope2.makeUnsafe();
      const killById = () => run2(
        Effect8.flatMap(
          Effect8.service(Surreal2),
          (db) => db.query(new BoundQuery("KILL $id;", { id }))
        ),
        connectionSignal
      ).then(() => void 0);
      try {
        const handle = await run2(
          Effect8.flatMap(
            Effect8.service(Surreal2),
            (db) => Effect8.flatMap(
              Effect8.serviceOption(Capability2.Live),
              (capability) => Option.isNone(capability) ? Effect8.die(
                new UnsupportedCapability("live")
              ) : db.liveOf(LiveQueryId(id.toString())).pipe(
                Effect8.provideService(
                  Capability2.Live,
                  capability.value
                ),
                Scope2.provide(scope)
              )
            )
          ),
          connectionSignal
        );
        signal.throwIfAborted();
        const queue = [];
        let wake;
        let done = false;
        const reader = Effect8.runFork(
          Stream5.runForEach(
            handle.events,
            (event) => Effect8.sync(() => {
              if (event.action === "GAP") {
                queue.push({ action: "GAP" });
              } else
                queue.push({
                  action: event.action,
                  id: event.id,
                  value: event.value
                });
              wake?.();
            })
          ).pipe(
            // Surface overflow after events the SDK already delivered.
            // A reader must not infer continuity from a normal end.
            Effect8.onExit(
              (exit) => Effect8.sync(() => {
                const failure = Exit3.isFailure(exit) ? Cause3.findErrorOption(exit.cause) : Option.none();
                if (Option.isSome(failure) && failure.value.reason === "overflow") {
                  queue.push({ action: "OVERFLOW" });
                } else if (Exit3.isSuccess(exit) || Option.isSome(failure) && failure.value.reason === "killed")
                  queue.push({ action: "KILLED" });
                done = true;
                wake?.();
              })
            )
          )
        );
        let killed;
        const kill2 = () => {
          killed ??= Effect8.runPromise(
            Effect8.andThen(
              Fiber.interrupt(reader),
              Scope2.close(scope, Exit3.void)
            )
          );
          return killed;
        };
        return {
          messages: (async function* () {
            for (; ; ) {
              const next = queue.shift();
              if (next !== void 0) {
                yield next;
                if (next.action === "KILLED") return;
                continue;
              }
              if (done) return;
              await new Promise((resolve) => {
                wake = resolve;
              });
              wake = void 0;
            }
          })(),
          kill: kill2
        };
      } catch (error) {
        await Effect8.runPromise(Scope2.close(scope, Exit3.void));
        if (connectionSignal?.aborted) throw error;
        await killById().catch(() => {
          throw new LiveRegistrationError(
            "cleanup-unconfirmed",
            error
          );
        });
        throw error;
      }
    },
    stream: async function* (request, signal, batchRows = false) {
      const part = request.parts[0];
      const valueSlot = part === void 0 ? -1 : part.offset + part.statement.valueSlot - 1;
      const queue = [];
      const held = /* @__PURE__ */ new Map();
      let wake;
      let resume;
      let received = false;
      let ended;
      let buffered = false;
      const timingOf = (time) => {
        if (time === void 0) return {};
        try {
          return { server: sdkDuration(new SurrealDuration(time)) };
        } catch {
          return {};
        }
      };
      const framesOf = (chunk) => {
        const slot = chunk.statement;
        switch (chunk.kind) {
          case "rows":
            if (slot === valueSlot)
              return [{ kind: "rows", slot, values: chunk.rows }];
            held.set(slot, [
              ...held.get(slot) ?? [],
              ...chunk.rows
            ]);
            return [];
          case "single": {
            const done = {
              kind: "done",
              slot,
              ...timingOf(chunk.time)
            };
            if (slot === valueSlot && Array.isArray(chunk.value))
              return [
                { kind: "rows", slot, values: chunk.value },
                done
              ];
            return [
              { kind: "value", slot, value: chunk.value },
              done
            ];
          }
          case "finished": {
            const done = {
              kind: "done",
              slot,
              ...timingOf(chunk.time)
            };
            if (slot === valueSlot) return [done];
            const value = held.get(slot) ?? [];
            held.delete(slot);
            return [{ kind: "value", slot, value }, done];
          }
          case "failed":
            return [{ kind: "error", slot, error: chunk.error }];
        }
      };
      const once = boundOf(request);
      const controller = newController();
      const stop = () => controller.abort();
      if (signal.aborted) stop();
      else signal.addEventListener("abort", stop, { once: true });
      run2(
        Effect8.flatMap(
          Effect8.service(Surreal2),
          (db) => Effect8.flatMap(
            Effect8.serviceOption(Capability2.Streaming),
            (capability) => Option.isNone(capability) ? Effect8.succeed(false) : Stream5.runForEach(
              db.queryStream(once),
              (chunk) => Effect8.callback((resumed) => {
                received = true;
                queue.push(...framesOf(chunk));
                wake?.();
                if (queue.length === 0)
                  return resumed(Effect8.void);
                resume = () => resumed(Effect8.void);
              })
            ).pipe(
              Effect8.provideService(
                Capability2.Streaming,
                capability.value
              ),
              Effect8.as(true)
            )
          )
        ),
        controller.signal
      ).then(
        (streamed) => {
          buffered = !streamed;
          ended = {};
          wake?.();
        },
        (error) => {
          buffered = !received && error?._tag === "SurrealUnsupportedFeatureError";
          ended = buffered ? {} : { error };
          wake?.();
        }
      );
      try {
        for (; ; ) {
          const next = queue.shift();
          if (next !== void 0) {
            if (next.kind === "rows" && !batchRows) {
              for (const value of next.values)
                yield { kind: "row", slot: next.slot, value };
            } else yield next;
            if (queue.length === 0) {
              const go = resume;
              resume = void 0;
              go?.();
            }
            continue;
          }
          if (ended !== void 0) {
            if ("error" in ended) throw ended.error;
            break;
          }
          await new Promise((resolve) => {
            wake = resolve;
          });
          wake = void 0;
        }
      } finally {
        signal.removeEventListener("abort", stop);
        if (ended === void 0) stop();
      }
      if (!buffered) return;
      const slots = await answers(request, signal);
      for (const [slot, answer] of slots.entries()) {
        const timing = answer.stats === void 0 ? {} : { server: sdkDuration(answer.stats.duration) };
        if (!answer.ok) {
          yield {
            kind: "error",
            slot,
            error: answer.error,
            ...timing
          };
          continue;
        }
        if (slot === valueSlot && Array.isArray(answer.value)) {
          if (batchRows)
            yield { kind: "rows", slot, values: answer.value };
          else
            for (const value of answer.value)
              yield { kind: "row", slot, value };
        } else {
          yield { kind: "value", slot, value: answer.value };
        }
        yield { kind: "done", slot, ...timing };
      }
    }
  };
};
var sending = (send, options, eligible = (error) => error._tag === "StatementConflict") => options?.retry === void 0 ? send : send.pipe(
  Effect8.retry({
    schedule: options.retry,
    while: eligible
  })
);

// src/client/bulk.ts
var unsent = (cause) => cause instanceof StatementScopeError || isSurrealError(cause) && deliveryOf(cause) === "never-sent";
var Accounting = class {
  committed = 0;
  chunks = 0;
  failed = 0;
  uncertain = 0;
  start(rows) {
    this.failed = 0;
    this.uncertain = rows;
  }
  acknowledge() {
    this.committed += this.uncertain;
    this.chunks++;
    this.uncertain = 0;
  }
  reject(cause) {
    if (unsent(cause)) this.uncertain = 0;
    else if (definiteRejection(cause)) {
      this.failed = this.uncertain;
      this.uncertain = 0;
    }
  }
  view(total, interrupted = false) {
    return {
      rowsCommitted: this.committed,
      chunksCommitted: this.chunks,
      rowsFailed: this.failed,
      rowsUncertain: this.uncertain,
      rowsUnsent: total === void 0 ? void 0 : total - this.committed - this.failed - this.uncertain,
      interrupted
    };
  }
};
var captureOptions = (settings) => {
  const {
    over,
    chunk,
    atomic,
    retry,
    unsafeSkipValueCheck,
    beforeChunk,
    onProgress,
    onOutcome
  } = settings;
  return {
    over,
    ...chunk !== void 0 && { chunk },
    ...atomic !== void 0 && { atomic },
    ...retry !== void 0 && { retry },
    ...unsafeSkipValueCheck !== void 0 && { unsafeSkipValueCheck },
    ...beforeChunk && { beforeChunk: beforeChunk.bind(settings) },
    ...onProgress && { onProgress: onProgress.bind(settings) },
    ...onOutcome && { onOutcome: onOutcome.bind(settings) }
  };
};
var SourceFailure = class {
  constructor(error) {
    this.error = error;
  }
  error;
};
var streamChunks = (source, size) => Effect9.map(
  Stream6.toPull(Stream6.grouped(source, size)),
  (pull) => pull.pipe(
    Effect9.map(([chunk]) => chunk),
    Pull.catchDone(() => Effect9.succeed(void 0))
  )
);
var iterableChunks = (source, size, { total, cap, statement, accounting }) => Effect9.gen(function* () {
  let done = false;
  let left = total ?? cap ?? Number.POSITIVE_INFINITY;
  const mismatch = () => {
    const cause = limitError(
      statement.name,
      "bulk input does not match its initial size"
    );
    return Effect9.fail(
      accounting === void 0 ? cause : new BulkWriteError({
        statement: statement.name,
        chunk: accounting.chunks,
        chunksCommitted: accounting.chunks,
        rowsCommitted: accounting.committed,
        outcome: accounting.view(total),
        cause
      })
    );
  };
  const iterator = yield* Effect9.acquireRelease(
    Effect9.sync(() => source[Symbol.iterator]()),
    (cursor) => Effect9.sync(() => {
      if (!done) cursor.return?.();
    })
  );
  return Effect9.suspend(() => {
    if (total !== void 0 && totalOf(source) !== total)
      return mismatch();
    if (done) return Effect9.succeed(void 0);
    const head = iterator.next();
    if (head.done) {
      done = true;
      return total !== void 0 && left !== 0 ? mismatch() : Effect9.succeed(void 0);
    }
    const chunk = [head.value];
    const target = Math.min(size, left + 1);
    while (chunk.length < target) {
      const row = iterator.next();
      if (row.done) {
        done = true;
        break;
      }
      chunk.push(row.value);
    }
    left -= chunk.length;
    if (total !== void 0 && (left < 0 || done && left !== 0 || totalOf(source) !== total))
      return mismatch();
    return Effect9.succeed(chunk);
  });
});
var totalOf = (rows) => Array.isArray(rows) ? rows.length : rows instanceof Set || rows instanceof Map ? rows.size : void 0;
var inputWith = (input, key, rows) => ({ ...input, [key]: rows });
var definiteRejection = isDefiniteRejection;
var failureOf = (statement, atomic, cause) => {
  if (cause instanceof StatementScopeError || cause instanceof StatementConflict || cause instanceof TransactionOutcomeUnknown)
    return cause;
  if (!atomic || cause instanceof Error) {
    const classified = classify(statement.name, [statement], cause);
    if (!atomic || !(classified instanceof StatementRequestError) || definiteRejection(cause))
      return classified;
  }
  return new TransactionOutcomeUnknown({
    message: "The bulk transaction was not acknowledged. Read back the data before retrying.",
    cause
  });
};
var serverTime2 = (answers) => {
  let server;
  for (const slot of answers) {
    if (slot.server !== void 0)
      server = server === void 0 ? slot.server : Duration5.sum(server, slot.server);
  }
  return server;
};
var submit = (sender, job, chunks, atomic) => {
  const { statement, input, options } = job;
  const scoped2 = "transaction" in sender;
  const label = `bulk(${statement.name})`;
  const writes = scoped2 ? "none" : changesOf([statement]);
  return recording(
    "bulk",
    label,
    (recorder) => Effect9.gen(function* () {
      const request = yield* recorder.encode(
        Effect9.gen(function* () {
          const request2 = yield* joinWith(
            chunks.map((rows) => ({
              statement,
              bindings: encode(
                statement,
                inputWith(input, options.over, rows)
              )
            })),
            {
              mode: atomic ? "atomic" : "query",
              refuseTransactional: true
            }
          );
          for (const part of request2.parts) {
            yield* checkValues(
              part.bindings,
              () => statement.name,
              options
            );
          }
          return {
            ...request2,
            sdkRetry: false
          };
        })
      );
      let observed;
      let dispatched = false;
      const sendFailure = (cause) => {
        dispatched = !unsent(cause);
        job.accounting?.reject(cause);
        const error = failureOf(statement, atomic, cause);
        if (error instanceof StatementConflict && error !== cause) {
          if (scoped2) sender.conflicts?.add(error);
          else observed = error;
        }
        return error;
      };
      let raw;
      let answers;
      if (scoped2) {
        answers = yield* recorder.wait(
          Effect9.tryPromise({
            try: (signal) => sender.transaction.send(request, signal),
            catch: sendFailure
          })
        );
        const failure = firstFailure(answers);
        if (failure !== void 0) {
          yield* recorder.server(statement.name, serverTime2(answers));
          return yield* Effect9.fail(sendFailure(failure.error));
        }
        raw = answers.map((slot) => slot.ok ? slot.value : void 0);
      } else {
        raw = yield* sending(
          recorder.wait(
            Effect9.tryPromise({
              try: (signal) => {
                dispatched = true;
                observed = void 0;
                job.accounting?.start(chunks[0]?.length ?? 0);
                return sender.transport.collect(
                  request,
                  signal
                );
              },
              catch: sendFailure
            }),
            sender.limits === void 0 ? void 0 : () => dispatched
          ),
          options,
          (error) => error === observed
        );
        job.accounting?.acknowledge();
      }
      return yield* recorder.decode(
        Effect9.gen(function* () {
          const slots = yield* countOf(
            label,
            raw,
            request.parts.reduce(
              (total, part) => total + part.slots,
              0
            ),
            writes
          );
          const decoded = [];
          for (const { offset, slots: size } of request.parts) {
            yield* recorder.server(
              statement.name,
              answers === void 0 ? void 0 : serverTime2(
                answers.slice(offset, offset + size)
              )
            );
            const value = yield* decode(
              statement,
              slots,
              offset,
              writes
            );
            if (Array.isArray(value))
              yield* recorder.rows(statement.name, value.length);
            decoded.push(value);
          }
          return decoded;
        }).pipe(Effect9.mapError(decodeOutcome(label, writes)))
      );
    })
  ).pipe(
    withClientSpan(label, {
      kind: "client",
      attributes: { "db.system.name": "surrealdb" }
    })
  );
};
var sequential = (sender, job, first, next) => Effect9.gen(function* () {
  const { statement, options, total } = job;
  const atomic = !("transaction" in sender) && statement.slots > 1;
  const results = [];
  let rows = 0;
  for (let chunk = first; chunk !== void 0; chunk = yield* next) {
    const index = results.length;
    yield* options.beforeChunk?.({ index, rows: chunk.slice() }) ?? Effect9.void;
    const [result] = yield* submit(sender, job, [chunk], atomic).pipe(
      Effect9.mapError(
        (cause) => "transaction" in sender || cause instanceof TransactionOutcomeUnknown ? cause : new BulkWriteError({
          statement: statement.name,
          chunk: index,
          chunksCommitted: index,
          rowsCommitted: rows,
          ...job.accounting && {
            outcome: job.accounting.view(total)
          },
          cause
        })
      )
    );
    results.push(result);
    rows += chunk.length;
    yield* options.onProgress?.({
      chunks: results.length,
      rows,
      total
    }) ?? Effect9.void;
  }
  return { chunks: results.length, rows, results };
});
var batched = (sender, job, first, next) => Effect9.gen(function* () {
  const { options, total } = job;
  const chunks = [];
  let collected = 0;
  for (let chunk = first; chunk !== void 0; chunk = yield* next) {
    collected += chunk.length;
    if (job.cap !== void 0 && collected > job.cap)
      return yield* Effect9.fail(
        limitError(
          job.statement.name,
          "atomic input exceeds maxAtomicRows"
        )
      );
    yield* options.beforeChunk?.({
      index: chunks.length,
      rows: chunk.slice()
    }) ?? Effect9.void;
    chunks.push(chunk);
  }
  const results = yield* submit(sender, job, chunks, true);
  let rows = 0;
  for (const [index, chunk] of chunks.entries()) {
    rows += chunk.length;
    yield* options.onProgress?.({ chunks: index + 1, rows, total }) ?? Effect9.void;
  }
  return { chunks: chunks.length, rows, results };
});
var fromOneShot = (first, next, replay) => {
  const history = [first];
  let finished = false;
  return () => {
    let index = 0;
    const pull = Effect9.suspend(() => {
      const cached = history[index++];
      if (cached !== void 0) return Effect9.succeed(cached);
      if (finished) return Cause4.done();
      return next.pipe(
        Effect9.mapError((error) => new SourceFailure(error)),
        Effect9.flatMap((chunk) => {
          if (chunk === void 0) {
            finished = true;
            return Cause4.done();
          }
          if (replay) history.push(chunk);
          return Effect9.succeed(chunk);
        })
      );
    });
    return Stream6.fromPull(Effect9.succeed(pull));
  };
};
var limitError = (statement, message) => new StatementScopeError({ statement, message });
var validLimit = (value) => value === void 0 || Number.isSafeInteger(value) && value > 0;
function makeBulk(sender) {
  return (statement, input, settings) => {
    const options = captureOptions(settings);
    const size = options.chunk ?? 500;
    if (!Number.isInteger(size) || size <= 0) {
      return Effect9.die(
        new RangeError("bulk chunk size must be a positive integer")
      );
    }
    if (statement.transactional) {
      return Effect9.fail(
        new StatementScopeError({
          statement: statement.name,
          message: "bulk cannot run a statement with its own BEGIN, COMMIT or CANCEL"
        })
      );
    }
    return Effect9.suspend(() => {
      const source = input[options.over];
      const rootAtomic = !("transaction" in sender) && options.atomic !== false;
      const partial = !("transaction" in sender) && options.atomic === false;
      const total = totalOf(source);
      const limits = "transaction" in sender ? void 0 : sender.limits;
      const limit = limits?.maxAtomicRows;
      const bytes = limits?.maxRequestBytes;
      const invalid = (message) => Effect9.fail(limitError(statement.name, message));
      if (total !== void 0 && (!Number.isSafeInteger(total) || total < 0))
        return invalid(
          "bulk input size must be a nonnegative safe integer"
        );
      if (!validLimit(bytes) || !validLimit(limit))
        return invalid("bulk limits must be positive safe integers");
      if (options.onOutcome && !partial)
        return invalid("onOutcome requires a non-atomic root write");
      if (limit !== void 0 && (!rootAtomic || bytes === void 0))
        return invalid(
          "maxAtomicRows requires byte-bounded root atomic HTTP"
        );
      if (limits && bytes === void 0)
        return invalid("maxRequestBytes is required");
      if ("maxRequestBytes" in settings || "maxAtomicRows" in settings)
        return invalid("Use httpBulk for encoded limits");
      if (bytes !== void 0) {
        if (rootAtomic && total === void 0 && limit === void 0)
          return invalid(
            "maxAtomicRows is required for an unsized atomic input"
          );
        if (limit !== void 0 && total !== void 0 && total > limit)
          return invalid("atomic input exceeds maxAtomicRows");
      }
      const accounting = partial ? new Accounting() : void 0;
      const cap = rootAtomic && bytes !== void 0 ? limit ?? total : void 0;
      const write = Effect9.scoped(
        Effect9.gen(function* () {
          const job = {
            statement,
            input,
            options,
            cap,
            total,
            accounting
          };
          const next = Stream6.isStream(
            source
          ) ? yield* streamChunks(
            cap === void 0 ? source : Stream6.take(
              source,
              cap + 1
            ),
            size
          ) : yield* iterableChunks(source, size, job);
          const first = yield* next;
          if (first === void 0)
            return { chunks: 0, rows: 0, results: [] };
          if ("transaction" in sender || partial) {
            return yield* sequential(sender, job, first, next);
          }
          if (bytes !== void 0 || sender.transport.begin === void 0) {
            return yield* batched(sender, job, first, next);
          }
          const replay = fromOneShot(
            first,
            next,
            options.retry !== void 0
          );
          let bodyStarted = false;
          const before = options.beforeChunk;
          const progress = options.onProgress;
          const scoped2 = makeWithTransaction(sender.transport)(
            (tx) => {
              bodyStarted = true;
              return tx.bulk(
                statement,
                inputWith(
                  input,
                  options.over,
                  replay()
                ),
                {
                  over: options.over,
                  chunk: size,
                  ...options.unsafeSkipValueCheck !== void 0 && {
                    unsafeSkipValueCheck: options.unsafeSkipValueCheck
                  },
                  ...before !== void 0 && {
                    beforeChunk: (chunk) => before(chunk).pipe(
                      Effect9.mapError(
                        (error) => new SourceFailure(
                          error
                        )
                      )
                    )
                  },
                  ...progress !== void 0 && {
                    onProgress: (value) => progress({ ...value, total })
                  }
                }
              );
            },
            options.retry === void 0 ? void 0 : { retry: options.retry }
          );
          return yield* scoped2.pipe(
            Effect9.catch(
              (error) => {
                if (error instanceof SourceFailure)
                  return Effect9.fail(error.error);
                if (!bodyStarted && error instanceof StatementUnsupported)
                  return batched(sender, job, first, next);
                return Effect9.fail(error);
              }
            )
          );
        })
      );
      const report2 = options.onOutcome;
      if (!report2 || !accounting) return write;
      return Effect9.onExit(
        write,
        (exit) => report2(
          accounting.view(
            Exit4.isSuccess(exit) ? exit.value.rows : total,
            Exit4.isFailure(exit) && Cause4.hasInterrupts(exit.cause)
          )
        )
      );
    });
  };
}
var httpBulk = (statement, input, options) => {
  const { maxRequestBytes, maxAtomicRows } = options;
  const ordinary = captureOptions(options);
  return Effect9.flatMap(
    Effect9.context(),
    (context) => {
      const limits = {
        maxRequestBytes,
        ...maxAtomicRows === void 0 ? {} : { maxAtomicRows }
      };
      const collect = (request, signal) => Effect9.runPromiseWith(context)(
        HttpQueryBudget.send({
          statement: new BoundQuery2(request.sql, {
            ...request.bindings
          }),
          mode: request.mode,
          maxBytes: maxRequestBytes
        }),
        { signal }
      );
      return makeBulk({ transport: { collect }, limits })(statement, input, ordinary);
    }
  );
};

// src/client/pipeline.ts
import { Duration as Duration6, Effect as Effect10, Result } from "effect";
var wrap = { before: "BEGIN;", after: "COMMIT;" };
var decodePart = ({ statement, slots: expected }, answers, wrapped) => {
  const failed = firstFailure(answers);
  if (failed !== void 0) {
    return Effect10.succeed(
      Result.fail(classify(statement.name, [statement], failed.error))
    );
  }
  const writes = changesOf([statement]);
  return Effect10.gen(function* () {
    const values = answers.map(
      (slot) => slot.ok ? slot.value : void 0
    );
    if (wrapped && (values[0] !== void 0 || values[expected - 1] !== void 0)) {
      return yield* Effect10.fail(
        new StatementDecodeError({
          statement: statement.name,
          slot: 0,
          committed: writes !== "none",
          message: `the BEGIN and COMMIT results of a pipeline block must be NONE${committedNote(writes)}`
        })
      );
    }
    return yield* decode(statement, values, wrapped ? 1 : 0, writes);
  }).pipe(
    Effect10.mapError(decodeOutcome(statement.name, writes)),
    Effect10.result
  );
};
var serverTime3 = (slots) => {
  let duration;
  for (const { server } of slots) {
    if (server !== void 0)
      duration = Duration6.sum(duration ?? Duration6.zero, server);
  }
  return duration;
};
var decodeAnswers = ({ parts }, answers, wrapped, recorder) => {
  const expected = parts.reduce((total, { slots }) => total + slots, 0);
  const aligned = answers.length === expected;
  return Effect10.forEach(
    parts,
    (part) => Effect10.gen(function* () {
      const { statement, offset, slots } = part;
      if (!aligned) {
        yield* recorder.server(statement.name, void 0);
        const writes = changesOf([statement]);
        return yield* countOf(
          statement.name,
          answers,
          expected,
          writes
        ).pipe(
          Effect10.mapError(decodeOutcome(statement.name, writes)),
          Effect10.result
        );
      }
      const returned = answers.slice(offset, offset + slots);
      yield* recorder.server(statement.name, serverTime3(returned));
      const outcome = yield* decodePart(part, returned, wrapped);
      if (Result.isSuccess(outcome) && Array.isArray(outcome.success)) {
        yield* recorder.rows(statement.name, outcome.success.length);
      }
      return outcome;
    })
  );
};
var makePipeline = (transport) => (given, options) => {
  const statements = given;
  if (statements.length === 0)
    return Effect10.succeed([]);
  const names = statements.map(({ statement }) => statement.name);
  const name2 = `pipeline(${names.join(", ")})`;
  const sql = statements.map(({ statement }) => statement.sql).join("\n");
  const sources = [
    ...new Set(
      statements.flatMap(({ statement }) => statement.sources ?? [])
    )
  ];
  const wrapped = options?.each === "transaction";
  return traced(
    name2,
    sql,
    sources,
    void 0,
    false,
    recording(
      "pipeline",
      name2,
      (recorder) => Effect10.gen(function* () {
        const request = yield* recorder.encode(
          Effect10.gen(function* () {
            const joined = yield* joinWith(
              statements.map(({ statement, input }) => ({
                statement,
                bindings: Effect10.suspend(
                  () => encode(statement, input)
                )
              })),
              {
                mode: "query",
                refuseTransactional: wrapped,
                ...wrapped && { wrap }
              }
            );
            for (const {
              statement,
              bindings
            } of joined.parts) {
              yield* checkValues(
                bindings,
                () => statement.name,
                options
              );
            }
            return joined;
          })
        );
        const answers = yield* recorder.wait(
          Effect10.tryPromise({
            try: (signal) => transport.send(request, signal),
            catch: (cause) => makeRequestError(name2, cause)
          })
        );
        return yield* recorder.decode(
          decodeAnswers(request, answers, wrapped, recorder)
        );
      })
    ),
    {
      names,
      outcome: (outcomes, index) => {
        const outcome = outcomes[index];
        return outcome !== void 0 && Result.isFailure(outcome) ? outcome.failure._tag : "success";
      }
    }
  ).pipe(
    Effect10.map((outcomes) => outcomes)
  );
};

// src/client/stream.ts
import {
  Cause as Cause5,
  Clock as Clock3,
  Duration as Duration7,
  Effect as Effect11,
  Exit as Exit5,
  Metric as Metric2,
  Schema as Schema2,
  Scope as Scope3,
  Stream as Stream7
} from "effect";
var makeStream = (transport) => (statement, ...args) => {
  const { name: name2, sql, result, slots, valueSlot } = statement;
  const index = valueSlot - 1;
  const writes = changesOf([statement]);
  const input = args[0] ?? {};
  const decodeRow = Schema2.decodeUnknownEffect(result.value, {
    onExcessProperty: "error"
  });
  const classifyError = (cause) => isUnsupported(cause) ? new StatementUnsupported({
    statement: name2,
    feature: "stream",
    message: "the connection does not support streaming queries",
    cause
  }) : classify(name2, [statement], cause);
  return Stream7.unwrap(
    Effect11.gen(function* () {
      const recorder = yield* recordingScoped("stream", name2);
      const started = yield* Clock3.currentTimeNanos;
      let outcome = "success";
      let rows = 0;
      let server;
      yield* Effect11.addFinalizer(
        (exit) => Effect11.gen(function* () {
          yield* recorder.server(name2, server);
          yield* recorder.rows(name2, rows);
          const label = Exit5.hasInterrupts(exit) ? "interrupted" : outcome;
          yield* Effect11.annotateCurrentSpan(
            "db.response.returned_rows",
            rows
          );
          if (label !== "success" && label !== "interrupted")
            yield* Effect11.annotateCurrentSpan(
              "error.type",
              label
            );
          yield* Metric2.update(
            Metric2.withAttributes(metrics.runs, {
              statement: name2,
              outcome: label
            }),
            1
          );
          yield* Metric2.update(
            Metric2.withAttributes(metrics.duration, {
              statement: name2
            }),
            Duration7.nanos(
              (yield* Clock3.currentTimeNanos) - started
            )
          );
        })
      );
      const countError = (error) => Effect11.sync(() => {
        if (!Cause5.isDone(error)) outcome = error._tag;
      });
      const bindings = yield* recorder.encode(
        Effect11.gen(function* () {
          if (result.ast.checks !== void 0 || result.ast.encoding !== void 0) {
            return yield* Effect11.fail(
              new StatementUnsupported({
                statement: name2,
                feature: "stream",
                message: "stream result must be a plain Schema.Array of rows without array-wide checks or transformations"
              })
            );
          }
          const encoded = yield* encode(statement, input);
          yield* checkValues(encoded, () => name2, void 0);
          return encoded;
        })
      ).pipe(Effect11.tapError(countError));
      const request = {
        mode: "query",
        sql,
        bindings,
        parts: [requestPart(statement, bindings, 0, slots)]
      };
      const scope = yield* Scope3.Scope;
      const sourceScope = yield* Scope3.fork(scope, "sequential");
      const signal = yield* Effect11.abortSignal;
      const frames = Stream7.fromAsyncIterable(
        {
          async *[Symbol.asyncIterator]() {
            yield* transport.stream(request, signal, true);
          }
        },
        classifyError
      );
      const pull = yield* Stream7.toPull(frames).pipe(
        Effect11.provideService(Scope3.Scope, sourceScope)
      );
      const nextFrame = recorder.pull(pull);
      const completed = /* @__PURE__ */ new Set();
      const none = /* @__PURE__ */ new Set();
      let collateral;
      const makeDecodeError = (slot, message) => new StatementDecodeError({
        statement: name2,
        slot,
        committed: false,
        message
      });
      const decodeError = (error) => {
        if (writes === "none" || !(error instanceof StatementDecodeError))
          return error;
        const committed = completed.size === slots;
        return new StatementWriteOutcomeError({
          request: name2,
          cause: new StatementDecodeError({
            statement: name2,
            slot: error.slot,
            committed,
            message: error.message + (committed ? committedNote(writes) : ". The stream ended before the write outcome was acknowledged. Read the data back before replaying")
          })
        });
      };
      const validate = (slot, value) => {
        const values = [];
        values[slot] = value;
        return recorder.decode(decode(statement, values, 0, "none")).pipe(Effect11.mapError(decodeError));
      };
      const rowError = (error) => decodeError(
        makeDecodeError(
          valueSlot,
          codecIssueText(error.issue, result.value.ast)
        )
      );
      const checkedFrame = nextFrame.pipe(
        Effect11.catchIf(
          Cause5.isDone,
          (end2) => Effect11.gen(function* () {
            if (collateral !== void 0)
              return yield* Effect11.fail(
                classifyError(collateral.error)
              );
            yield* countOf(
              name2,
              Array.from(completed),
              slots,
              "none"
            ).pipe(Effect11.mapError(decodeError));
            return yield* Effect11.fail(end2);
          })
        )
      );
      let batch;
      let position = 0;
      const nextRow = Effect11.gen(function* () {
        while (true) {
          const frame = batch === void 0 ? (yield* checkedFrame)[0] : {
            kind: "row",
            slot: index,
            value: batch[position++]
          };
          if (batch !== void 0 && position === batch.length)
            batch = void 0;
          const { slot } = frame;
          if ((frame.kind === "done" || frame.kind === "error") && frame.server !== void 0) {
            server = Duration7.sum(
              server ?? Duration7.zero,
              frame.server
            );
          }
          if (frame.kind === "error") {
            if (!isCollateralFailure(frame.error))
              return yield* Effect11.fail(
                classifyError(frame.error)
              );
            collateral ??= frame;
          }
          if (collateral !== void 0) continue;
          if (!Number.isInteger(slot) || slot < 0 || slot >= slots || completed.has(slot)) {
            return yield* Effect11.fail(
              decodeError(
                makeDecodeError(
                  0,
                  `unexpected stream frame for result ${slot + 1} of ${slots}`
                )
              )
            );
          }
          if (frame.kind === "done") {
            completed.add(slot);
            if (slot === index ? rows === 0 : !none.has(slot))
              yield* validate(slot, []);
          } else if (frame.kind === "value") {
            if (slot === index || frame.value !== void 0)
              yield* validate(slot, frame.value);
            none.add(slot);
          } else if (frame.kind === "rows") {
            if (slot !== index)
              yield* validate(slot, frame.values);
            else if (frame.values.length !== 0) {
              batch = frame.values;
              position = 0;
            }
          } else if (frame.kind === "row") {
            if (slot !== index) {
              yield* validate(slot, [frame.value]);
              continue;
            }
            const start2 = yield* Clock3.currentTimeNanos;
            const parsed = decodeRow(frame.value);
            recorder.parsed(
              (yield* Clock3.currentTimeNanos) - start2
            );
            const row = Exit5.isExit(parsed) && Exit5.isSuccess(parsed) ? parsed.value : yield* Effect11.mapError(
              recorder.decode(parsed),
              rowError
            );
            rows++;
            return [row];
          }
        }
      }).pipe(Effect11.tapError(countError));
      return Stream7.fromPull(Effect11.succeed(nextRow));
    })
  ).pipe(
    withClientStreamSpan(name2, {
      kind: "client",
      attributes: {
        "db.system.name": "surrealdb",
        "db.operation.name": name2,
        "db.query.text": sql,
        ...statement.sources === void 0 || statement.sources.length === 0 ? {} : { "code.file.path": statement.sources.join(", ") },
        ...statement.variant === void 0 ? {} : {
          "effect_surrealkit.statement.variant": statement.variant
        }
      }
    })
  );
};

// src/client/client.ts
var bind = (statement, ...input) => ({
  statement,
  input: input[0] ?? {}
});
var SurrealClient = class extends Context3.Service()(
  "effect-surrealkit/SurrealClient"
) {
};
var make2 = (db, _options) => makeWith(sdkTransport(db));
var fromSurreal = Effect12.map(
  Effect12.context(),
  (context) => makeWith(sdkTransport(contextRunner(context)))
);
var layerSurreal = Layer.effect(SurrealClient, fromSurreal);
var makeRun = (transport, sdkRetry) => (statement, ...args) => {
  const input = args[0] ?? {};
  const options = args[1];
  const writes = changesOf([statement]);
  return traced(
    statement.name,
    statement.sql,
    statement.sources,
    statement.variant,
    true,
    recording(
      "run",
      statement.name,
      (recorder) => Effect12.gen(function* () {
        const request = yield* recorder.encode(
          Effect12.gen(function* () {
            const bindings = yield* encode(statement, input);
            yield* checkValues(
              bindings,
              () => statement.name,
              options
            );
            return {
              mode: "query",
              ...sdkRetry === false && { sdkRetry },
              sql: statement.sql,
              bindings,
              parts: [
                requestPart(
                  statement,
                  bindings,
                  0,
                  statement.slots
                )
              ]
            };
          })
        );
        const results = yield* sending(
          recorder.wait(
            Effect12.tryPromise({
              try: (signal) => transport.collect(request, signal),
              catch: (cause) => classify(
                statement.name,
                [statement],
                cause
              )
            })
          ),
          options
        );
        yield* recorder.server(statement.name, void 0);
        const decoded = yield* recorder.decode(
          Effect12.gen(function* () {
            const slots = yield* countOf(
              statement.name,
              results,
              statement.slots,
              writes
            );
            return yield* decode(statement, slots, 0, writes);
          }).pipe(
            Effect12.mapError(
              decodeOutcome(statement.name, writes)
            )
          )
        );
        if (Array.isArray(decoded))
          yield* recorder.rows(statement.name, decoded.length);
        return decoded;
      })
    )
  );
};
var makeTransaction = (transport) => (given, options) => {
  const statements = given;
  const name2 = `transaction(${statements.map(({ statement }) => statement.name).join(", ")})`;
  const sql = statements.map(({ statement }) => statement.sql).join("\n");
  const sources = [
    ...new Set(
      statements.flatMap(({ statement }) => statement.sources ?? [])
    )
  ];
  const descriptors = statements.map(({ statement }) => statement);
  const writes = changesOf(descriptors);
  return traced(
    name2,
    sql,
    sources,
    void 0,
    false,
    recording(
      "transaction",
      name2,
      (recorder) => Effect12.gen(function* () {
        if (statements.length === 0) return [];
        const request = yield* recorder.encode(
          Effect12.gen(function* () {
            const joined = yield* joinWith(
              statements.map(({ statement, input }) => ({
                statement,
                bindings: Effect12.suspend(
                  () => encode(statement, input)
                )
              })),
              { mode: "atomic", refuseTransactional: true }
            );
            for (const {
              statement,
              bindings
            } of joined.parts) {
              yield* checkValues(
                bindings,
                () => statement.name,
                options
              );
            }
            return joined;
          })
        );
        const results = yield* sending(
          recorder.wait(
            Effect12.tryPromise({
              try: (signal) => transport.collect(request, signal),
              catch: (cause) => classify(name2, descriptors, cause)
            })
          ),
          options
        );
        return yield* recorder.decode(
          Effect12.gen(function* () {
            const slots = yield* countOf(
              name2,
              results,
              request.parts.reduce(
                (total, part) => total + part.slots,
                0
              ),
              writes
            );
            const decoded = [];
            for (const { statement, offset } of request.parts) {
              yield* recorder.server(
                statement.name,
                void 0
              );
              const value = yield* decode(
                statement,
                slots,
                offset,
                writes
              );
              if (Array.isArray(value))
                yield* recorder.rows(
                  statement.name,
                  value.length
                );
              decoded.push(value);
            }
            return decoded;
          }).pipe(Effect12.mapError(decodeOutcome(name2, writes)))
        );
      })
    )
  );
};
var makeWith = (transport) => ({
  run: makeRun(transport),
  transaction: makeTransaction(transport),
  pipeline: makePipeline(transport),
  withTransaction: makeWithTransaction(transport),
  bulk: makeBulk({ transport }),
  stream: makeStream(transport),
  ...makeLive(transport),
  watchQuery: makeWatchQuery(transport, makeRun(transport, false))
});
var layer = (db, options) => Layer.succeed(SurrealClient, make2(db, options));
var run = (statement, ...args) => Effect12.flatMap(
  Effect12.service(SurrealClient),
  (client) => client.run(statement, ...args)
);
var transaction = (statements, options) => Effect12.flatMap(
  Effect12.service(SurrealClient),
  (client) => client.transaction(statements, options)
);
var pipeline = (statements, options) => Effect12.flatMap(
  Effect12.service(SurrealClient),
  (client) => client.pipeline(statements, options)
);
var withTransaction = (effect, options) => Effect12.flatMap(
  Effect12.service(SurrealClient),
  (client) => withTransactionContext(client, effect, options)
);
var stream = (statement, ...input) => Stream8.unwrap(
  Effect12.map(
    Effect12.service(SurrealClient),
    (client) => client.stream(statement, ...input)
  )
);
var watchQuery = (statement, options, ...input) => Stream8.unwrap(
  Effect12.map(
    Effect12.service(SurrealClient),
    (client) => client.watchQuery(statement, options, ...input)
  )
);

// src/internal/schema-drift.ts
import { Effect as Effect13 } from "effect";
var nameOf = (value) => typeof value === "string" ? value : typeof value === "object" && value !== null && "name" in value && typeof value.name === "string" ? value.name : String(value);
var liveIdParts = (fields) => (fields.find((field) => field.name === "id")?.components ?? []).map(
  (component) => component.name ?? ""
);
var partsText = (parts) => parts.length === 0 ? "(none)" : `[${parts.join(", ")}]`;
var segmentsOf = (path) => {
  const segments = [];
  let current = "";
  let index = 0;
  while (index < path.length) {
    const char = path[index] ?? "";
    const close = char === "`" ? "`" : char === "\u27E8" ? "\u27E9" : void 0;
    if (close !== void 0) {
      index += 1;
      while (index < path.length && path[index] !== close) {
        if (path[index] === "\\") index += 1;
        current += path[index] ?? "";
        index += 1;
      }
      index += 1;
    } else if (char === ".") {
      segments.push(current);
      current = "";
      index += 1;
    } else {
      current += char;
      index += 1;
    }
  }
  segments.push(current);
  return segments;
};
var indexKind = (definition) => {
  const word2 = /^\s*([A-Za-z]+)/u.exec(definition)?.[1];
  return word2 === void 0 ? "standard" : word2.toLowerCase();
};
var columnsText = (columns) => columns.length === 0 ? "(none)" : columns.map((path) => path.join(".")).join(", ");
var endpoints = (codecs) => {
  const tables = /* @__PURE__ */ new Set();
  for (const codec of codecs) {
    const shape = linkShape(codec);
    const names = shape === void 0 ? "any" : shapeTables(shape);
    if (names === "any") return "any table";
    for (const name2 of names) tables.add(name2);
  }
  return [...tables].sort().join(" | ");
};
var liveEndpoints = (tables) => tables === void 0 || tables.length === 0 ? "any table" : tables.map(nameOf).sort().join(" | ");
var compareTable = (declared, live, indexes, fields) => {
  const table = declared.name;
  const differences = [];
  const liveKind = (live.kind?.kind ?? "ANY").toLowerCase();
  if (declared.type !== void 0 && declared.type !== liveKind) {
    differences.push({
      kind: "table-kind",
      table,
      declared: declared.type,
      live: liveKind,
      message: `\`${table}\` is declared ${declared.type} and defined ${liveKind}`
    });
  }
  if (declared.edge !== void 0 && liveKind === "relation") {
    const enforced = live.kind?.enforced === true;
    if (declared.edge.enforced !== enforced) {
      differences.push({
        kind: "relation-enforced",
        table,
        declared: declared.edge.enforced ? "ENFORCED" : "not ENFORCED",
        live: enforced ? "ENFORCED" : "not ENFORCED",
        message: `\`${table}\` is declared ${declared.edge.enforced ? "ENFORCED" : "not ENFORCED"} and defined ${enforced ? "ENFORCED" : "not ENFORCED"}`
      });
    }
    for (const side of ["in", "out"]) {
      const want = endpoints(declared.edge[side]);
      const have = liveEndpoints(live.kind?.[side]);
      if (want !== have) {
        differences.push({
          kind: "relation-endpoints",
          table,
          declared: `${side.toUpperCase()} ${want}`,
          live: `${side.toUpperCase()} ${have}`,
          message: `\`${table}\` is declared ${side.toUpperCase()} ${want} and defined ${side.toUpperCase()} ${have}`
        });
      }
    }
  }
  const wantParts = partsText(declared.idParts ?? []);
  const haveParts = partsText(liveIdParts(fields));
  if (wantParts !== haveParts) {
    differences.push({
      kind: "id-parts",
      table,
      declared: wantParts,
      live: haveParts,
      message: `the record id of \`${table}\` is declared with the named parts ${wantParts} and defined with ${haveParts}`
    });
  }
  const byName = new Map(indexes.map((index) => [index.name, index]));
  for (const [name2, index] of Object.entries(declared.indexes ?? {})) {
    const found = byName.get(name2);
    if (found === void 0) {
      differences.push({
        kind: "missing-index",
        table,
        index: name2,
        declared: `${index.type} on ${columnsText(index.columns)}`,
        live: "(none)",
        message: `\`${table}\` declares the ${index.type} index \`${name2}\`, which the database does not define`
      });
      continue;
    }
    const kind = indexKind(found.index ?? "");
    if (kind !== index.type) {
      differences.push({
        kind: "index-kind",
        table,
        index: name2,
        declared: index.type,
        live: kind,
        message: `the index \`${name2}\` of \`${table}\` is declared ${index.type} and defined ${kind}`
      });
    }
    const columns = (found.cols ?? []).map(segmentsOf);
    if (columnsText(columns) !== columnsText(index.columns)) {
      differences.push({
        kind: "index-fields",
        table,
        index: name2,
        declared: columnsText(index.columns),
        live: columnsText(columns),
        message: `the index \`${name2}\` of \`${table}\` is declared on ${columnsText(index.columns)} and defined on ${columnsText(columns)}`
      });
    }
  }
  return differences;
};
var compareStore = (store, liveTables, read) => Effect13.gen(function* () {
  const tables = new Map(liveTables.map((table) => [table.name, table]));
  const differences = [];
  for (const declared of Object.values(store.tables)) {
    const live = tables.get(declared.name);
    if (live === void 0) {
      differences.push({
        kind: "missing-table",
        table: declared.name,
        declared: declared.type ?? "table",
        live: "(none)",
        message: `\`${declared.name}\` is declared and not defined`
      });
      continue;
    }
    const structure = yield* read(tableName(declared));
    differences.push(
      ...compareTable(
        declared,
        live,
        structure?.indexes ?? [],
        structure?.fields ?? []
      )
    );
  }
  return differences;
});

export {
  timed,
  metrics,
  bindLive,
  bind,
  SurrealClient,
  make2 as make,
  fromSurreal,
  layerSurreal,
  makeWith,
  layer,
  run,
  transaction,
  pipeline,
  withTransaction,
  stream,
  watchQuery,
  runOnTransaction,
  withScopedTransaction,
  httpBulk,
  compareStore
};
//# sourceMappingURL=chunk-TSVEM6KP.js.map