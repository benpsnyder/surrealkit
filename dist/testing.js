import {
  linkShape,
  shapeTables,
  tableName
} from "./chunk-SP3YJ77N.js";
import "./chunk-ZMDEVTBR.js";
import "./chunk-PF2PPADT.js";
import "./chunk-VZONF6WY.js";
import {
  SurrealClient,
  make as make2,
  makeWith,
  run
} from "./chunk-6NLEF2OP.js";
import "./chunk-6LS7V54M.js";
import {
  UnsupportedCapability,
  make,
  scanTopLevel,
  serverKind
} from "./chunk-YAHF3PFR.js";
import "./chunk-3SWEJO3L.js";
import {
  DEFAULT_HOLE_DELIMITERS,
  analyzeSync,
  lex
} from "./chunk-5WCP2KPG.js";
import {
  AnalyzeError
} from "./chunk-FBUMKT7I.js";
import "./chunk-PZ5AY32C.js";

// src/testing/constraints.ts
import { Effect, Schema } from "effect";
var table = "effect_surrealkit_constraint_check";
var index = `${table}_k`;
var write = (name, sql, slots = 1) => make({
  name,
  sql,
  params: {},
  result: Schema.Unknown,
  slots,
  writes: true,
  uniqueIndexes: [index]
});
var setup = write(
  "constraint check setup",
  `REMOVE TABLE IF EXISTS ${table}; DEFINE TABLE ${table} SCHEMALESS; DEFINE INDEX ${index} ON ${table} FIELDS k UNIQUE; CREATE ${table}:one SET k = 1 RETURN NONE;`,
  4
);
var duplicate = write(
  "constraint check duplicate",
  `CREATE ${table}:two SET k = 1 RETURN NONE;`
);
var existing = write(
  "constraint check existing",
  `CREATE ${table}:one SET k = 2 RETURN NONE;`
);
var cleanup = write(
  "constraint check cleanup",
  `REMOVE TABLE IF EXISTS ${table};`
);
var outcome = (statement) => run(statement).pipe(
  Effect.match({
    onFailure: (error) => error._tag,
    onSuccess: () => "success"
  })
);
var checkConstraintErrors = Effect.gen(function* () {
  yield* run(setup);
  const got = {
    duplicate: yield* outcome(duplicate),
    existing: yield* outcome(existing)
  };
  return {
    indexConflict: got.duplicate === "StatementIndexConflict",
    recordExists: got.existing === "StatementRecordExists",
    got
  };
}).pipe(Effect.ensuring(Effect.ignore(run(cleanup))));

// src/testing/database.ts
import { Context, Effect as Effect2, Layer } from "effect";
import {
  AccessName,
  Database as DatabaseName,
  Namespace,
  Surreal
} from "surrealdb";
import { SurrealClient as PromiseClient } from "surrealdb/promise";

// src/testing/errors.ts
import { Data } from "effect";
var TestingError = class extends Data.TaggedError("TestingError") {
};
var IndexExpectationError = class extends Data.TaggedError(
  "IndexExpectationError"
) {
};
var KeyRangeExpectationError = class extends Data.TaggedError(
  "KeyRangeExpectationError"
) {
};

