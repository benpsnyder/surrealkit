import {
  linkShape,
  renameParameterTokens,
  scanParameters,
  shapeTables,
  tableName
} from "./chunk-MFZ3PZJ4.js";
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
} from "./chunk-I6YAB4GD.js";
import {
  codecIssueText
} from "./chunk-FSN235F6.js";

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
  let server;
  const recorder = {
    encode: (effect) => measure(effect, (elapsed) => {
      encode2 = Duration.sum(encode2, elapsed);
    }),
    wait: (effect) => measure(
      effect,
      (elapsed) => {
        wait = elapsed;
      },
      () => {
        sends++;
      }
    ),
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
      decode: decode2,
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

// src/client/interactive.ts
import { Context as Context3, Duration as Duration7, Effect as Effect12, Exit as Exit4, Stream as Stream8 } from "effect";
import {
  Capability as Capability2,
  inTransactionScope,
  isTransactionHandle,
  Surreal as Surreal2
} from "surrealdb";

// src/client/bulk.ts
import {
  Cause as Cause3,
  Duration as Duration3,
  Effect as Effect6,
  Pull,
  Stream as Stream3
} from "effect";

// src/client/internal/join.ts
import { Effect as Effect4 } from "effect";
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

// src/client/internal/transport.ts
import {
  Cause as Cause2,
  Deferred,
  Duration as Duration2,
  Effect as Effect5,
  Exit as Exit2,
  Fiber,
  Option,
  Scope as Scope2,
  Stream as Stream2
} from "effect";
import {
  BoundQuery,
  Capability,
  LiveQueryId,
  Surreal,
  Duration as SurrealDuration,
  Uuid
} from "surrealdb";
var promiseRunner = (db) => (effect, signal) => Promise.resolve(
  db.runEffect(effect, signal === void 0 ? void 0 : { signal })
);
var contextRunner = (context) => (effect, signal) => Effect5.runPromiseExitWith(context)(
  effect,
  signal === void 0 ? void 0 : { signal }
).then((exit) => {
  if (Exit2.isSuccess(exit)) return exit.value;
  throw Cause2.squash(exit.cause);
});
var sdkDuration = (value) => {
  const [seconds = 0n, nanos = 0n] = value.toCompact();
  return Duration2.nanos(seconds * 1000000000n + nanos);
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
      Effect5.flatMap(
        Effect5.service(Surreal),
        (db) => db.transaction([once])
      ),
      signal
    );
  };
  const answers = (request, signal) => {
    const once = boundOf(request);
    return run2(
      Effect5.flatMap(
        Effect5.service(Surreal),
        (db) => db.queryAnswers(once)
      ),
      signal
    );
  };
  const collect = (request, signal) => {
    const once = boundOf(request);
    return run2(
      Effect5.flatMap(Effect5.service(Surreal), (db) => db.query(once)),
      signal
    );
  };
  return {
    watch: (notify) => {
      const controller = newController();
      const events = Effect5.flatMap(
        Effect5.service(Surreal),
        (db) => Stream2.runForEach(
          Stream2.mergeAll(
            [
              Stream2.map(
                Stream2.filter(
                  db.status.changes,
                  (status) => status !== "connecting"
                ),
                (status) => status === "connected" ? "connected" : status === "reconnecting" ? "reconnecting" : "disconnected"
              ),
              Stream2.map(
                Stream2.drop(db.using.changes, 1),
                () => "identity-changed"
              ),
              Stream2.map(
                Stream2.drop(db.tokens.changes, 1),
                (tokens) => tokens === void 0 ? "authentication" : "identity-changed"
              )
            ],
            { concurrency: "unbounded" }
          ),
          (event) => Effect5.sync(() => notify(event))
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
      Effect5.flatMap(Effect5.service(Surreal), (db) => db.closed),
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
      const end2 = Deferred.makeUnsafe();
      const outcome = run2(
        Effect5.flatMap(
          Effect5.service(Surreal),
          (db) => Effect5.flatMap(
            Effect5.serviceOption(Capability.Transactions),
            (capability) => Option.isNone(capability) ? Effect5.die(
              new UnsupportedCapability(
                "transactions"
              )
            ) : db.withTransaction(
              (tx2) => Effect5.gen(function* () {
                const context2 = yield* Effect5.context();
                opened.resolve({
                  context: context2,
                  tx: tx2
                });
                const how = yield* Deferred.await(end2);
                if (how === "cancel")
                  return yield* Effect5.fail(
                    new Cancelled()
                  );
              })
            ).pipe(
              Effect5.provideService(
                Capability.Transactions,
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
        Deferred.doneUnsafe(end2, Exit2.succeed(how));
        try {
          await outcome;
        } catch (error) {
          if (!(error instanceof Cancelled)) throw error;
        }
      };
      return {
        send: async (request, signal2) => answerSlots(
          await Effect5.runPromiseWith(context)(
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
        Effect5.flatMap(
          Effect5.service(Surreal),
          (db) => db.query(new BoundQuery("KILL $id;", { id }))
        ),
        connectionSignal
      ).then(() => void 0);
      try {
        const handle = await run2(
          Effect5.flatMap(
            Effect5.service(Surreal),
            (db) => Effect5.flatMap(
              Effect5.serviceOption(Capability.Live),
              (capability) => Option.isNone(capability) ? Effect5.die(
                new UnsupportedCapability("live")
              ) : db.liveOf(LiveQueryId(id.toString())).pipe(
                Effect5.provideService(
                  Capability.Live,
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
        const reader = Effect5.runFork(
          Stream2.runForEach(
            handle.events,
            (event) => Effect5.sync(() => {
              if (event.action === "GAP") return;
              queue.push({
                action: event.action,
                id: event.id,
                value: event.value
              });
              wake?.();
            })
          ).pipe(
            // The server's kill ends the messages with KILLED; a lost
            // connection, or any other end, ends them as they are.
            Effect5.onExit(
              (exit) => Effect5.sync(() => {
                const reason = Exit2.isSuccess(exit) ? "killed" : Cause2.squash(exit.cause).reason;
                if (reason === "killed")
                  queue.push({ action: "KILLED" });
                done = true;
                wake?.();
              })
            )
          )
        );
        let killed;
        const kill2 = () => {
          killed ??= Effect5.runPromise(
            Effect5.andThen(
              Fiber.interrupt(reader),
              Scope2.close(scope, Exit2.void)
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
        await Effect5.runPromise(Scope2.close(scope, Exit2.void));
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
    stream: async function* (request, signal) {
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
              return chunk.rows.map((value) => ({
                kind: "row",
                slot,
                value
              }));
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
                ...chunk.value.map((value) => ({
                  kind: "row",
                  slot,
                  value
                })),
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
        Effect5.flatMap(
          Effect5.service(Surreal),
          (db) => Effect5.flatMap(
            Effect5.serviceOption(Capability.Streaming),
            (capability) => Option.isNone(capability) ? Effect5.succeed(false) : Stream2.runForEach(
              db.queryStream(once),
              (chunk) => Effect5.callback((resumed) => {
                received = true;
                queue.push(...framesOf(chunk));
                wake?.();
                if (queue.length === 0)
                  return resumed(Effect5.void);
                resume = () => resumed(Effect5.void);
              })
            ).pipe(
              Effect5.provideService(
                Capability.Streaming,
                capability.value
              ),
              Effect5.as(true)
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
            if (queue.length === 0) {
              const go = resume;
              resume = void 0;
              go?.();
            }
            yield next;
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
var sending = (send, options) => options?.retry === void 0 ? send : send.pipe(
  Effect5.retry({
    schedule: options.retry,
    while: (error) => error._tag === "StatementConflict"
  })
);

// src/client/bulk.ts
var SourceFailure = class {
  constructor(error) {
    this.error = error;
  }
  error;
};
var streamChunks = (source, size) => Effect6.map(
  Stream3.toPull(Stream3.grouped(source, size)),
  (pull) => pull.pipe(
    Effect6.map(([chunk]) => chunk),
    Pull.catchDone(() => Effect6.succeed(void 0))
  )
);
var iterableChunks = (source, size) => Effect6.gen(function* () {
  let done = false;
  const iterator = yield* Effect6.acquireRelease(
    Effect6.sync(() => source[Symbol.iterator]()),
    (cursor) => Effect6.sync(() => {
      if (!done) cursor.return?.();
    })
  );
  return Effect6.sync(() => {
    if (done) return void 0;
    const head = iterator.next();
    if (head.done) {
      done = true;
      return void 0;
    }
    const chunk = [head.value];
    while (chunk.length < size) {
      const row = iterator.next();
      if (row.done) {
        done = true;
        break;
      }
      chunk.push(row.value);
    }
    return chunk;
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
var serverTime = (answers) => {
  let server;
  for (const slot of answers) {
    if (slot.server !== void 0)
      server = server === void 0 ? slot.server : Duration3.sum(server, slot.server);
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
    (recorder) => Effect6.gen(function* () {
      const request = yield* recorder.encode(
        Effect6.gen(function* () {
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
          return { ...request2, sdkRetry: false };
        })
      );
      const sendFailure = (cause) => {
        const error = failureOf(statement, atomic, cause);
        if (scoped2 && error instanceof StatementConflict && error !== cause)
          sender.conflicts?.add(error);
        return error;
      };
      let raw;
      let answers;
      if (scoped2) {
        answers = yield* recorder.wait(
          Effect6.tryPromise({
            try: (signal) => sender.transaction.send(request, signal),
            catch: sendFailure
          })
        );
        const failure = firstFailure(answers);
        if (failure !== void 0) {
          yield* recorder.server(statement.name, serverTime(answers));
          return yield* Effect6.fail(sendFailure(failure.error));
        }
        raw = answers.map((slot) => slot.ok ? slot.value : void 0);
      } else {
        raw = yield* sending(
          recorder.wait(
            Effect6.tryPromise({
              try: (signal) => sender.transport.collect(request, signal),
              catch: sendFailure
            })
          ),
          options
        );
      }
      return yield* recorder.decode(
        Effect6.gen(function* () {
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
              answers === void 0 ? void 0 : serverTime(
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
        }).pipe(Effect6.mapError(decodeOutcome(label, writes)))
      );
    })
  ).pipe(
    withClientSpan(label, {
      kind: "client",
      attributes: { "db.system.name": "surrealdb" }
    })
  );
};
var sequential = (sender, job, first, next) => Effect6.gen(function* () {
  const { statement, options, total } = job;
  const atomic = !("transaction" in sender) && statement.slots > 1;
  const results = [];
  let rows = 0;
  for (let chunk = first; chunk !== void 0; chunk = yield* next) {
    const index = results.length;
    yield* options.beforeChunk?.({ index, rows: chunk }) ?? Effect6.void;
    const [result] = yield* submit(sender, job, [chunk], atomic).pipe(
      Effect6.mapError(
        (cause) => "transaction" in sender || cause instanceof TransactionOutcomeUnknown ? cause : new BulkWriteError({
          statement: statement.name,
          chunk: index,
          chunksCommitted: index,
          rowsCommitted: rows,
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
    }) ?? Effect6.void;
  }
  return { chunks: results.length, rows, results };
});
var batched = (sender, job, first, next) => Effect6.gen(function* () {
  const { options, total } = job;
  const chunks = [];
  for (let chunk = first; chunk !== void 0; chunk = yield* next) {
    yield* options.beforeChunk?.({
      index: chunks.length,
      rows: chunk
    }) ?? Effect6.void;
    chunks.push(chunk);
  }
  const results = yield* submit(sender, job, chunks, true);
  let rows = 0;
  for (const [index, chunk] of chunks.entries()) {
    rows += chunk.length;
    yield* options.onProgress?.({ chunks: index + 1, rows, total }) ?? Effect6.void;
  }
  return { chunks: chunks.length, rows, results };
});
var fromOneShot = (first, next, replay) => {
  const history = [first];
  let finished = false;
  return () => {
    let index = 0;
    const pull = Effect6.suspend(() => {
      const cached = history[index++];
      if (cached !== void 0) return Effect6.succeed(cached);
      if (finished) return Cause3.done();
      return next.pipe(
        Effect6.mapError((error) => new SourceFailure(error)),
        Effect6.flatMap((chunk) => {
          if (chunk === void 0) {
            finished = true;
            return Cause3.done();
          }
          if (replay) history.push(chunk);
          return Effect6.succeed(chunk);
        })
      );
    });
    return Stream3.fromPull(Effect6.succeed(pull));
  };
};
function makeBulk(sender) {
  return (statement, input, options) => {
    const size = options.chunk ?? 500;
    if (!Number.isInteger(size) || size <= 0) {
      return Effect6.die(
        new RangeError("bulk chunk size must be a positive integer")
      );
    }
    if (statement.transactional) {
      return Effect6.fail(
        new StatementScopeError({
          statement: statement.name,
          message: "bulk cannot run a statement with its own BEGIN, COMMIT or CANCEL"
        })
      );
    }
    return Effect6.scoped(
      Effect6.gen(function* () {
        const source = input[options.over];
        const next = Stream3.isStream(source) ? yield* streamChunks(
          source,
          size
        ) : yield* iterableChunks(source, size);
        const first = yield* next;
        if (first === void 0)
          return { chunks: 0, rows: 0, results: [] };
        const total = totalOf(source);
        const job = { statement, input, options, total };
        if ("transaction" in sender || options.atomic === false) {
          return yield* sequential(sender, job, first, next);
        }
        if (sender.transport.begin === void 0) {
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
                    Effect6.mapError(
                      (error) => new SourceFailure(error)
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
          Effect6.catch(
            (error) => {
              if (error instanceof SourceFailure)
                return Effect6.fail(error.error);
              if (!bodyStarted && error instanceof StatementUnsupported)
                return batched(sender, job, first, next);
              return Effect6.fail(error);
            }
          )
        );
      })
    );
  };
}

// src/client/client.ts
import {
  Context as Context2,
  Effect as Effect11,
  Layer,
  Stream as Stream7
} from "effect";

// src/client/live.ts
import { Effect as Effect7, Queue, Schema, Stream as Stream4 } from "effect";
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
  message: reason === "killed" ? `the engine killed live query \`${statement}\`` : `the connection for live query \`${statement}\` closed`
});
var liveIterator = (handle, onError) => Effect7.try({
  try: () => handle.messages[Symbol.asyncIterator](),
  catch: onError
});
var consumeFrames = (statement, iterator, consume, onError) => Effect7.forever(
  Effect7.gen(function* () {
    const frame = yield* Effect7.tryPromise({
      try: () => iterator.next(),
      catch: onError
    });
    if (frame.done)
      return yield* Effect7.fail(closed(statement, "disconnected"));
    const { action, id, value } = frame.value;
    if (action === "KILLED")
      return yield* Effect7.fail(closed(statement, "killed"));
    yield* consume({ action, id, value });
  })
);
var consumeLive = (statement, handle, consume, onError) => liveIterator(handle, onError).pipe(
  Effect7.flatMap(
    (iterator) => consumeFrames(statement, iterator, consume, onError)
  )
);
var decodeField = (statement, field, codec, value) => Schema.decodeUnknownEffect(codec)(value, {
  onExcessProperty: "error"
}).pipe(
  Effect7.mapError(
    (error) => new StatementDecodeError({
      statement,
      slot: 1,
      committed: false,
      message: `live event ${field}: ${codecIssueText(error.issue, codec.ast)}`
    })
  )
);
var changes = (statement, handle) => Effect7.gen(function* () {
  const disconnected = () => closed(statement, "disconnected");
  const iterator = yield* liveIterator(handle, disconnected);
  const queue = yield* Queue.unbounded();
  yield* Effect7.addFinalizer(() => Queue.shutdown(queue));
  yield* Effect7.forkScoped(
    consumeFrames(
      statement,
      iterator,
      (frame) => Queue.offer(queue, frame),
      disconnected
    ).pipe(Effect7.catch((error) => Queue.fail(queue, error))),
    { startImmediately: true }
  );
  return Stream4.fromQueue(queue);
});
var register = (open, descriptor, input, connectionSignal) => {
  const { name: name2, sql } = descriptor;
  const operation = `live(${name2})`;
  return recording(
    "run",
    operation,
    (recorder) => Effect7.gen(function* () {
      const bindings = yield* Effect7.interruptible(
        recorder.encode(
          encode(descriptor, input).pipe(
            Effect7.tap(
              (encoded) => checkValues(encoded, () => name2, void 0)
            )
          )
        )
      );
      yield* recorder.server(name2, void 0);
      return yield* recorder.wait(
        Effect7.tryPromise({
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
  if (open === void 0) return Effect7.fail(unsupported(name2));
  const descriptor = make({
    name: name2,
    sql,
    params,
    result: Schema.Unknown,
    writes: false
  });
  return Effect7.acquireRelease(
    register(open, descriptor, input, connectionSignal),
    (subscribed) => kill(name2, subscribed)
  );
};
var kill = (name2, handle) => {
  const operation = `kill(${name2})`;
  return recording(
    "run",
    operation,
    (recorder) => recorder.wait(Effect7.tryPromise(() => handle.kill())).pipe(
      Effect7.catch(
        () => Effect7.logWarning(
          "live query cleanup could not be confirmed"
        ).pipe(Effect7.annotateLogs({ statement: name2 }))
      )
    )
  ).pipe(withClientSpan(operation, { kind: "client" }));
};
var scoped = (transport) => (statement, ...args) => Effect7.gen(function* () {
  const { name: name2 } = statement;
  const input = args[0] ?? {};
  const handle = yield* acquireLive(transport, statement, input);
  const messages = yield* changes(name2, handle);
  return messages.pipe(
    Stream4.mapEffect(
      ({ action, id, value }) => Effect7.gen(function* () {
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
    live: (statement, ...args) => Stream4.unwrap(liveScoped(statement, ...args))
  };
};

// src/client/pipeline.ts
import { Duration as Duration4, Effect as Effect8, Result } from "effect";
var wrap = { before: "BEGIN;", after: "COMMIT;" };
var decodePart = ({ statement, slots: expected }, answers, wrapped) => {
  const failed = firstFailure(answers);
  if (failed !== void 0) {
    return Effect8.succeed(
      Result.fail(classify(statement.name, [statement], failed.error))
    );
  }
  const writes = changesOf([statement]);
  return Effect8.gen(function* () {
    const values = answers.map(
      (slot) => slot.ok ? slot.value : void 0
    );
    if (wrapped && (values[0] !== void 0 || values[expected - 1] !== void 0)) {
      return yield* Effect8.fail(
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
    Effect8.mapError(decodeOutcome(statement.name, writes)),
    Effect8.result
  );
};
var serverTime2 = (slots) => {
  let duration;
  for (const { server } of slots) {
    if (server !== void 0)
      duration = Duration4.sum(duration ?? Duration4.zero, server);
  }
  return duration;
};
var decodeAnswers = ({ parts }, answers, wrapped, recorder) => {
  const expected = parts.reduce((total, { slots }) => total + slots, 0);
  const aligned = answers.length === expected;
  return Effect8.forEach(
    parts,
    (part) => Effect8.gen(function* () {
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
          Effect8.mapError(decodeOutcome(statement.name, writes)),
          Effect8.result
        );
      }
      const returned = answers.slice(offset, offset + slots);
      yield* recorder.server(statement.name, serverTime2(returned));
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
    return Effect8.succeed([]);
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
      (recorder) => Effect8.gen(function* () {
        const request = yield* recorder.encode(
          Effect8.gen(function* () {
            const joined = yield* joinWith(
              statements.map(({ statement, input }) => ({
                statement,
                bindings: Effect8.suspend(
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
          Effect8.tryPromise({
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
    Effect8.map((outcomes) => outcomes)
  );
};

// src/client/stream.ts
import {
  Cause as Cause4,
  Clock as Clock3,
  Duration as Duration5,
  Effect as Effect9,
  Exit as Exit3,
  Metric as Metric2,
  Schema as Schema2,
  Scope as Scope3,
  Stream as Stream5
} from "effect";
var makeStream = (transport) => (statement, ...args) => {
  const { name: name2, sql, result, slots, valueSlot } = statement;
  const index = valueSlot - 1;
  const writes = changesOf([statement]);
  const input = args[0] ?? {};
  const decodeRow = Schema2.decodeUnknownEffect(result.value);
  const classifyError = (cause) => isUnsupported(cause) ? new StatementUnsupported({
    statement: name2,
    feature: "stream",
    message: "the connection does not support streaming queries",
    cause
  }) : classify(name2, [statement], cause);
  return Stream5.unwrap(
    Effect9.gen(function* () {
      const recorder = yield* recordingScoped("stream", name2);
      const started = yield* Clock3.currentTimeNanos;
      let outcome = "success";
      let rows = 0;
      let server;
      yield* Effect9.addFinalizer(
        (exit) => Effect9.gen(function* () {
          yield* recorder.server(name2, server);
          yield* recorder.rows(name2, rows);
          const label = Exit3.hasInterrupts(exit) ? "interrupted" : outcome;
          yield* Effect9.annotateCurrentSpan(
            "db.response.returned_rows",
            rows
          );
          if (label !== "success" && label !== "interrupted")
            yield* Effect9.annotateCurrentSpan(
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
            Duration5.nanos(
              (yield* Clock3.currentTimeNanos) - started
            )
          );
        })
      );
      const countError = (error) => Effect9.sync(() => {
        if (!Cause4.isDone(error)) outcome = error._tag;
      });
      const bindings = yield* recorder.encode(
        Effect9.gen(function* () {
          if (result.ast.checks !== void 0 || result.ast.encoding !== void 0) {
            return yield* Effect9.fail(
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
      ).pipe(Effect9.tapError(countError));
      const request = {
        mode: "query",
        sql,
        bindings,
        parts: [requestPart(statement, bindings, 0, slots)]
      };
      const scope = yield* Scope3.Scope;
      const sourceScope = yield* Scope3.fork(scope, "sequential");
      const signal = yield* Effect9.abortSignal;
      const frames = Stream5.fromAsyncIterable(
        {
          async *[Symbol.asyncIterator]() {
            yield* transport.stream(request, signal);
          }
        },
        classifyError
      );
      const pull = yield* Stream5.toPull(frames).pipe(
        Effect9.provideService(Scope3.Scope, sourceScope)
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
        return recorder.decode(decode(statement, values, 0, "none")).pipe(Effect9.mapError(decodeError));
      };
      const checkedFrame = nextFrame.pipe(
        Effect9.catchIf(
          Cause4.isDone,
          (end2) => Effect9.gen(function* () {
            if (collateral !== void 0)
              return yield* Effect9.fail(
                classifyError(collateral.error)
              );
            yield* countOf(
              name2,
              Array.from(completed),
              slots,
              "none"
            ).pipe(Effect9.mapError(decodeError));
            return yield* Effect9.fail(end2);
          })
        )
      );
      const nextRow = Effect9.gen(function* () {
        while (true) {
          const [frame] = yield* checkedFrame;
          const { slot } = frame;
          if ((frame.kind === "done" || frame.kind === "error") && frame.server !== void 0) {
            server = Duration5.sum(
              server ?? Duration5.zero,
              frame.server
            );
          }
          if (frame.kind === "error") {
            if (!isCollateralFailure(frame.error))
              return yield* Effect9.fail(
                classifyError(frame.error)
              );
            collateral ??= frame;
          }
          if (collateral !== void 0) continue;
          if (!Number.isInteger(slot) || slot < 0 || slot >= slots || completed.has(slot)) {
            return yield* Effect9.fail(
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
          } else if (frame.kind === "row") {
            if (slot !== index) {
              yield* validate(slot, [frame.value]);
              continue;
            }
            const row = yield* recorder.decode(
              decodeRow(frame.value, {
                onExcessProperty: "error"
              })
            ).pipe(
              Effect9.mapError(
                (error) => decodeError(
                  makeDecodeError(
                    valueSlot,
                    codecIssueText(
                      error.issue,
                      result.value.ast
                    )
                  )
                )
              )
            );
            rows++;
            return [row];
          }
        }
      }).pipe(Effect9.tapError(countError));
      return Stream5.fromPull(Effect9.succeed(nextRow));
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

// src/client/watch-query.ts
import { Cause as Cause5, Deferred as Deferred2, Duration as Duration6, Effect as Effect10, Queue as Queue2, Stream as Stream6 } from "effect";
var bindLive = (statement, ...input) => ({ statement, input: input[0] ?? {} });
var closed2 = (statement, reason) => new WatchQueryClosed({
  statement,
  reason,
  message: {
    disconnected: "the observer connection closed",
    "session-closed": "the observer session closed",
    "identity-changed": "the observer session credentials or database selection changed",
    authentication: "the observer session authentication failed or was invalidated",
    "source-overflow": "a live source reported notification overflow"
  }[reason]
});
var intervalOf = (input) => {
  const interval = Duration6.fromInput(input);
  if (interval._tag === "None") return;
  const millis = Duration6.toMillis(interval.value);
  if (Number.isFinite(millis) && millis > 0) return interval.value;
};
var watchFailure = (name2, error) => {
  if (isAuthenticationFailure(error)) return closed2(name2, "authentication");
  if (isClosedSession(error)) return closed2(name2, "session-closed");
  if (causedBy(error, (cause) => cause.name === "LiveQueryOverflowError"))
    return closed2(name2, "source-overflow");
  return error;
};
var lossGrace = Duration6.seconds(5);
var lostWithConnection = (error) => error instanceof LiveQueryClosed && error.reason === "disconnected";
var sessionIsValid = (transport) => {
  const check = transport.isWatchSessionValid;
  if (check === void 0) return Effect10.succeed(true);
  return Effect10.promise(() => Promise.resolve(check()).catch(() => true));
};
var notificationFailure = (name2, cause) => {
  const error = watchFailure(name2, cause);
  return error instanceof WatchQueryClosed ? error : closed2(name2, "disconnected");
};
var newConnectionController = () => new globalThis.AbortController();
var maintain = (name2, transport, sources, interval, read, generation, publish, onFailure) => Effect10.scoped(
  Effect10.gen(function* () {
    const dirty = yield* Queue2.dropping(1);
    const failed = yield* Deferred2.make();
    const markDirty = () => Queue2.offerUnsafe(dirty, void 0);
    const invalidate = Effect10.sync(markDirty);
    yield* Effect10.forkScoped(
      Effect10.forever(
        Effect10.sleep(interval).pipe(
          Effect10.andThen(sessionIsValid(transport)),
          Effect10.andThen(
            (valid) => Effect10.sync(() => {
              if (valid) markDirty();
              else onFailure(closed2(name2, "session-closed"));
            })
          )
        )
      ),
      { startImmediately: true }
    );
    return yield* Effect10.raceFirst(
      Deferred2.await(failed),
      Effect10.gen(function* () {
        const verify = transport.verifyWatchOwner;
        if (verify !== void 0) {
          const verified = yield* Effect10.tryPromise({
            try: verify,
            catch: (cause) => makeRequestError(name2, cause)
          });
          if (!verified)
            return yield* Effect10.fail(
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
          yield* Effect10.forkScoped(
            consumeLive(
              statement.name,
              handle,
              () => invalidate,
              (cause) => notificationFailure(statement.name, cause)
            ).pipe(
              Effect10.catch(
                (error) => Deferred2.fail(failed, error)
              )
            ),
            { startImmediately: true }
          );
        }
        yield* Queue2.poll(dirty);
        yield* Effect10.forever(
          Effect10.flatMap(
            sessionIsValid(transport),
            (valid) => valid ? read : Effect10.fail(
              closed2(name2, "session-closed")
            )
          ).pipe(
            Effect10.tap(
              (value) => Effect10.flatMap(
                sessionIsValid(transport),
                (valid) => valid ? Effect10.sync(() => publish(value)) : Effect10.fail(
                  closed2(
                    name2,
                    "session-closed"
                  )
                )
              )
            ),
            Effect10.andThen(Queue2.take(dirty))
          )
        );
      })
    ).pipe(
      Effect10.mapError((error) => watchFailure(name2, error)),
      Effect10.tapError((error) => Effect10.sync(() => onFailure(error)))
    );
  })
);
var observer = (name2, transport, watch, sources, interval, read) => Effect10.gen(function* () {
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
        ended: Deferred2.makeUnsafe(),
        connection: newConnectionController()
      };
    } else {
      const previous = generation;
      generation = void 0;
      if (previous !== void 0)
        Deferred2.doneUnsafe(previous.ended, Effect10.void);
      if (event === "reconnecting") publishStale();
      else
        fail(
          Cause5.fail(closed2(name2, event)),
          previous !== void 0
        );
    }
    Queue2.offerUnsafe(lifecycle, void 0);
  };
  yield* Effect10.acquireRelease(
    Effect10.try({
      try: () => watch(notify),
      catch: () => closed2(name2, "disconnected")
    }),
    (stop) => Effect10.sync(stop)
  );
  yield* Effect10.forkScoped(
    Effect10.forever(
      Effect10.gen(function* () {
        const active = generation;
        if (active === void 0)
          return yield* Queue2.take(lifecycle);
        supervised = active;
        let lost = false;
        yield* Effect10.raceFirst(
          Deferred2.await(active.ended),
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
                generation: active
              });
            },
            (error) => {
              if (generation !== active) return;
              if (error instanceof WatchQueryClosed && error.reason === "session-closed")
                notify("session-closed");
              else if (lostWithConnection(error)) lost = true;
              else fail(Cause5.fail(error));
            }
          )
        ).pipe(
          Effect10.ensuring(
            Effect10.sync(() => {
              supervised = void 0;
            })
          ),
          Effect10.catchCause(
            (cause) => generation !== active ? Effect10.void : !lost ? Effect10.failCause(cause) : (
              // A source can end before the connection reports its drop. A
              // drop ends the generation (Stale, then a fresh one); without
              // one in time, the loss is final.
              Effect10.raceFirst(
                Deferred2.await(active.ended),
                Effect10.sleep(
                  Duration6.min(
                    interval,
                    lossGrace
                  )
                )
              ).pipe(
                Effect10.andThen(
                  Effect10.suspend(
                    () => generation === active ? Effect10.failCause(
                      cause
                    ) : Effect10.void
                  )
                )
              )
            )
          )
        );
      })
    ).pipe(
      Effect10.catchCause((cause) => Effect10.sync(() => fail(cause)))
    ),
    { startImmediately: true }
  );
  const emit = (state) => Effect10.suspend(() => {
    if (state._tag === "Stale") return Effect10.succeed(state);
    const next = Queue2.take(output).pipe(Effect10.flatMap(emit));
    if (state.generation !== generation || finished) return next;
    return Effect10.flatMap(sessionIsValid(transport), (valid) => {
      if (!valid) notify("session-closed");
      else if (state.generation === generation && !finished)
        return Effect10.succeed({
          _tag: "Current",
          value: state.value
        });
      return next;
    });
  });
  const states = Stream6.fromEffectRepeat(
    Queue2.take(output).pipe(Effect10.flatMap(emit))
  );
  return Stream6.concat(
    Stream6.succeed({ _tag: "Loading" }),
    states
  );
});
var makeWatchQuery = (transport, run2) => (statement, options, ...input) => Stream6.unwrap(
  Effect10.gen(function* () {
    const { name: name2, writes } = statement;
    const scopeError2 = (message) => new StatementScopeError({ statement: name2, message });
    if (writes !== false)
      return yield* Effect10.fail(
        scopeError2(
          "watchQuery requires a statement declared with writes: false"
        )
      );
    if (options.sources.length === 0)
      return yield* Effect10.fail(
        scopeError2(
          "watchQuery requires at least one live source"
        )
      );
    const interval = intervalOf(
      options.reconcileEvery ?? "30 seconds"
    );
    if (interval === void 0)
      return yield* Effect10.fail(
        scopeError2(
          "watchQuery reconcileEvery must be positive and finite"
        )
      );
    const watch = transport.watch;
    if (watch === void 0 || transport.live === void 0)
      return yield* Effect10.fail(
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
var bind = (statement, ...input) => ({
  statement,
  input: input[0] ?? {}
});
var SurrealClient = class extends Context2.Service()(
  "effect-surrealkit/SurrealClient"
) {
};
var make2 = (db, _options) => makeWith(sdkTransport(db));
var fromSurreal = Effect11.map(
  Effect11.context(),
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
      (recorder) => Effect11.gen(function* () {
        const request = yield* recorder.encode(
          Effect11.gen(function* () {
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
            Effect11.tryPromise({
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
          Effect11.gen(function* () {
            const slots = yield* countOf(
              statement.name,
              results,
              statement.slots,
              writes
            );
            return yield* decode(statement, slots, 0, writes);
          }).pipe(
            Effect11.mapError(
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
      (recorder) => Effect11.gen(function* () {
        if (statements.length === 0) return [];
        const request = yield* recorder.encode(
          Effect11.gen(function* () {
            const joined = yield* joinWith(
              statements.map(({ statement, input }) => ({
                statement,
                bindings: Effect11.suspend(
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
            Effect11.tryPromise({
              try: (signal) => transport.collect(request, signal),
              catch: (cause) => classify(name2, descriptors, cause)
            })
          ),
          options
        );
        return yield* recorder.decode(
          Effect11.gen(function* () {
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
          }).pipe(Effect11.mapError(decodeOutcome(name2, writes)))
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
var run = (statement, ...args) => Effect11.flatMap(
  Effect11.service(SurrealClient),
  (client) => client.run(statement, ...args)
);
var transaction = (statements, options) => Effect11.flatMap(
  Effect11.service(SurrealClient),
  (client) => client.transaction(statements, options)
);
var pipeline = (statements, options) => Effect11.flatMap(
  Effect11.service(SurrealClient),
  (client) => client.pipeline(statements, options)
);
var withTransaction = (effect, options) => Effect11.flatMap(
  Effect11.service(SurrealClient),
  (client) => withTransactionContext(client, effect, options)
);
var stream = (statement, ...input) => Stream7.unwrap(
  Effect11.map(
    Effect11.service(SurrealClient),
    (client) => client.stream(statement, ...input)
  )
);
var watchQuery = (statement, options, ...input) => Stream7.unwrap(
  Effect11.map(
    Effect11.service(SurrealClient),
    (client) => client.watchQuery(statement, options, ...input)
  )
);

// src/client/interactive.ts
var name = "withTransaction";
var commitDeadline = "30 seconds";
var activeTransaction = Context3.Reference(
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
  Effect12.interruptible(
    Effect12.tryPromise({
      try: () => handle.commit(),
      catch: commitError
    })
  ).pipe(
    Effect12.timeoutOrElse({
      duration: commitDeadline,
      orElse: () => Effect12.fail(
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
  Effect12.tryPromise({
    try: () => handle.cancel(),
    catch: (cause) => cause
  })
).pipe(
  Effect12.catch(
    () => Effect12.annotateCurrentSpan("effect_surrealkit.cancel_failed", true)
  )
);
var serverTime3 = (answers) => {
  let total;
  for (const { server } of answers) {
    if (server !== void 0)
      total = total === void 0 ? server : Duration7.sum(total, server);
  }
  return total;
};
var execute = (send, conflicts, requestName, statements, options) => recording(
  "interactive",
  requestName,
  (recorder) => Effect12.gen(function* () {
    if (statements.length === 0) return [];
    const request = yield* recorder.encode(
      Effect12.gen(function* () {
        const request2 = yield* joinWith(
          statements.map(({ statement, input }) => ({
            statement,
            bindings: Effect12.suspend(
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
      Effect12.tryPromise({
        try: (signal) => send(request, signal),
        catch: failureOf2
      })
    );
    const recordServer = ({ offset, slots, statement }) => recorder.server(
      statement.name,
      serverTime3(answers.slice(offset, offset + slots))
    );
    const failure = firstFailure(answers);
    if (failure !== void 0) {
      yield* Effect12.forEach(request.parts, recordServer, {
        discard: true
      });
      return yield* Effect12.fail(failureOf2(failure.error));
    }
    return yield* recorder.decode(
      Effect12.gen(function* () {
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
      Effect12.map(([value]) => value)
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
  Effect12.tryPromise({
    try: (signal) => begin(signal),
    catch: (cause) => isUnsupported(cause) ? unsupported2(cause) : requestError2(cause)
  })
);
var attempt = (begin, body, conflicts) => Effect12.uninterruptibleMask(
  (restore) => Effect12.gen(function* () {
    const handle = yield* beginTransaction(begin);
    let open = true;
    const send = (request, signal) => open ? handle.send(request, signal) : Promise.reject(
      new StatementScopeError({
        statement: request.parts[0]?.statement.name ?? name,
        message: "the interactive transaction has already ended"
      })
    );
    const tx = transactionClient(send, conflicts);
    const result = yield* Effect12.exit(
      restore(
        Effect12.suspend(() => body(tx)).pipe(
          Effect12.provideService(activeTransaction, true)
        )
      )
    );
    open = false;
    if (Exit4.isFailure(result)) {
      yield* cancel(handle);
      return yield* Effect12.failCause(result.cause);
    }
    yield* commit(handle).pipe(
      Effect12.tapError((error) => {
        if (error instanceof StatementConflict)
          conflicts?.add(error);
        return error instanceof TransactionOutcomeUnknown ? Effect12.void : cancel(handle);
      })
    );
    return result.value;
  })
);
var makeWithTransaction = (transport) => (body, options) => Effect12.gen(function* () {
  if ((yield* activeTransaction) || (yield* inTransactionScope))
    return yield* Effect12.fail(scopeError(name));
  const begin = transport.begin;
  if (begin === void 0) return yield* Effect12.fail(unsupported2());
  const retry = options?.retry;
  if (retry === void 0) return yield* attempt(begin, body);
  let conflicts;
  const run2 = Effect12.suspend(() => {
    conflicts = /* @__PURE__ */ new WeakSet();
    return attempt(begin, body, conflicts);
  });
  return yield* Effect12.retry(run2, {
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
  bulk: (statement, input, { atomic: _atomic, retry: _retry, ...options }) => tx.bulk(statement, input, options),
  pipeline: () => Effect12.fail(scopeError("pipeline")),
  withTransaction: () => Effect12.fail(scopeError(name)),
  stream: () => Stream8.fail(scopeError("stream")),
  live: () => Stream8.fail(scopeError("live")),
  liveScoped: () => Effect12.fail(scopeError("liveScoped")),
  watchQuery: () => Stream8.fail(scopeError("watchQuery"))
});
var withTransactionContext = (client, effect, options) => client.withTransaction(
  (tx) => Effect12.provideService(effect, SurrealClient, contextClient(tx)),
  options
);
var runOnTransaction = (tx, statement, ...args) => Effect12.gen(function* () {
  if (!isTransactionHandle(tx))
    return yield* Effect12.fail(
      new StatementScopeError({
        statement: "transaction.execute",
        message: "runOnTransaction requires the Effect transaction handle issued by the SDK."
      })
    );
  return yield* recordExecution(tx.execute(statement, ...args));
});
var scopedExecutor = (tx) => (statement, ...args) => recordExecution(tx.execute(statement, ...args));
var withScopedTransaction = (body, options) => Effect12.gen(function* () {
  if ((yield* activeTransaction) || (yield* inTransactionScope))
    return yield* Effect12.fail(scopeError("withScopedTransaction"));
  if ((yield* Effect12.serviceOption(Capability2.Transactions))._tag === "None")
    return yield* Effect12.fail(unsupported2());
  const db = yield* Surreal2;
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
  const word = /^\s*([A-Za-z]+)/u.exec(definition)?.[1];
  return word === void 0 ? "standard" : word.toLowerCase();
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
  runOnTransaction,
  withScopedTransaction,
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
  compareStore
};
//# sourceMappingURL=chunk-CJZDPQEQ.js.map