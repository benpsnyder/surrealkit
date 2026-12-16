import {
  EMITTER_VERSION,
  FieldPermissions,
  PEER_VERSIONS,
  Permission,
  canonicalJson,
  decodeDocument,
  kindText,
  semanticProjection,
  storePin
} from "./chunk-XUMMKB5L.js";
import {
  SurrealClient,
  bind,
  bindLive,
  compareStore,
  fromSurreal,
  httpBulk,
  layer,
  layerSurreal,
  make,
  metrics,
  pipeline,
  run,
  runOnTransaction,
  stream,
  timed,
  transaction,
  watchQuery,
  withScopedTransaction,
  withTransaction
} from "./chunk-DHIIWRVS.js";
import {
  tableName
} from "./chunk-2VWXAVSM.js";
import "./chunk-BL6R5GQO.js";
import {
  BulkWriteError,
  LiveQueryClosed,
  StatementConflict,
  StatementDecodeError,
  StatementEmptyResult,
  StatementEncodeError,
  StatementIndexConflict,
  StatementRecordExists,
  StatementRequestError,
  StatementScopeError,
  StatementThrown,
  StatementUnexpectedThrow,
  StatementUnsupported,
  StatementWriteOutcomeError,
  TransactionOutcomeUnknown,
  WatchQueryClosed
} from "./chunk-FS7E2H2C.js";
import "./chunk-FSN235F6.js";
import "./chunk-FBUMKT7I.js";
import "./chunk-PZ5AY32C.js";