// src/testing/database.ts
var TestDatabase = class extends Context.Service()(
  "effect-surrealkit/testing/TestDatabase"
) {
};
var messageOf = (cause) => cause instanceof Error ? cause.message : String(cause);
var fromConnection = (connection, scope) => ({
  connection,
  namespace: scope.namespace,
  database: scope.database,
  client: make2(connection),
  load: (schema) => Effect2.tryPromise({
    try: () => connection.query(schema).then(() => void 0),
    catch: (cause) => new TestingError({
      message: `the schema text failed: ${messageOf(cause)}`,
      cause
    })
  })
});
var provide = (database) => Layer.succeedContext(
  Context.make(TestDatabase, database).pipe(
    Context.add(SurrealClient, database.client)
  )
);
var layerFrom = (connection, scope) => provide(fromConnection(connection, scope));
var engineClient = (scope, storage = "memory", engine) => Effect2.gen(function* () {
  const { NodeEngine } = yield* nodeEngines;
  const layer = Surreal.layer({
    namespace: Namespace(scope.namespace),
    database: DatabaseName(scope.database)
  }).pipe(
    Layer.provideMerge(
      NodeEngine.layer({
        storage,
        ...engine !== void 0 && { engine }
      })
    )
  );
  return yield* Effect2.acquireRelease(
    Effect2.tryPromise({
      try: () => PromiseClient.connect(
        layer
      ),
      catch: (cause) => new TestingError({
        message: `the memory database did not start: ${messageOf(cause)}`,
        cause
      })
    }),
    (client) => Effect2.promise(
      () => client.close()
    )
  );
});
var INSTALL_ENGINE = "npm install --save-dev @surrealdb/node @surrealdb/node-native";
var nodeEngines = Effect2.tryPromise({
  try: () => import("@surrealdb/node"),
  catch: (cause) => new TestingError({
    message: `a memory database needs \`@surrealdb/node\` and \`@surrealdb/node-native\` installed (\`${INSTALL_ENGINE}\`): ${messageOf(cause)}`,
    cause
  })
});
var memory = (options = {}) => Effect2.gen(function* () {
  const scope = {
    namespace: options.namespace ?? "test",
    database: options.database ?? "test"
  };
  const db = yield* engineClient(scope, options.storage);
  const database = fromConnection(db, scope);
  if (options.schema !== void 0) yield* database.load(options.schema);
  return database;
});
var memoryLayer = (options = {}) => Layer.unwrap(Effect2.map(memory(options), provide));
var loadSchema = (schema) => Effect2.flatMap(
  Effect2.service(TestDatabase),
  (database) => database.load(schema)
);
var recordUser = (options) => Effect2.gen(function* () {
  const database = yield* Effect2.service(TestDatabase);
  const scope = {
    namespace: database.namespace,
    database: database.database
  };
  const { newSession } = database.connection;
  if (newSession === void 0) {
    return yield* Effect2.fail(
      new TestingError({
        message: "the connection has no second sessions for a record user"
      })
    );
  }
  const session = yield* Effect2.acquireRelease(
    Effect2.tryPromise({
      try: () => Reflect.apply(
        newSession,
        database.connection,
        []
      ),
      catch: (cause) => new TestingError({
        message: `no session for a record user: ${messageOf(cause)}`,
        cause
      })
    }),
    (opened) => Effect2.promise(() => Promise.resolve(opened.close()))
  );
  yield* Effect2.tryPromise({
    try: async () => {
      const names = {
        namespace: Namespace(scope.namespace),
        database: DatabaseName(scope.database)
      };
      await session.use(names);
      await session.signup({
        ...names,
        access: AccessName(options.access),
        variables: { ...options.variables }
      });
    },
    catch: (cause) => new TestingError({
      message: `the record user did not sign up through \`${options.access}\`: ${messageOf(cause)}`,
      cause
    })
  });
  return { session, client: make2(session) };
});

