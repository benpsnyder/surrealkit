// src/emitter/canonical.ts
var canonicalJson = (value) => {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "string":
      return JSON.stringify(value);
    case "number":
      if (!Number.isInteger(value) || Object.is(value, -0)) {
        throw new TypeError(
          `schema documents contain only integers; found ${value}`
        );
      }
      return String(value);
    case "object": {
      if (Array.isArray(value)) {
        return `[${value.map(canonicalJson).join(",")}]`;
      }
      const record = value;
      const keys = Object.keys(record).sort();
      return `{${keys.filter((key) => record[key] !== void 0).map(
        (key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`
      ).join(",")}}`;
    }
    default:
      throw new TypeError(`cannot canonicalise a ${typeof value}`);
  }
};
var omit = (value, keys) => Object.fromEntries(
  Object.entries(value).filter(([key]) => !keys.includes(key))
);
var semanticProjection = (document) => {
  const projected = omit(document, [
    "semanticDigest",
    "provenance",
    "diagnostics"
  ]);
  const tables = projected.tables;
  if (!Array.isArray(tables)) return projected;
  return {
    ...projected,
    tables: tables.map((table) => {
      const fields = Array.isArray(table.fields) ? table.fields : [];
      return {
        ...omit(table, ["define"]),
        fields: fields.map((field) => {
          const next = omit(field, ["define"]);
          if (typeof field.value === "object" && field.value !== null) {
            next.value = omit(
              field.value,
              ["readsInput"]
            );
          }
          if (typeof field.assert === "object" && field.assert !== null) {
            next.assert = omit(
              field.assert,
              ["recognized"]
            );
          }
          return next;
        })
      };
    })
  };
};
var semanticDigest = (document, sha256Hex) => `sha256:${sha256Hex(canonicalJson(semanticProjection(document)))}`;

// src/emitter/document.ts
import { Data, Effect, Schema, SchemaIssue } from "effect";
var Name = Schema.String.check(Schema.isMinLength(1));
var Expr = Schema.String;
var Path = Schema.Array(Name).check(Schema.isMinLength(1));
var Names = Schema.Array(Name);
var NonNegativeInt = Schema.Number.check(
  Schema.isInt(),
  Schema.isGreaterThanOrEqualTo(0)
);
var Permission = Schema.Union([Schema.Boolean, Expr]);
var TablePermissions = Schema.Struct({
  select: Permission,
  create: Permission,
  update: Permission,
  delete: Permission
});
var FieldPermissions = Schema.Struct({
  select: Permission,
  create: Permission,
  update: Permission
});
var PrimitiveKindName = Schema.Literals([
  "any",
  "none",
  "null",
  "bool",
  "int",
  "float",
  "decimal",
  "number",
  "string",
  "datetime",
  "duration",
  "uuid",
  "bytes",
  "regex",
  "range",
  "function",
  "object"
]);
var GeometryType = Schema.Literals([
  "collection",
  "line",
  "multiline",
  "multipoint",
  "multipolygon",
  "point",
  "polygon"
]);
var LiteralType = Schema.Literals([
  "string",
  "int",
  "float",
  "decimal",
  "bool",
  "duration"
]);
var KindRef = Schema.suspend(() => KindSchema);
var LiteralKindSchema = Schema.Struct({
  kind: Schema.Literal("literal"),
  type: LiteralType,
  value: Schema.Union([Schema.String, Schema.Boolean])
}).check(
  Schema.makeFilter(
    (literal) => literal.type === "bool" === (typeof literal.value === "boolean") || "a bool literal has a boolean value; every other literal a string"
  )
);
var KindSchema = Schema.Union([
  Schema.Struct({ kind: PrimitiveKindName }),
  Schema.Struct({ kind: Schema.Literal("record"), tables: Names }),
  Schema.Struct({ kind: Schema.Literal("table"), tables: Names }),
  Schema.Struct({ kind: Schema.Literal("file"), buckets: Names }),
  Schema.Struct({
    kind: Schema.Literal("geometry"),
    types: Schema.Array(GeometryType)
  }),
  Schema.Struct({
    kind: Schema.Literal("array"),
    item: KindRef,
    length: Schema.optionalKey(NonNegativeInt)
  }),
  Schema.Struct({
    kind: Schema.Literal("set"),
    item: KindRef,
    length: Schema.optionalKey(NonNegativeInt)
  }),
  Schema.Struct({
    kind: Schema.Literal("tuple"),
    items: Schema.Array(KindRef)
  }),
  Schema.Struct({
    kind: Schema.Literal("objectLiteral"),
    fields: Schema.Array(
      Schema.Struct({
        name: Name,
        kind: KindRef,
        optional: Schema.Boolean
      })
    )
  }),
  LiteralKindSchema,
  Schema.Struct({ kind: Schema.Literal("option"), item: KindRef }),
  Schema.Struct({
    kind: Schema.Literal("union"),
    variants: Schema.Array(KindRef).check(Schema.isMinLength(2))
  }),
  Schema.Struct({ kind: Schema.Literal("unknown"), source: Schema.String })
]);
var Bound = Schema.Struct({
  value: Schema.String.check(Schema.isMinLength(1)),
  inclusive: Schema.Boolean
});
var Refinement = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("literals"),
    values: Schema.Array(LiteralKindSchema).check(Schema.isMinLength(1))
  }),
  Schema.Struct({
    type: Schema.Literal("range"),
    valueKind: Schema.Literals(["int", "float", "decimal", "duration"]),
    min: Schema.optionalKey(Bound),
    max: Schema.optionalKey(Bound)
  }),
  Schema.Struct({
    type: Schema.Literal("length"),
    target: Schema.Literals(["string", "array"]),
    min: Schema.optionalKey(NonNegativeInt),
    max: Schema.optionalKey(NonNegativeInt)
  }),
  Schema.Struct({ type: Schema.Literal("email") })
]);
var Field = Schema.Struct({
  path: Path,
  kind: Schema.optionalKey(KindSchema),
  optional: Schema.Boolean,
  flexible: Schema.Boolean,
  readonly: Schema.Boolean,
  inline: Schema.Boolean,
  default: Schema.optionalKey(
    Schema.Struct({
      mode: Schema.Literals(["create", "always"]),
      expr: Expr
    })
  ),
  value: Schema.optionalKey(
    Schema.Struct({ expr: Expr, readsInput: Schema.Boolean })
  ),
  computed: Schema.optionalKey(Schema.Struct({ expr: Expr })),
  assert: Schema.optionalKey(
    Schema.Struct({
      expr: Expr,
      recognized: Schema.optionalKey(
        Schema.Array(Refinement).check(Schema.isMinLength(1))
      )
    })
  ),
  reference: Schema.optionalKey(
    Schema.Union([
      Schema.Struct({
        onDelete: Schema.Literals([
          "reject",
          "ignore",
          "cascade",
          "unset"
        ])
      }),
      Schema.Struct({ onDelete: Schema.Literal("then"), expr: Expr })
    ])
  ),
  permissions: FieldPermissions,
  comment: Schema.optionalKey(Schema.String),
  define: Schema.optionalKey(Schema.String)
});
var Index = Schema.Struct({
  name: Name,
  columns: Schema.Array(Path),
  type: Schema.Literals([
    "standard",
    "unique",
    "fulltext",
    "hnsw",
    "diskann",
    "count"
  ]),
  clause: Schema.String,
  fulltext: Schema.optionalKey(
    Schema.Struct({ analyzer: Name, highlights: Schema.Boolean })
  ),
  vector: Schema.optionalKey(
    Schema.Struct({
      dimension: Schema.Number.check(
        Schema.isInt(),
        Schema.isGreaterThanOrEqualTo(1)
      ),
      distance: Name,
      elementType: Name
    })
  ),
  where: Schema.optionalKey(Expr),
  comment: Schema.optionalKey(Schema.String)
});
var Event = Schema.Struct({
  name: Name,
  when: Expr,
  // biome-ignore lint/suspicious/noThenProperty: the contract names the event body `then`
  then: Schema.Array(Expr).check(Schema.isMinLength(1)),
  async: Schema.Boolean,
  retry: Schema.optionalKey(NonNegativeInt),
  maxDepth: Schema.optionalKey(NonNegativeInt),
  comment: Schema.optionalKey(Schema.String)
});
var TableType = Schema.Union([
  Schema.Struct({ kind: Schema.Literals(["normal", "any"]) }),
  Schema.Struct({
    kind: Schema.Literal("relation"),
    in: Names,
    out: Names,
    enforced: Schema.Boolean,
    lightweight: Schema.Boolean
  })
]);
var Table = Schema.Struct({
  name: Name,
  type: TableType,
  schemafull: Schema.Boolean,
  drop: Schema.Boolean,
  view: Schema.optionalKey(Schema.Struct({ select: Expr })),
  changefeed: Schema.optionalKey(
    Schema.Struct({
      expiry: Schema.String.check(Schema.isMinLength(1)),
      includeOriginal: Schema.Boolean
    })
  ),
  permissions: TablePermissions,
  idKey: Schema.optionalKey(KindSchema),
  /**
   * The names of the parts of the record id, in position order, when
   * `DEFINE FIELD id` names them (`TYPE [city: string, at: datetime]`,
   * SurrealDB 4.0): `idKey` is then a tuple with one item for each name.
   */
  idKeyNames: Schema.optionalKey(
    Schema.Array(
      Schema.String.check(Schema.isPattern(/^[A-Za-z_][A-Za-z0-9_]*$/))
    ).check(Schema.isMinLength(1))
  ),
  comment: Schema.optionalKey(Schema.String),
  fields: Schema.Array(Field),
  indexes: Schema.Array(Index),
  events: Schema.Array(Event),
  define: Schema.optionalKey(Schema.String)
});
var FunctionArg = Schema.Struct({
  name: Name,
  kind: KindSchema,
  optional: Schema.Boolean,
  omittable: Schema.Boolean
});
var SurrealFunction = Schema.Struct({
  name: Schema.String.check(Schema.isPattern(/^fn::/)),
  args: Schema.Array(FunctionArg),
  returns: Schema.optionalKey(KindSchema),
  block: Expr,
  permissions: Permission,
  comment: Schema.optionalKey(Schema.String)
});
var Durations = Schema.Struct({
  grant: Schema.optionalKey(Schema.String),
  token: Schema.optionalKey(Schema.String),
  session: Schema.optionalKey(Schema.String)
});
var Middleware = Schema.Array(
  Schema.Struct({ name: Name, args: Schema.Array(Schema.String) })
);
var Sha256Hex = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/));
var Provenance = Schema.Struct({
  generator: Schema.Struct({
    name: Schema.Literal("surrealkit"),
    version: Schema.String.check(Schema.isMinLength(1)),
    commit: Schema.optionalKey(
      Schema.String.check(Schema.isPattern(/^[0-9a-f]{7,40}$/))
    )
  }),
  engine: Schema.Struct({
    version: Schema.String.check(
      Schema.isPattern(/^[0-9]+\.[0-9]+\.[0-9]+$/)
    ),
    build: Schema.optionalKey(Schema.String.check(Schema.isMinLength(1))),
    mode: Schema.Literals(["embedded", "remote"])
  }),
  adapter: Schema.Literals([
    "structure-3.2",
    "structure-3.3",
    "structure-4.0"
  ]),
  source: Schema.Union([
    Schema.Struct({
      kind: Schema.Literal("compile"),
      modules: Names,
      files: Schema.Array(
        Schema.Struct({
          path: Schema.String.check(Schema.isPattern(/^[^\\]+$/)),
          sha256: Sha256Hex
        })
      )
    }),
    Schema.Struct({
      kind: Schema.Literal("introspect"),
      namespace: Schema.String,
      database: Schema.String
    })
  ]),
  capabilities: Schema.optionalKey(
    Schema.Struct({
      experimental: Names,
      network: Schema.Boolean
    })
  )
});
var Diagnostic = Schema.Struct({
  severity: Schema.Literals(["error", "warning", "info"]),
  code: Schema.String.check(
    Schema.isPattern(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/)
  ),
  table: Schema.optionalKey(Name),
  field: Schema.optionalKey(Path),
  function: Schema.optionalKey(
    Schema.String.check(Schema.isPattern(/^fn::/))
  ),
  source: Schema.String,
  span: Schema.optionalKey(
    Schema.Struct({ start: NonNegativeInt, end: NonNegativeInt })
  ),
  reason: Schema.String.check(Schema.isMinLength(1))
});
var verify = Schema.Struct({ alg: Schema.String });
var verifyUrl = Schema.Struct({ url: Schema.String });
var SchemaDocument = Schema.Struct({
  version: Schema.Literal(2),
  semanticDigest: Schema.String.check(
    Schema.isPattern(/^sha256:[0-9a-f]{64}$/)
  ),
  provenance: Provenance,
  tables: Schema.Array(Table),
  functions: Schema.Array(SurrealFunction),
  params: Schema.Array(
    Schema.Struct({
      name: Schema.String.check(Schema.isPattern(/^[^$]/)),
      value: Schema.String,
      permissions: Permission,
      comment: Schema.optionalKey(Schema.String)
    })
  ),
  accesses: Schema.Array(
    Schema.Struct({
      name: Name,
      method: Schema.Literals(["record", "jwt", "bearer"]),
      signup: Schema.optionalKey(Expr),
      signin: Schema.optionalKey(Expr),
      authenticate: Schema.optionalKey(Expr),
      refresh: Schema.optionalKey(Schema.Boolean),
      verify: Schema.optionalKey(Schema.Union([verify, verifyUrl])),
      subject: Schema.optionalKey(Schema.Literals(["record", "user"])),
      durations: Durations,
      comment: Schema.optionalKey(Schema.String)
    })
  ),
  analyzers: Schema.Array(
    Schema.Struct({
      name: Name,
      function: Schema.optionalKey(
        Schema.String.check(Schema.isPattern(/^fn::/))
      ),
      tokenizers: Schema.Array(Schema.String),
      filters: Schema.Array(Schema.String),
      comment: Schema.optionalKey(Schema.String)
    })
  ),
  sequences: Schema.Array(
    Schema.Struct({
      name: Name,
      batch: Schema.String.check(Schema.isPattern(/^[0-9]+$/)),
      start: Schema.String.check(Schema.isPattern(/^-?[0-9]+$/)),
      timeout: Schema.optionalKey(Schema.String)
    })
  ),
  buckets: Schema.Array(
    Schema.Struct({
      name: Name,
      backend: Schema.String,
      readonly: Schema.Boolean,
      permissions: Permission,
      comment: Schema.optionalKey(Schema.String)
    })
  ),
  apis: Schema.Array(
    Schema.Struct({
      path: Schema.String.check(Schema.isPattern(/^\//)),
      actions: Schema.Array(
        Schema.Struct({
          methods: Schema.Array(
            Schema.Literals([
              "delete",
              "get",
              "patch",
              "post",
              "put",
              "trace"
            ])
          ).check(Schema.isMinLength(1)),
          middleware: Middleware,
          permissions: Permission,
          action: Expr
        })
      ),
      middleware: Middleware,
      permissions: Permission,
      comment: Schema.optionalKey(Schema.String)
    })
  ),
  modules: Schema.Array(
    Schema.Struct({
      name: Schema.String.check(Schema.isPattern(/^mod::/)),
      executable: Schema.Struct({
        type: Schema.String,
        bucket: Schema.optionalKey(Schema.String),
        key: Schema.optionalKey(Schema.String)
      }),
      permissions: Permission,
      comment: Schema.optionalKey(Schema.String)
    })
  ),
  configs: Schema.Array(
    Schema.Union([
      Schema.Struct({
        type: Schema.Literal("graphql"),
        tables: Schema.String,
        functions: Schema.String
      }),
      Schema.Struct({
        type: Schema.Literal("api"),
        middleware: Middleware,
        permissions: Permission
      })
    ])
  ),
  users: Schema.Array(
    Schema.Struct({
      name: Name,
      roles: Schema.Array(Schema.String),
      durations: Durations,
      comment: Schema.optionalKey(Schema.String)
    })
  ),
  diagnostics: Schema.Array(Diagnostic)
});
var RESERVED_PART_NAMES = ["id", "in", "out"];
var keyPartsProblem = (table) => {
  const names = table.idKeyNames;
  if (names === void 0) return void 0;
  const key = table.idKey;
  if (key === void 0 || key.kind !== "tuple")
    return "names the parts of a record id whose kind (idKey) is not a tuple";
  if (key.items.length !== names.length)
    return `names ${names.length} part(s) of a record id that has ${key.items.length}`;
  const repeated = names.find((name, index) => names.indexOf(name) < index);
  if (repeated !== void 0) return `names the part \`${repeated}\` twice`;
  const reserved = names.find((name) => RESERVED_PART_NAMES.includes(name));
  if (reserved !== void 0)
    return `names a part \`${reserved}\`, which every record already has`;
  const stored = names.find(
    (name) => table.fields.some((field) => field.path[0] === name)
  );
  if (stored !== void 0)
    return `names the part \`${stored}\`, which is also a stored field`;
  if (table.type.kind === "relation")
    return "names the parts of the record id of a relation table";
  if (table.view !== void 0)
    return "names the parts of the record id of a view";
  return void 0;
};
var keyParts = (table) => {
  const names = table.idKeyNames;
  const key = table.idKey;
  if (names === void 0 || key === void 0 || key.kind !== "tuple")
    return void 0;
  return names.map((name, position) => ({
    name,
    position,
    kind: key.items[position]
  }));
};
function keyAlias(table, field) {
  if (field.path.length !== 1 || !table.idKey || table.view || field.optional || field.inline || field.flexible || field.computed && field.value)
    return;
  const expr = field.computed?.expr ?? (field.readonly && field.value?.readsInput === false ? field.value.expr : void 0);
  if (!expr) return;
  const matches = (kind) => !field.kind || canonicalJson(field.kind) === canonicalJson(kind);
  if (expr === "record::id(id)" && matches(table.idKey))
    return { kind: "key" };
  const match = /^record::id\(id\)\[(0|[1-9][0-9]*)\]$/u.exec(expr);
  if (!match || table.idKey.kind !== "tuple") return;
  const position = Number(match[1]);
  const item = table.idKey.items[position];
  if (!item || !matches(item)) return;
  const name = table.idKeyNames?.[position];
  return { kind: "component", position, ...name !== void 0 && { name } };
}
var kindText = (kind) => {
  const params = (names, word) => names.length === 0 ? word : `${word}<${names.join(" | ")}>`;
  switch (kind.kind) {
    case "record":
    case "table":
      return params(kind.tables, kind.kind);
    case "file":
      return params(kind.buckets, "file");
    case "geometry":
      return params(kind.types, "geometry");
    case "array":
    case "set":
      return kind.length === void 0 ? `${kind.kind}<${kindText(kind.item)}>` : `${kind.kind}<${kindText(kind.item)}, ${kind.length}>`;
    case "tuple":
      return `[${kind.items.map(kindText).join(", ")}]`;
    case "objectLiteral":
      return `{ ${kind.fields.map(
        (field) => `${field.name}${field.optional ? "?" : ""}: ${kindText(field.kind)}`
      ).join(", ")} }`;
    case "literal":
      return kind.type === "string" ? JSON.stringify(kind.value) : String(kind.value);
    case "option":
      return `option<${kindText(kind.item)}>`;
    case "union":
      return kind.variants.map(kindText).join(" | ");
    case "unknown":
      return kind.source;
    default:
      return kind.kind;
  }
};
var optionalKindText = (kind, optional) => optional && kind.kind !== "option" && kind.kind !== "none" ? `option<${kindText(kind)}>` : kindText(kind);
var excludesNone = (kind) => {
  switch (kind.kind) {
    case "any":
    case "none":
    case "option":
    case "unknown":
    case "regex":
    case "function":
    case "file":
    case "table":
      return false;
    case "union":
      return kind.variants.every(excludesNone);
    default:
      return true;
  }
};
var rejectsNone = (table, field) => {
  const [name, ...rest] = field.path;
  return rest.length === 0 && name !== "id" && !(table.type.kind === "relation" && (name === "in" || name === "out")) && !(table.type.kind === "relation" && table.type.lightweight) && table.view === void 0 && !table.drop && field.kind !== void 0 && !field.optional && excludesNone(field.kind) && field.default === void 0 && field.value === void 0 && field.computed === void 0;
};
var declaredNames = (document) => ({
  tables: [...new Set(document.tables.map((table) => table.name))].sort(),
  functions: [...new Set(document.functions.map((fn) => fn.name))].sort(),
  detail: {
    tables: Object.fromEntries(
      [...document.tables].sort(
        (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0
      ).map((table) => [
        table.name,
        {
          fields: Object.fromEntries([
            ...(keyParts(table) ?? []).map(
              (part) => [
                part.name,
                {
                  kind: kindText(part.kind),
                  write: "derived",
                  rejectsNone: true
                }
              ]
            ),
            ...table.fields.map(
              (field) => [
                field.path.join("."),
                {
                  ...field.kind !== void 0 && {
                    kind: optionalKindText(
                      field.kind,
                      field.optional
                    )
                  },
                  ...field.computed || field.value && !field.value.readsInput ? { write: "derived" } : field.readonly ? {
                    write: "create"
                  } : {},
                  ...rejectsNone(table, field) && {
                    rejectsNone: true
                  }
                }
              ]
            )
          ]),
          // A view's fields come from its SELECT, not from
          // declarations, so it accepts any name, SCHEMAFULL or not.
          acceptsUndeclared: !table.schemafull || table.view !== void 0,
          ...table.idKey !== void 0 && {
            idKey: kindText(table.idKey)
          }
        }
      ])
    ),
    functions: Object.fromEntries(
      [...document.functions].sort(
        (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0
      ).map((fn) => [
        fn.name,
        fn.args.map(
          (arg) => optionalKindText(arg.kind, arg.optional)
        )
      ])
    )
  }
});
var DocumentError = class extends Data.TaggedError("DocumentError") {
};
var formatter = SchemaIssue.makeFormatterDefault();
var decodeDocument = (input) => Schema.decodeUnknownEffect(SchemaDocument)(input, {
  onExcessProperty: "error",
  errors: "all"
}).pipe(
  Effect.mapError(
    (error) => new DocumentError({
      message: `not a valid schema document v2:
${formatter(error.issue)}`
    })
  ),
  Effect.flatMap((document) => {
    const problems = document.tables.flatMap((table) => {
      const problem = keyPartsProblem(table);
      return problem === void 0 ? [] : [`table \`${table.name}\` ${problem}`];
    });
    return problems.length === 0 ? Effect.succeed(document) : Effect.fail(
      new DocumentError({
        message: `not a valid schema document v2:
${problems.join("\n")}`
      })
    );
  })
);

// src/emitter/version.ts
var EMITTER_VERSION = "1.0.0-rc.10";
var PEER_VERSIONS = {
  effect: "4.2.1",
  surrealdb: "3.0.0-alpha.11"
};

// src/internal/store-pin.ts
function storePin(manifest, document) {
  const {
    store,
    semanticDigest: semanticDigest2,
    profile,
    peers,
    emitter,
    source: { adapter, engine }
  } = manifest;
  return canonicalJson({
    store,
    semanticDigest: semanticDigest2,
    profile,
    peers,
    emitter,
    adapter,
    engine,
    declarations: document.tables.map((table) => ({
      table: table.define,
      fields: table.fields.map((field) => field.define ?? null)
    }))
  });
}

export {
  canonicalJson,
  semanticProjection,
  semanticDigest,
  Permission,
  FieldPermissions,
  keyPartsProblem,
  keyParts,
  keyAlias,
  kindText,
  declaredNames,
  DocumentError,
  decodeDocument,
  storePin,
  EMITTER_VERSION,
  PEER_VERSIONS
};
//# sourceMappingURL=chunk-5S5SGBLA.js.map