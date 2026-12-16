// src/changefeed/index.ts
import { Data, Effect as Effect2, Schema as Schema4 } from "effect";
import { equals, Surreal } from "surrealdb";

// src/statement/table.ts
import { escapeIdent as escapeIdent2 } from "surrealdb";

// src/internal/code.ts
var PACKAGE_NAME = "effect-surrealkit";
var RUNTIME_IMPORT = `import * as SurrealSchema from "${PACKAGE_NAME}"`;
var SDK_TYPE_IMPORT = 'import type * as Surreal from "surrealdb"';
var runtimeCode = (runtime, Type, extraImports = []) => ({
  runtime: `SurrealSchema.${runtime}`,
  Type,
  importDeclarations: [RUNTIME_IMPORT, SDK_TYPE_IMPORT, ...extraImports]
});

// src/internal/declare.ts
import {
  Effect,
  Schema,
  SchemaAST,
  SchemaGetter,
  SchemaIssue as SchemaIssue2,
  SchemaParser
} from "effect";

// src/internal/codecIssue.ts
import { SchemaIssue } from "effect";
var diagnostics = /* @__PURE__ */ new WeakMap();
var staticCodecIssue = (message) => {
  const issue = new SchemaIssue.InvalidValue({ message });
  diagnostics.set(issue, message);
  return issue;
};

// src/internal/declare.ts
var wrap = (inner, annotations) => {
  const preprocess = annotations.preprocess ?? ((input) => input);
  const parser = (before, refuse) => (typeParameters) => {
    const codec = Schema.make(
      typeParameters[0] ?? inner.ast
    );
    return (input, _ast, parseOptions) => {
      return refuse?.when(input) === true ? Effect.fail(staticCodecIssue(refuse.message)) : SchemaParser.decodeUnknownEffect(codec)(
        before(input),
        annotations.exact ? { ...parseOptions, onExcessProperty: "error" } : parseOptions
      );
    };
  };
  const declaration = {
    expected: annotations.expected,
    representation: {
      id: annotations.id,
      payload: annotations.payload ?? null
    },
    toCode: ({ typeParameters }) => annotations.code(
      typeParameters
    ),
    // Arbitraries and equivalences come from the wrapped codec.
    toCodecArbitrary: ({ typeParameters: [type] }) => annotations.arbitrary?.() ?? Schema.link()(type, {
      decode: identityGetter(),
      encode: identityGetter()
    }),
    toEquivalence: ([innerEquivalence]) => annotations.equivalence ?? innerEquivalence
  };
  return Schema.make(
    new SchemaAST.Declaration(
      [
        inner.ast,
        ...annotations.codeParameters?.map((schema) => schema.ast) ?? []
      ],
      parser(preprocess, annotations.refuse),
      declaration,
      void 0,
      void 0,
      void 0,
      void 0,
      parser((input) => input)
    )
  );
};
var identityGetter = () => SchemaGetter.transform((value) => value);
var isPlainObject = (value) => {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

// src/statement/row.ts
import { Schema as Schema3 } from "effect";
import { escapeIdent } from "surrealdb";

// src/row.ts
import { Option, Schema as Schema2, SchemaGetter as SchemaGetter2 } from "effect";
var stripNone = (value) => {
  if (value instanceof Set) {
    let changed2 = false;
    const next2 = /* @__PURE__ */ new Set();
    for (const element of value) {
      const stripped = stripNone(element);
      if (stripped !== element) changed2 = true;
      next2.add(stripped);
    }
    return changed2 ? next2 : value;
  }
  if (Array.isArray(value)) {
    let changed2 = false;
    const next2 = value.map((element) => {
      const stripped = stripNone(element);
      if (stripped !== element) changed2 = true;
      return stripped;
    });
    return changed2 ? next2 : value;
  }
  if (!isPlainObject(value)) return value;
  let changed = false;
  const next = {};
  for (const [key2, element] of Object.entries(value)) {
    if (element === void 0) {
      changed = true;
      continue;
    }
    const stripped = stripNone(element);
    if (stripped !== element) changed = true;
    next[key2] = stripped;
  }
  return changed ? next : value;
};
var NoneAsAbsent = (schema) => wrap(schema, {
  id: "effect-surrealkit/NoneAsAbsent",
  expected: "a SurrealDB row",
  preprocess: stripNone,
  code: ([inner]) => runtimeCode(
    `NoneAsAbsent(${inner?.runtime ?? ""})`,
    inner?.Type ?? "unknown"
  )
});

// src/statement/row.ts
var rowCodec = (schema) => NoneAsAbsent(schema);

// src/statement/table.ts
var tableName = (table) => /[⟩\\]/u.test(table.name) ? `\`${table.name.replace(/[\\`]/gu, (char) => `\\${char}`)}\`` : `\u27E8${table.name}\u27E9`;
var storedRow = (table) => rowCodec(table.select);