// src/testing/drift.ts
import { Effect as Effect3 } from "effect";
var nameOf = (value) => typeof value === "string" ? value : typeof value === "object" && value !== null && "name" in value && typeof value.name === "string" ? value.name : String(value);
var liveIdParts = (fields) => (fields.find((field) => field.name === "id")?.components ?? []).map(
  (component) => component.name ?? ""
);
var partsText = (parts) => parts.length === 0 ? "(none)" : `[${parts.join(", ")}]`;
var messageOf2 = (cause) => cause instanceof Error ? cause.message : String(cause);
var segmentsOf = (path) => {
  const segments = [];
  let current = "";
  let index2 = 0;
  while (index2 < path.length) {
    const char = path[index2] ?? "";
    const close = char === "`" ? "`" : char === "\u27E8" ? "\u27E9" : void 0;
    if (close !== void 0) {
      index2 += 1;
      while (index2 < path.length && path[index2] !== close) {
        if (path[index2] === "\\") index2 += 1;
        current += path[index2] ?? "";
        index2 += 1;
      }
      index2 += 1;
    } else if (char === ".") {
      segments.push(current);
      current = "";
      index2 += 1;
    } else {
      current += char;
      index2 += 1;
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
    for (const name of names) tables.add(name);
  }
  return [...tables].sort().join(" | ");
};
var liveEndpoints = (tables) => tables === void 0 || tables.length === 0 ? "any table" : tables.map(nameOf).sort().join(" | ");
var info = (sql) => Effect3.flatMap(
  Effect3.service(TestDatabase),
  (database) => Effect3.tryPromise({
    try: async () => {
      const results = await database.connection.query(
        sql
      );
      return results[results.length - 1];
    },
    catch: (cause) => new TestingError({
      message: `\`${sql}\` failed: ${messageOf2(cause)}`,
      cause
    })
  })
);
var compareTable = (declared, live, indexes, fields) => {
  const table2 = declared.name;
  const differences = [];
  const liveKind = (live.kind?.kind ?? "ANY").toLowerCase();
  if (declared.type !== void 0 && declared.type !== liveKind) {
    differences.push({
      kind: "table-kind",
      table: table2,
      declared: declared.type,
      live: liveKind,
      message: `\`${table2}\` is declared ${declared.type} and defined ${liveKind}`
    });
  }
  if (declared.edge !== void 0 && liveKind === "relation") {
    const enforced = live.kind?.enforced === true;
    if (declared.edge.enforced !== enforced) {
      differences.push({
        kind: "relation-enforced",
        table: table2,
        declared: declared.edge.enforced ? "ENFORCED" : "not ENFORCED",
        live: enforced ? "ENFORCED" : "not ENFORCED",
        message: `\`${table2}\` is declared ${declared.edge.enforced ? "ENFORCED" : "not ENFORCED"} and defined ${enforced ? "ENFORCED" : "not ENFORCED"}`
      });
    }
    for (const side of ["in", "out"]) {
      const want = endpoints(declared.edge[side]);
      const have = liveEndpoints(live.kind?.[side]);
      if (want !== have) {
        differences.push({
          kind: "relation-endpoints",
          table: table2,
          declared: `${side.toUpperCase()} ${want}`,
          live: `${side.toUpperCase()} ${have}`,
          message: `\`${table2}\` is declared ${side.toUpperCase()} ${want} and defined ${side.toUpperCase()} ${have}`
        });
      }
    }
  }
  const wantParts = partsText(declared.idParts ?? []);
  const haveParts = partsText(liveIdParts(fields));
  if (wantParts !== haveParts) {
    differences.push({
      kind: "id-parts",
      table: table2,
      declared: wantParts,
      live: haveParts,
      message: `the record id of \`${table2}\` is declared with the named parts ${wantParts} and defined with ${haveParts}`
    });
  }
  const byName = new Map(indexes.map((index2) => [index2.name, index2]));
  for (const [name, index2] of Object.entries(declared.indexes ?? {})) {
    const found = byName.get(name);
    if (found === void 0) {
      differences.push({
        kind: "missing-index",
        table: table2,
        index: name,
        declared: `${index2.type} on ${columnsText(index2.columns)}`,
        live: "(none)",
        message: `\`${table2}\` declares the ${index2.type} index \`${name}\`, which the database does not define`
      });
      continue;
    }
    const kind = indexKind(found.index ?? "");
    if (kind !== index2.type) {
      differences.push({
        kind: "index-kind",
        table: table2,
        index: name,
        declared: index2.type,
        live: kind,
        message: `the index \`${name}\` of \`${table2}\` is declared ${index2.type} and defined ${kind}`
      });
    }
    const columns = (found.cols ?? []).map(segmentsOf);
    if (columnsText(columns) !== columnsText(index2.columns)) {
      differences.push({
        kind: "index-fields",
        table: table2,
        index: name,
        declared: columnsText(index2.columns),
        live: columnsText(columns),
        message: `the index \`${name}\` of \`${table2}\` is declared on ${columnsText(index2.columns)} and defined on ${columnsText(columns)}`
      });
    }
  }
  return differences;
};
var schemaDrift = (store) => Effect3.gen(function* () {
  const db = yield* info(
    "INFO FOR DB STRUCTURE;"
  );
  const tables = new Map(
    (db?.tables ?? []).map((table2) => [table2.name, table2])
  );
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
    const structure = yield* info(
      `INFO FOR TABLE ${tableName(declared)} STRUCTURE;`
    );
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

// src/testing/explain.ts
import { Effect as Effect4, Schema as Schema2 } from "effect";
var indexesOf = (plan) => {
  const found = [];
  const visit = (node) => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    const { attributes, children, detail } = node;
    for (const index2 of [attributes?.index, detail?.plan?.index]) {
      if (typeof index2 === "string" && !found.includes(index2)) {
        found.push(index2);
      }
    }
    visit(children);
  };
  visit(plan);
  return found;
};
var walk = (plan, visit) => {
  if (Array.isArray(plan)) {
    for (const item of plan) walk(item, visit);
    return;
  }
  if (typeof plan !== "object" || plan === null) return;
  visit(plan);
  walk(plan.children, visit);
};
var keyRangesOf = (plan) => {
  const found = [];
  walk(plan, ({ operator, attributes }) => {
    const table2 = attributes?.table;
    if (operator !== "KeyRangeScan" || typeof table2 !== "string") return;
    const { key, range } = attributes ?? {};
    found.push({
      table: table2,
      ...typeof key === "string" && { key },
      ...typeof range === "string" && { range }
    });
  });
  return found;
};
var sourcesOf = (plan) => {
  const found = [];
  walk(plan, ({ operator, children }) => {
    if (typeof operator !== "string") return;
    if (Array.isArray(children) && children.length > 0) return;
    if (!found.includes(operator)) found.push(operator);
  });
  return found;
};
var explainable = (statement) => {
  const text = statement.sql.trim();
  if (statement.slots !== 1 || !/^SELECT\s/iu.test(text)) {
    throw new TypeError(
      `\`${statement.name}\` is not a single SELECT, so the engine has no plan of it to read`
    );
  }
  return `${text.slice(0, -1).trimEnd()} EXPLAIN;`;
};
var explain = (statement, input) => Effect4.suspend(() => {
  const plan = make({
    name: `explain ${statement.name}`,
    sql: explainable(statement),
    params: statement.params,
    result: Schema2.Unknown,
    // EXPLAIN plans the statement without running it.
    writes: false
  });
  return run(plan, input).pipe(
    Effect4.map((tree) => ({
      plan: tree,
      indexes: indexesOf(tree),
      keyRanges: keyRangesOf(tree)
    }))
  );
});
var expecting = (expected) => (statement, input, index2) => Effect4.flatMap(
  explain(statement, input),
  ({ indexes, plan }) => indexes.includes(index2) === (expected === "used") ? Effect4.void : Effect4.fail(
    new IndexExpectationError({
      statement: statement.name,
      index: index2,
      expected,
      used: indexes,
      plan,
      message: expected === "used" ? `\`${statement.name}\` does not read the index \`${index2}\`; its plan reads ${indexes.length === 0 ? "no index" : indexes.map((name) => `\`${name}\``).join(", ")}` : `\`${statement.name}\` reads the index \`${index2}\``
    })
  )
);
var expectIndex = expecting("used");
var expectNoIndex = expecting("unused");
var expectKeyRange = (statement, input, table2) => Effect4.flatMap(explain(statement, input), ({ keyRanges, plan }) => {
  if (keyRanges.some((range) => range.table === table2)) {
    return Effect4.void;
  }
  const sources = sourcesOf(plan);
  return Effect4.fail(
    new KeyRangeExpectationError({
      statement: statement.name,
      table: table2,
      keyRanges,
      sources,
      plan,
      message: `\`${statement.name}\` does not read \`${table2}\` by a range of its record ids; its plan reads rows from ${sources.length === 0 ? "no node it names" : sources.map((name) => `\`${name}\``).join(", ")}`
    })
  );
});

// src/testing/fake.ts
import { Layer as Layer2 } from "effect";
import {
  SurrealAlreadyExistsError,
  SurrealEncodeError,
  SurrealQueryError,
  SurrealServerInternalError,
  SurrealThrownError
} from "surrealdb";
var ReplyTypeId = "~effect-surrealkit/testing/Reply";
var result = (value) => ({
  [ReplyTypeId]: "result",
  value
});
var thrown = (message, options = {}) => ({
  [ReplyTypeId]: "throw",
  message,
  ...options.events !== void 0 && options.events.length > 0 && { events: options.events }
});
var conflict = () => ({ [ReplyTypeId]: "conflict" });
var indexConflict = (index2) => ({
  [ReplyTypeId]: "duplicate",
  index: index2
});
var recordExists = () => ({ [ReplyTypeId]: "exists" });
var failure = (message) => ({
  [ReplyTypeId]: "failure",
  message
});
var events = (messages) => ({
  [ReplyTypeId]: "events",
  messages
});
var unsupported = (feature) => ({
  [ReplyTypeId]: "unsupported",
  feature
});
var isReply = (value) => typeof value === "object" && value !== null && ReplyTypeId in value;
var sdkError = (message, fields = {}) => Object.assign(new Error(message), fields);
var sdkFeatures = {
  "interactive transaction": "transactions",
  "live query": "live",
  stream: "stream"
};
var server = (message) => ({
  code: -32e3,
  message,
  statement: void 0
});
var rejection = (reply) => {
  switch (reply[ReplyTypeId]) {
    case "throw":
      return reply.events === void 0 ? new SurrealThrownError({
        ...server(`An error occurred: ${reply.message}`),
        details: void 0
      }) : new SurrealServerInternalError({
        ...server(
          `${reply.events.map(
            (event) => `Error while processing event ${event}: `
          ).join("")}An error occurred: ${reply.message}`
        ),
        kind: "Internal",
        details: void 0
      });
    case "conflict":
      return new SurrealQueryError({
        ...server(
          "Transaction conflict: the transaction was retried but still conflicted"
        ),
        details: { kind: "TransactionConflict" }
      });
    case "duplicate":
      return new SurrealServerInternalError({
        ...server(
          `Database index \`${reply.index}\` already contains 'scripted value', with record \`scripted:record\``
        ),
        kind: "Internal",
        details: void 0
      });
    case "exists":
      return new SurrealAlreadyExistsError({
        ...server("Database record `scripted:record` already exists"),
        details: { kind: "Record", details: { id: "scripted:record" } }
      });
    case "failure":
      return sdkError(reply.message);
    case "unsupported":
      return new UnsupportedCapability(sdkFeatures[reply.feature]);
    default:
      return void 0;
  }
};
var control = /* @__PURE__ */ new Set(["BEGIN", "COMMIT", "CANCEL"]);
var sdkRefusal = (sql) => {
  let returned = false;
  for (const keyword of scanTopLevel(sql).keywords) {
    if (control.has(keyword)) {
      return new SurrealEncodeError({
        path: "queries[0]",
        cause: {
          reason: "transaction-control",
          index: 0,
          statement: keyword
        }
      });
    }
    if (returned) {
      return new SurrealEncodeError({
        path: "queries[0]",
        cause: { reason: "return-before-end", index: 0 }
      });
    }
    if (keyword === "RETURN") returned = true;
  }
  return void 0;
};
var success = (value) => ({ ok: true, value });
var firstSlot = (part) => part.offset + (part.slots === part.statement.slots + 2 ? 1 : 0);
var valueSlot = (part) => firstSlot(part) + part.statement.valueSlot - 1;
var requestContext = ({ mode, parts }, collected) => {
  if (mode === "query" && collected) return {};
  const names = parts.map(({ statement }) => statement.name).join(", ");
  return mode === "atomic" ? { transaction: `transaction(${names})` } : { pipeline: `pipeline(${names})` };
};
var scriptedTransport = (script) => {
  const calls = [];
  let transactions = 0;
  const entryFor = (name, bindings) => {
    const entry = script[name];
    return typeof entry === "function" ? entry(bindings) : entry;
  };
  const reply = ({ statement: { name }, bindings }, context) => {
    calls.push({ statement: name, bindings: { ...bindings }, ...context });
    if (!Object.hasOwn(script, name)) {
      return failure(`the scripted client has no reply for \`${name}\``);
    }
    const value = entryFor(name, bindings);
    return isReply(value) ? value : result(value);
  };
  const dispatch = async (request, signal, collected, interactive) => {
    signal.throwIfAborted();
    const context = interactive === void 0 ? requestContext(request, collected) : { interactive };
    const whole = collected || request.mode === "atomic" && interactive === void 0;
    if (request.mode === "atomic" && interactive === void 0) {
      const refused = sdkRefusal(request.sql);
      if (refused !== void 0) throw refused;
    }
    const size = request.parts.reduce(
      (size2, part) => Math.max(size2, part.offset + part.slots),
      0
    );
    const slots = Array.from({ length: size }, () => success(void 0));
    for (const part of request.parts) {
      try {
        const answer = reply(part, context);
        const error = rejection(answer);
        if (error !== void 0) throw error;
        slots[valueSlot(part)] = success(
          answer[ReplyTypeId] === "result" ? answer.value : void 0
        );
      } catch (error) {
        if (whole) throw error;
        slots[firstSlot(part)] = { ok: false, error };
      }
    }
    return slots;
  };
  const lifecycle = async (operation, context, statement = operation) => {
    calls.push({ statement, bindings: {}, operation, ...context });
    if (!Object.hasOwn(script, operation)) return;
    const answer = await entryFor(operation, {});
    if (isReply(answer)) {
      const error = rejection(answer);
      if (error !== void 0) throw error;
    }
  };
  const transport = {
    collect: async (request, signal) => {
      const slots = await dispatch(request, signal, true);
      return slots.map((slot) => {
        if (!slot.ok) throw slot.error;
        return slot.value;
      });
    },
    send: (request, signal) => dispatch(request, signal, false),
    stream: async function* (request, signal) {
      for (const part of request.parts) {
        signal.throwIfAborted();
        const answer = reply(part, {});
        const error = rejection(answer);
        if (error instanceof UnsupportedCapability) throw error;
        if (error !== void 0) {
          yield { kind: "error", slot: firstSlot(part), error };
          continue;
        }
        for (let slot = part.offset; slot < part.offset + part.slots; slot++) {
          if (slot === valueSlot(part) && answer[ReplyTypeId] === "result") {
            if (Array.isArray(answer.value)) {
              for (const value of answer.value) {
                signal.throwIfAborted();
                yield { kind: "row", slot, value };
              }
            } else {
              yield { kind: "value", slot, value: answer.value };
            }
          } else {
            yield { kind: "value", slot, value: void 0 };
          }
          yield { kind: "done", slot };
        }
      }
    },
    begin: async (signal) => {
      signal.throwIfAborted();
      const interactive = `transaction ${++transactions}`;
      await lifecycle("begin", { interactive });
      return {
        send: (request, signal2) => dispatch(request, signal2, false, interactive),
        commit: () => lifecycle("commit", { interactive }),
        cancel: () => lifecycle("cancel", { interactive })
      };
    },
    live: async (request, signal) => {
      signal.throwIfAborted();
      const [part] = request.parts;
      if (part === void 0)
        throw new Error("the scripted live query has no statement");
      const answer = reply(part, {});
      const error = rejection(answer);
      if (error !== void 0) throw error;
      if (answer[ReplyTypeId] !== "events") {
        throw new Error(
          `the scripted client needs events for \`${part.statement.name}\``
        );
      }
      let killed = false;
      return {
        messages: (async function* () {
          for (const message of answer.messages) {
            if (killed) return;
            yield message;
          }
        })(),
        kill: async () => {
          killed = true;
          await lifecycle("kill", {}, part.statement.name);
        }
      };
    }
  };
  return { transport, calls };
};
var fake = (script) => {
  const { transport, calls } = scriptedTransport(script);
  return Object.assign(makeWith(transport), { calls });
};
var fakeLayer = (script) => Layer2.succeed(SurrealClient, fake(script));