// src/client/store-layer.ts
import { Data, Effect, Option, Schema, Stream } from "effect";
import { Digest } from "effect/crypto";
import { Surreal } from "surrealdb";
var StoreSchemaChanged = class extends Data.TaggedError("StoreSchemaChanged") {
};
var StoreMetadataUnavailable = class extends Data.TaggedError(
  "StoreMetadataUnavailable"
) {
};
var changed = (reason) => new StoreSchemaChanged({ reason });
var missing = (reason) => new StoreMetadataUnavailable({ reason });
var hash = (render) => Effect.gen(function* () {
  const text = yield* Effect.try({
    try: render,
    catch: () => missing("digest")
  });
  const bytes = yield* Stream.make(text).pipe(
    Stream.encodeText,
    Stream.runHead
  );
  if (Option.isNone(bytes)) return yield* Effect.fail(missing("digest"));
  const service = yield* Digest.Digest;
  const hex = yield* service.digestHex(Digest.sha256, bytes.value);
  return `sha256:${hex}`;
}).pipe(
  Effect.provide(Digest.layerWebCrypto),
  Effect.catchDefect(() => Effect.fail(missing("digest")))
);
var database = Schema.Struct({
  functions: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      args: Schema.Array(Schema.Tuple([Schema.String, Schema.String])),
      returns: Schema.optionalKey(Schema.String),
      block: Schema.String,
      permissions: Permission,
      comment: Schema.optionalKey(Schema.String)
    })
  ),
  tables: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      kind: Schema.Struct({
        kind: Schema.String,
        in: Schema.optionalKey(Schema.Array(Schema.Unknown)),
        out: Schema.optionalKey(Schema.Array(Schema.Unknown)),
        enforced: Schema.optionalKey(Schema.Boolean)
      })
    })
  )
});
var liveField = Schema.StructWithRest(
  Schema.Struct({
    name: Schema.String,
    kind: Schema.optionalKey(Schema.String),
    permissions: Schema.optionalKey(FieldPermissions),
    readonly: Schema.optionalKey(Schema.Boolean),
    components: Schema.optionalKey(
      Schema.Array(
        Schema.Struct({
          name: Schema.String,
          kind: Schema.String,
          position: Schema.Number
        })
      )
    )
  }),
  [Schema.Record(Schema.String, Schema.Unknown)]
);
var tableStructure = Schema.Struct({
  events: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      when: Schema.String,
      body: Schema.Array(Schema.String),
      async: Schema.optionalKey(Schema.Boolean),
      retry: Schema.optionalKey(Schema.Number),
      maxdepth: Schema.optionalKey(Schema.Number),
      comment: Schema.optionalKey(Schema.String)
    }).pipe(Schema.encodeKeys({ body: "then" }))
  ),
  fields: Schema.Array(liveField),
  indexes: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      cols: Schema.optionalKey(Schema.Array(Schema.String)),
      index: Schema.optionalKey(Schema.String),
      comment: Schema.optionalKey(Schema.String)
    })
  )
});
var definitions = Schema.Record(Schema.String, Schema.String);
var dbText = Schema.Struct({ tables: definitions });
var tableText = Schema.Struct({ fields: definitions });
var read = (db, text, schema) => db.query(text).pipe(
  Effect.flatMap(([value]) => Schema.decodeUnknownEffect(schema)(value)),
  Effect.mapError(() => missing("catalog"))
);
function catalogKind(kind) {
  switch (kind.kind) {
    case "option":
      return {
        kind: "union",
        variants: [{ kind: "none" }, catalogKind(kind.item)]
      };
    case "array":
    case "set":
      return { ...kind, item: catalogKind(kind.item) };
    case "tuple":
      return { ...kind, items: kind.items.map(catalogKind) };
    case "union":
      return { ...kind, variants: kind.variants.map(catalogKind) };
    case "objectLiteral":
      return {
        ...kind,
        fields: kind.fields.map((field) => ({
          ...field,
          kind: catalogKind(field.kind)
        }))
      };
    default:
      return kind;
  }
}
function matchesFunction(fn, live) {
  const args = fn.args.map((arg) => [
    arg.name,
    kindText(
      catalogKind(
        arg.optional && arg.kind.kind !== "none" ? { kind: "option", item: arg.kind } : arg.kind
      )
    )
  ]);
  return live.block === fn.block && live.permissions === fn.permissions && live.comment === fn.comment && live.returns === (fn.returns ? kindText(catalogKind(fn.returns)) : void 0) && canonicalJson(live.args) === canonicalJson(args);
}
var keyProperties = /* @__PURE__ */ new Set([
  "name",
  "table",
  "kind",
  "readonly",
  "permissions",
  "components"
]);
function checkId(table, id) {
  const key = table.idKey;
  if (!key) return id ? changed("catalog") : void 0;
  if (!id?.kind || !id.permissions || id.readonly === void 0)
    return missing("catalog");
  if (id.kind !== kindText(catalogKind(key)) || id.readonly || Object.values(id.permissions).some((rule) => rule !== true) || Object.keys(id).some((name) => !keyProperties.has(name)))
    return changed("catalog");
  if (id.components?.some((component, position) => {
    const item = key.kind === "tuple" ? key.items[position] : void 0;
    return !item || component.position !== position || component.kind !== kindText(catalogKind(item));
  }))
    return changed("catalog");
  return void 0;
}
var checkFields = (db, table) => Effect.gen(function* () {
  const name = tableName(table);
  const actual = yield* read(db, `INFO FOR TABLE ${name};`, tableText);
  const wanted = table.fields.map((field) => field.define);
  if (wanted.some((text) => !text))
    return yield* Effect.fail(missing("catalog"));
  const found = Object.entries(actual.fields).filter(([name2]) => name2 !== "id").map(([, text]) => text);
  if (canonicalJson(found.sort()) !== canonicalJson(wanted.sort()))
    return yield* Effect.fail(changed("catalog"));
  const structure = yield* read(
    db,
    `INFO FOR TABLE ${name} STRUCTURE;`,
    tableStructure
  );
  const issue = checkId(
    table,
    structure.fields.find((field) => field.name === "id")
  );
  if (issue) return yield* Effect.fail(issue);
  if (structure.events.length !== table.events.length)
    return yield* Effect.fail(changed("catalog"));
  for (const event of table.events) {
    const actual2 = structure.events.find(
      (other) => other.name === event.name
    );
    if (!actual2 || actual2.when !== event.when || (actual2.async ?? false) !== event.async || actual2.retry !== event.retry || actual2.maxdepth !== event.maxDepth || actual2.comment !== event.comment || canonicalJson(actual2.body) !== canonicalJson(event.then))
      return yield* Effect.fail(changed("catalog"));
  }
  if (structure.indexes.length !== table.indexes.length)
    return yield* Effect.fail(changed("catalog"));
  for (const index of table.indexes) {
    const live = structure.indexes.find(
      (entry) => entry.name === index.name
    );
    if (!live || (live.index ?? "") !== index.clause || live.comment !== index.comment)
      return yield* Effect.fail(changed("catalog"));
  }
  return structure;
});
var checkCatalog = (db, store, doc) => Effect.gen(function* () {
  if (doc.diagnostics.some(
    (diagnostic) => diagnostic.code === "field-id-clauses-ignored"
  ))
    return yield* Effect.fail(missing("catalog"));
  const info = yield* read(db, "INFO FOR DB STRUCTURE;", database);
  if (info.functions.length !== doc.functions.length || doc.functions.some(
    (fn) => !info.functions.some(
      (other) => `fn::${other.name}` === fn.name && matchesFunction(fn, other)
    )
  ))
    return yield* Effect.fail(changed("catalog"));
  const listed = yield* read(db, "INFO FOR DB;", dbText);
  const tables = Object.keys(listed.tables).filter(
    (name) => !name.startsWith("__")
  );
  if (tables.length !== doc.tables.length)
    return yield* Effect.fail(changed("catalog"));
  const structures = /* @__PURE__ */ new Map();
  for (const table of doc.tables) {
    if (!table.define) return yield* Effect.fail(missing("catalog"));
    if (listed.tables[table.name] !== table.define)
      return yield* Effect.fail(changed("catalog"));
    structures.set(tableName(table), yield* checkFields(db, table));
  }
  const differences = yield* compareStore(store, info.tables, (name) => {
    const value = structures.get(name);
    return value === void 0 ? Effect.fail(changed("catalog")) : Effect.succeed(value);
  });
  if (differences.length) return yield* Effect.fail(changed("catalog"));
});
function verifyProfile(manifest, doc, live) {
  if (manifest.emitter.version !== EMITTER_VERSION || manifest.peers.surrealdb !== PEER_VERSIONS.surrealdb || manifest.peers.effect !== PEER_VERSIONS.effect)
    return changed("pin");
  const version = /^(?:surrealdb-)?((\d+\.\d+)\.\d+)(?:\+[^ ]+)?$/u.exec(
    live
  );
  if (!version) return missing("engine");
  const { engine, adapter } = doc.provenance;
  if (engine.version !== version[1] || engine.version !== manifest.source.engine || adapter !== `structure-${version[2]}` || adapter !== manifest.source.adapter)
    return changed("engine");
  return void 0;
}
var checkStore = (store, manifest, pin, observation) => Effect.gen(function* () {
  const db = yield* Surreal;
  const doc = yield* observation.pipe(
    Effect.flatMap(decodeDocument),
    Effect.mapError(() => missing("snapshot"))
  );
  const { source } = doc.provenance;
  if (source.kind !== "introspect")
    return yield* Effect.fail(missing("snapshot"));
  const namespace = yield* db.namespace;
  const database2 = yield* db.database;
  if (!namespace || !database2)
    return yield* Effect.fail(missing("scope"));
  if (namespace !== source.namespace || database2 !== source.database)
    return yield* Effect.fail(changed("scope"));
  const live = yield* db.version.pipe(
    Effect.mapError(() => missing("engine"))
  );
  const problem = verifyProfile(manifest, doc, live);
  if (problem) return yield* Effect.fail(problem);
  const digest = yield* hash(
    () => canonicalJson(semanticProjection({ ...doc }))
  );
  if (digest !== doc.semanticDigest || digest !== manifest.semanticDigest)
    return yield* Effect.fail(changed("digest"));
  if (store.name !== manifest.store || (yield* hash(() => storePin(manifest, doc))) !== pin)
    return yield* Effect.fail(changed("pin"));
  yield* checkCatalog(db, store, doc);
  if ((yield* db.namespace) !== namespace || (yield* db.database) !== database2)
    return yield* Effect.fail(changed("scope"));
  return store;
});
export {
  BulkWriteError,
  LiveQueryClosed,
  StatementConflict,
  StatementDecodeError,
  StatementEmptyResult,
  StatementEncodeError,
  StatementIndexConflict,
  StatementRecordExists,
  StatementRequestError,
  StatementScopeError,
  StatementThrown,
  StatementUnexpectedThrow,
  StatementUnsupported,
  StatementWriteOutcomeError,
  StoreMetadataUnavailable,
  StoreSchemaChanged,
  SurrealClient,
  TransactionOutcomeUnknown,
  WatchQueryClosed,
  bind,
  bindLive,
  checkStore,
  fromSurreal,
  httpBulk,
  layer,
  layerSurreal,
  make,
  metrics,
  pipeline,
  run,
  runOnTransaction,
  stream,
  timed,
  transaction,
  watchQuery,
  withScopedTransaction,
  withTransaction
};
//# sourceMappingURL=client.js.map