// src/changefeed/index.ts
var ChangefeedError = class extends Data.TaggedError("ChangefeedError") {
};
var fail = (reason) => Effect2.fail(new ChangefeedError({ reason }));
var key = (scope, table) => {
  const fields = [
    scope.endpoint,
    scope.namespace,
    scope.database,
    table,
    scope.principal,
    scope.policy,
    scope.schemaDigest,
    scope.generation,
    scope.consumer
  ];
  return fields.every(
    (value) => typeof value === "string" && value.trim().length > 0
  ) ? JSON.stringify(fields) : void 0;
};
var stampPattern = /^[1-9][0-9]{0,18}$/u;
var validStamp = (stamp) => stampPattern.test(stamp) && BigInt(stamp) <= 9223372036854775807n;
var checkpoint = (scope, table, stamp) => {
  const partition = key(scope, table.name);
  if (!partition) return fail("scope");
  if (typeof stamp !== "bigint" || !validStamp(String(stamp)))
    return fail("checkpoint");
  return Effect2.succeed({ format: 1, partition, stamp: String(stamp) });
};
var persisted = Schema4.Struct({
  format: Schema4.Literal(1),
  partition: Schema4.String,
  stamp: Schema4.String
});
var group = Schema4.Struct({
  versionstamp: Schema4.Union([Schema4.BigInt, Schema4.Number]),
  changes: Schema4.Array(Schema4.Unknown)
});
var page = Schema4.Array(group);
var decode = (codec, value) => Schema4.decodeUnknownEffect(codec)(value, {
  onExcessProperty: "error"
}).pipe(
  Effect2.mapError(() => new ChangefeedError({ reason: "malformed" }))
);
var asStamp = (v) => (typeof v === "bigint" || Number.isSafeInteger(v)) && validStamp(String(v)) ? String(v) : void 0;
var object = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var change = (table, original, value) => {
  if (!object(value)) return fail("malformed");
  if (Object.hasOwn(value, "define_table")) return fail("schema");
  const count = Object.keys(value).length;
  const row = storedRow(table);
  if (Object.hasOwn(value, "delete")) {
    const data = value.delete;
    if (count !== 1 || !object(data) || !Object.hasOwn(data, "id") || Object.keys(data).length !== (original ? 2 : 1))
      return fail("malformed");
    return Effect2.gen(function* () {
      const id = yield* decode(table.id, data.id);
      if (!original) return { _tag: "Delete", id };
      if (!object(data.original) || !equals(data.original.id, data.id))
        return yield* fail("malformed");
      const previous = yield* decode(row, data.original);
      return { _tag: "Delete", id, original: previous };
    });
  }
  if (!Object.hasOwn(value, "update")) return fail("malformed");
  const diff = Array.isArray(value.update);
  if (diff ? !original || count !== 2 || !Object.hasOwn(value, "current") : count !== 1)
    return fail("malformed");
  return decode(row, diff ? value.current : value.update).pipe(
    Effect2.map((decoded) => ({ _tag: "Upsert", row: decoded }))
  );
};
var poll = (feed, store) => Effect2.gen(function* () {
  const { table, definition, scope } = feed;
  const config = definition.changefeed;
  if (!config || !config.expiry || definition.name !== table.name)
    return yield* fail("schema");
  const partition = key(scope, table.name);
  if (!partition) return yield* fail("scope");
  const db = yield* Surreal;
  const check = Effect2.gen(function* () {
    const namespace = yield* db.namespace;
    const database = yield* db.database;
    const now = feed.current();
    if (!now || key(now, table.name) !== partition || key(scope, table.name) !== partition || namespace !== scope.namespace || database !== scope.database)
      return yield* fail("scope");
  });
  const qualified = Effect2.gen(function* () {
    yield* check;
    const version = yield* db.version;
    if (version !== "surrealdb-4.0.2" && version !== "4.0.2")
      return yield* fail("unsupported");
    yield* check;
  });
  yield* qualified;
  const saved = yield* store.load(partition);
  if (saved === void 0) return yield* fail("uninitialized");
  const previous = yield* decode(persisted, saved).pipe(
    Effect2.mapError(
      () => new ChangefeedError({ reason: "checkpoint" })
    )
  );
  if (previous.partition !== partition || !validStamp(previous.stamp))
    return yield* fail("checkpoint");
  yield* qualified;
  const slots = yield* db.query(
    `SHOW CHANGES FOR TABLE ${tableName(table)} SINCE ${previous.stamp} LIMIT 2`
  );
  yield* check;
  if (slots.length !== 1) return yield* fail("malformed");
  const groups = yield* decode(page, slots[0]);
  const [anchor, next] = groups;
  if (groups.length > 2) return yield* fail("malformed");
  if (!anchor || !anchor.changes.length || asStamp(anchor.versionstamp) !== previous.stamp)
    return yield* fail("continuity");
  if (!next) {
    yield* qualified;
    return { state: "idle", checkpoint: previous };
  }
  const stamp = asStamp(next.versionstamp);
  if (!stamp || BigInt(stamp) <= BigInt(previous.stamp) || !next.changes.length)
    return yield* fail("malformed");
  const changes = yield* Effect2.forEach(
    next.changes,
    (item) => change(table, config.includeOriginal, item)
  );
  const cursor = { format: 1, partition, stamp };
  yield* qualified;
  const result = yield* store.commit({ previous, next: cursor, changes });
  if (result !== "committed") return yield* fail("conflict");
  return { state: "advanced", checkpoint: cursor };
});
export {
  ChangefeedError,
  checkpoint,
  poll
};
//# sourceMappingURL=changefeed.js.map