// src/testing/session.ts
import { Effect as Effect5 } from "effect";
import { BoundQuery, Surreal as Surreal2, SurrealQueryError as SurrealQueryError2 } from "surrealdb";
var forwardData = (target, key, {
  configurable = false,
  enumerable = false,
  writable = false
}) => {
  let method;
  let bound;
  return {
    configurable,
    enumerable,
    get: () => {
      const value = Reflect.get(target, key);
      if (typeof value !== "function") return value;
      if (value !== method) {
        method = value;
        bound = value.bind(target);
      }
      return bound;
    },
    ...writable && {
      set: (value) => {
        if (!Reflect.set(target, key, value)) {
          throw new TypeError(
            `Cannot write session property ${String(key)}`
          );
        }
      }
    }
  };
};
var forward = (target, overrides) => {
  const facade = Object.defineProperties(
    {},
    Object.getOwnPropertyDescriptors(overrides)
  );
  for (let owner = target; owner !== null && owner !== Object.prototype; owner = Object.getPrototypeOf(owner)) {
    for (const key of Reflect.ownKeys(owner)) {
      if (owner !== target && key === "constructor" || Object.hasOwn(facade, key))
        continue;
      const descriptor = Object.getOwnPropertyDescriptor(owner, key);
      if (descriptor === void 0) continue;
      if ("value" in descriptor) {
        Object.defineProperty(
          facade,
          key,
          forwardData(target, key, descriptor)
        );
        continue;
      }
      if (descriptor.get !== void 0)
        descriptor.get = descriptor.get.bind(target);
      if (descriptor.set !== void 0)
        descriptor.set = descriptor.set.bind(target);
      Object.defineProperty(facade, key, descriptor);
    }
  }
  return facade;
};
var server2 = (message) => ({
  code: -32e3,
  message,
  statement: void 0
});
var conflict2 = () => new SurrealQueryError2({
  ...server2(
    "Transaction conflict: Write conflict, retry the transaction."
  ),
  details: { kind: "TransactionConflict" }
});
var notExecuted = () => new SurrealQueryError2({
  ...server2("The query was not executed due to a failed transaction"),
  details: { kind: "NotExecuted" }
});
var statementTexts = (sql) => {
  const { tokens } = lex(sql, DEFAULT_HOLE_DELIMITERS);
  const texts = [];
  let depth = 0;
  let start = 0;
  let hasText = false;
  for (const token of tokens) {
    if (token.kind === "punct") {
      if (token.value === ";" && depth === 0) {
        if (hasText) texts.push(sql.slice(start, token.end));
        start = token.end;
        hasText = false;
        continue;
      }
      if ("([{".includes(token.value)) depth++;
      if (")]}".includes(token.value)) depth--;
    }
    hasText = true;
  }
  if (hasText) texts.push(sql.slice(start));
  return texts;
};
var conflictAnswers = (sql, marker) => {
  let texts;
  try {
    texts = statementTexts(sql);
  } catch (cause) {
    if (cause instanceof AnalyzeError)
      return [{ ok: false, error: conflict2() }];
    throw cause;
  }
  if (texts.length === 0) return [{ ok: false, error: conflict2() }];
  const matching = Math.max(
    0,
    texts.findIndex((text) => text.includes(marker))
  );
  return texts.map((_, index2) => ({
    ok: false,
    error: index2 === matching ? conflict2() : notExecuted()
  }));
};
var textOf = (query) => {
  if (typeof query === "string") return query;
  if (query instanceof BoundQuery) return query.query;
  if (Array.isArray(query)) return query.map(textOf).join("\n");
  return "";
};
var conflictingSession = (session, options) => {
  const { marker, times } = options;
  const matched = { count: 0 };
  const take = () => ++matched.count <= times;
  const matches = (query) => textOf(query).includes(marker);
  const overrides = (db) => ({
    query: (query, options2) => matches(query) && take() ? Effect5.fail(conflict2()) : Reflect.apply(db.query, db, [query, options2]),
    queryAnswers: (query, options2) => matches(query) && take() ? Effect5.succeed(conflictAnswers(textOf(query), marker)) : Reflect.apply(db.queryAnswers, db, [query, options2]),
    transaction: (queries, options2) => queries.some(matches) && take() ? Effect5.fail(conflict2()) : Reflect.apply(db.transaction, db, [queries, options2])
  });
  const wrap = (db) => Object.create(
    db,
    Object.fromEntries(
      Object.entries(overrides(db)).map(([key, value]) => [
        key,
        { value, enumerable: true }
      ])
    )
  );
  const runEffect = (program, options2) => session.runEffect(
    Effect5.flatMap(
      Effect5.service(Surreal2),
      (db) => Effect5.provideService(program, Surreal2, wrap(db))
    ),
    options2
  );
  return { session: forward(session, { runEffect }), matched };
};

// src/testing/verify.ts
import { Data as Data2, Effect as Effect6 } from "effect";
import { Surreal as Surreal3 } from "surrealdb";
var StatementVerificationError = class extends Data2.TaggedError(
  "StatementVerificationError"
) {
};
var DEFAULT_TIMEOUT_SECONDS = 10;
var engineOptions = (timeoutSeconds) => ({
  query_timeout: timeoutSeconds,
  capabilities: {
    scripting: false,
    guest_access: false,
    network_targets: false,
    functions: { allow: true, deny: ["http"] }
  }
});
var messageOf3 = (cause) => cause instanceof Error ? cause.message : String(cause);
var problem = (kind, file, text, at) => ({
  kind,
  file,
  ...at !== void 0 && at,
  text,
  message: `${file}${at === void 0 ? "" : `:${at.line}:${at.column}`}: ${text}`
});
var isTimeout = (error) => {
  for (let at = error, depth = 0; typeof at === "object" && at !== null && depth < 8; at = at.cause, depth++) {
    const { details } = at;
    const kind = serverKind(at) ?? at.kind;
    if (kind === "Query" && typeof details === "object" && details?.kind === "TimedOut")
      return true;
  }
  return false;
};
var timeoutProblem = (file, timeoutSeconds) => problem(
  "timeout",
  file,
  `the text did not finish within ${timeoutSeconds}s on an empty database with no bindings, so its result count was not verified`
);
var refusal = (file, cause, timeoutSeconds) => {
  if (isTimeout(cause)) return timeoutProblem(file, timeoutSeconds);
  const message = messageOf3(cause);
  const first = message.split("\n", 1)[0]?.trim() ?? "";
  if (!message.startsWith("Parse error"))
    return problem(
      "refused",
      file,
      `the engine did not run the text: ${first}`
    );
  const at = /-->\s*\[(\d+):(\d+)\]/u.exec(message);
  return problem(
    "parse",
    file,
    first,
    at === null ? void 0 : { line: Number(at[1]), column: Number(at[2]) }
  );
};
var judgeText = (text, sent, timeoutSeconds) => {
  if ("refused" in sent)
    return refusal(text.file, sent.refused, timeoutSeconds);
  const { responses } = sent;
  if (responses.some((r) => !r.success && isTimeout(r.error)))
    return timeoutProblem(text.file, timeoutSeconds);
  if (responses.length !== text.slots)
    return problem(
      "count",
      text.file,
      `the engine returned ${responses.length} results, the analyzer derived ${text.slots}`
    );
  return void 0;
};
var startEngine = (timeoutSeconds) => Effect6.gen(function* () {
  const db = yield* engineClient(
    { namespace: "verify", database: "verify" },
    "memory",
    engineOptions(timeoutSeconds)
  ).pipe(
    Effect6.mapError(
      (error) => new TestingError({
        message: error.message.replace(
          "the memory database",
          "the in-memory engine"
        ),
        cause: error.cause
      })
    )
  );
  const version = yield* Effect6.tryPromise({
    try: () => db.runEffect(
      Effect6.flatMap(Effect6.service(Surreal3), (s) => s.version)
    ),
    catch: (cause) => new TestingError({
      message: `the in-memory engine did not report its version: ${messageOf3(cause)}`,
      cause
    })
  });
  return {
    version: version.replace(/^surrealdb-/u, ""),
    send: (sql) => Promise.resolve(
      db.runEffect(
        Effect6.flatMap(
          Effect6.service(Surreal3),
          (s) => s.queryAnswers(sql)
        )
      )
    ).then(
      (answers) => answers.map(
        (answer) => answer.ok ? { success: true } : { success: false, error: answer.error }
      )
    )
  };
});
var verifyAnalysed = (texts, options) => Effect6.gen(function* () {
  const timeoutSeconds = options.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS;
  const engine = yield* startEngine(timeoutSeconds);
  const send = async (sql) => {
    try {
      return { responses: await engine.send(sql) };
    } catch (refused) {
      return { refused };
    }
  };
  const problems = yield* Effect6.promise(async () => {
    for (const { name, sql } of options.schema ?? []) {
      const sent = await send(sql);
      if ("refused" in sent)
        return [refusal(name, sent.refused, timeoutSeconds)];
      const failed = sent.responses.findIndex((r) => !r.success);
      const response = sent.responses[failed];
      if (response !== void 0 && !response.success)
        return [
          isTimeout(response.error) ? timeoutProblem(name, timeoutSeconds) : problem(
            "schema",
            name,
            `statement ${failed + 1} failed: ${response.error.message.split("\n", 1)[0]}`
          )
        ];
    }
    const found = [];
    for (const text of texts) {
      const judged = judgeText(
        text,
        await send(text.sql),
        timeoutSeconds
      );
      if (judged !== void 0) found.push(judged);
    }
    return found;
  });
  return { engine: engine.version, problems };
});
var verifyStatements = (input) => Effect6.gen(function* () {
  const sent = [];
  const notSent = [];
  const early = [];
  for (const scope of input.scopes) {
    for (const { name, sql } of scope.files) {
      const file = `${scope.name}/${name}.surql`;
      let analysis;
      try {
        analysis = analyzeSync(
          sql,
          input.holes === void 0 ? {} : { holes: input.holes }
        );
      } catch (cause) {
        early.push(
          problem(
            "analyzer",
            file,
            `the analyzer refused the text: ${messageOf3(cause)}`
          )
        );
        continue;
      }
      if (analysis.kind === "part" && analysis.holes.length === 0)
        sent.push({
          file,
          sql: analysis.sql,
          slots: analysis.slots
        });
      else notSent.push(file);
    }
  }
  const { engine, problems } = yield* Effect6.scoped(
    verifyAnalysed(sent, input)
  );
  const all = [...early, ...problems].sort(
    (a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : 0
  );
  if (all.length > 0)
    return yield* new StatementVerificationError({
      engine,
      problems: all,
      message: all.map((p) => p.message).join("\n")
    });
  return {
    engine,
    sent: sent.map((text) => text.file).sort(),
    notSent: notSent.sort()
  };
});
export {
  IndexExpectationError,
  KeyRangeExpectationError,
  StatementVerificationError,
  TestDatabase,
  TestingError,
  checkConstraintErrors,
  conflict,
  conflictingSession,
  events,
  expectIndex,
  expectKeyRange,
  expectNoIndex,
  explain,
  failure,
  fake,
  fakeLayer,
  fromConnection,
  indexConflict,
  indexesOf,
  keyRangesOf,
  layerFrom,
  loadSchema,
  memory,
  memoryLayer,
  recordExists,
  recordUser,
  result,
  schemaDrift,
  thrown,
  unsupported,
  verifyStatements
};
//# sourceMappingURL=testing.js.map