import {
  DateTime,
  Decimal,
  Duration,
  Int,
  SurrealNumber,
  SurrealString,
  Uuid,
  codecIssueText,
  dateTimeToString,
  int64,
  isPlainObject
} from "./chunk-FSN235F6.js";

// src/client/errors.ts
import { Data } from "effect";
var requestDisplay = ({
  _tag,
  statement,
  message
}) => ({ _tag, statement, message });
var StatementEncodeError = class extends Data.TaggedError(
  "StatementEncodeError"
) {
  toJSON() {
    const { _tag, statement, binding, message } = this;
    return { _tag, statement, binding, message };
  }
};
var StatementScopeError = class extends Data.TaggedError(
  "StatementScopeError"
) {
};
var StatementRequestError = class extends Data.TaggedError(
  "StatementRequestError"
) {
  toJSON() {
    const base = requestDisplay(this);
    return this.delivery === void 0 ? base : { ...base, delivery: this.delivery };
  }
};
var StatementThrown = class extends Data.TaggedError("StatementThrown") {
  get message() {
    return this.reason;
  }
};
var StatementUnexpectedThrow = class extends Data.TaggedError(
  "StatementUnexpectedThrow"
) {
  get message() {
    return `\`${this.statement}\` threw a message it does not declare`;
  }
  toJSON() {
    return requestDisplay(this);
  }
};
var StatementConflict = class extends Data.TaggedError("StatementConflict") {
  toJSON() {
    return requestDisplay(this);
  }
};
var StatementIndexConflict = class extends Data.TaggedError("StatementIndexConflict") {
  get message() {
    return `\`${this.statement}\` would duplicate a value of the unique index \`${this.index}\``;
  }
  toJSON() {
    const { _tag, statement, index, message } = this;
    return { _tag, statement, index, message };
  }
};
var StatementRecordExists = class extends Data.TaggedError(
  "StatementRecordExists"
) {
  toJSON() {
    return requestDisplay(this);
  }
};
var StatementDecodeError = class extends Data.TaggedError(
  "StatementDecodeError"
) {
};
var StatementEmptyResult = class extends Data.TaggedError(
  "StatementEmptyResult"
) {
};
var StatementWriteOutcomeError = class extends Data.TaggedError(
  "StatementWriteOutcomeError"
) {
  get message() {
    return this.cause.message;
  }
};
var StatementUnsupported = class extends Data.TaggedError(
  "StatementUnsupported"
) {
  toJSON() {
    const { _tag, feature, statement, message } = this;
    return { _tag, feature, statement, message };
  }
};
var TransactionOutcomeUnknown = class extends Data.TaggedError(
  "TransactionOutcomeUnknown"
) {
  toJSON() {
    const { _tag, message } = this;
    return { _tag, message };
  }
};
var BulkWriteError = class extends Data.TaggedError("BulkWriteError") {
};
var LiveQueryClosed = class extends Data.TaggedError("LiveQueryClosed") {
};
var WatchQueryClosed = class extends Data.TaggedError("WatchQueryClosed") {
};

// src/statement/statement.ts
import { Effect as Effect3 } from "effect";
import { statementTarget } from "surrealdb";

// src/client/internal/classify.ts
import { deliveryOf, isSurrealError } from "surrealdb";
var causedBy = (cause, matches) => {
  const visited = /* @__PURE__ */ new Set();
  for (let error = cause; error instanceof Error && !visited.has(error); error = error.cause) {
    if (matches(error)) return true;
    visited.add(error);
  }
  return false;
};
var serverKinds = {
  SurrealValidationError: "Validation",
  SurrealConfigurationError: "Configuration",
  SurrealThrownError: "Thrown",
  SurrealQueryError: "Query",
  SurrealSerializationError: "Serialization",
  SurrealNotAllowedError: "NotAllowed",
  SurrealNotFoundError: "NotFound",
  SurrealAlreadyExistsError: "AlreadyExists",
  SurrealServerConnectionError: "Connection"
};
var serverKind = (error) => {
  if (typeof error !== "object" || error === null) return;
  const { _tag, kind } = error;
  if (_tag === "SurrealServerInternalError")
    return typeof kind === "string" ? kind : "Internal";
  return typeof _tag === "string" ? serverKinds[_tag] : void 0;
};
var detailKind = (error) => error.details?.kind;
var isConflict = (error) => serverKind(error) === "Query" && detailKind(error) === "TransactionConflict";
var isNotExecuted = (error) => serverKind(error) === "Query" && (detailKind(error) === "NotExecuted" || detailKind(error) === "Cancelled");
var tagOf = (error) => error._tag;
var UnsupportedCapability = class extends Error {
  constructor(capability) {
    super(
      capability === "live" ? "the connection has no live queries" : capability === "stream" ? "the connection has no streamed queries" : "the connection has no interactive transactions"
    );
    this.capability = capability;
  }
  capability;
};
var isUnsupported = (cause) => cause instanceof UnsupportedCapability || tagOf(cause) === "SurrealUnsupportedFeatureError" || serverKind(cause) === "Configuration" && detailKind(cause) === "LiveQueryNotSupported";
var refusals = /* @__PURE__ */ new Set([
  "SurrealAuthenticationError",
  "SurrealConnectionUnavailableError",
  "SurrealExpressionError",
  "SurrealUsageError",
  "SurrealEncodeError",
  "SurrealUnsupportedFeatureError",
  "SurrealUnsupportedVersionError"
]);
var isDefiniteRejection = (cause) => serverKind(cause) !== void 0 || isSurrealError(cause) && deliveryOf(cause) === "never-sent" || refusals.has(tagOf(cause)) || cause instanceof UnsupportedCapability;
var isAuthenticationFailure = (cause) => causedBy(
  cause,
  (error) => tagOf(error) === "SurrealAuthenticationError" || serverKind(error) === "NotAllowed" && detailKind(error) === "Auth"
);
var isClosedSession = (cause) => causedBy(
  cause,
  (error) => tagOf(error) === "SurrealUsageError" && error.reason === "session-closed" || serverKind(error) === "NotFound" && detailKind(error) === "Session"
);
var isCollateralFailure = (error) => {
  if (!(error instanceof Error)) return false;
  const kind = serverKind(error);
  if (kind !== void 0 && kind !== "Query" && kind !== "Internal")
    return false;
  if (isNotExecuted(error)) return true;
  return detailKind(error) === void 0 && /^(?:The query was not executed due to a (?:failed|cancelled) transaction|Cannot COMMIT: the transaction was aborted due to a prior error)/u.test(
    error.message
  );
};
var firstFailure = (slots) => {
  let first;
  for (const slot of slots) {
    if (slot.ok) continue;
    first ??= slot;
    if (!isCollateralFailure(slot.error)) return slot;
  }
  return first;
};
var thrownPrefix = "An error occurred: ";
var eventPrefix = "Error while processing event ";
var eventThrow = (message) => {
  const events = [];
  let rest = message;
  while (rest.startsWith(eventPrefix)) {
    rest = rest.slice(eventPrefix.length);
    const end = rest.indexOf(": ");
    if (end <= 0) return;
    events.push(rest.slice(0, end));
    rest = rest.slice(end + ": ".length);
  }
  const [first, ...others] = events;
  if (first === void 0 || !rest.startsWith(thrownPrefix)) return;
  return {
    events: [first, ...others],
    reason: rest.slice(thrownPrefix.length)
  };
};
var transactionRefusals = /* @__PURE__ */ new Set([
  ...["BEGIN", "COMMIT", "CANCEL"].map(
    (keyword) => `queries[0] contains a ${keyword} statement. transaction() wraps the queries in BEGIN and COMMIT itself, so they must not contain any`
  ),
  "queries[0] contains a RETURN statement which is followed by another statement (in queries[0]). Inside a transaction RETURN ends it early: the statements after it would be skipped but the transaction would still commit. Use SELECT or a bare expression instead, or move the RETURN to the end"
]);
var LiveRegistrationError = class extends Error {
  constructor(problem, cause) {
    super(
      problem === "missing-id" ? "LIVE SELECT did not return one query UUID" : "live query attachment failed and cleanup could not be confirmed",
      { cause }
    );
  }
};
var batchRefusal = (error) => {
  if (tagOf(error) !== "SurrealEncodeError") return;
  const cause = error.cause;
  if (typeof cause !== "object" || cause === null) return;
  const { reason, statement } = cause;
  if (reason === "transaction-control" && typeof statement === "string") {
    return `queries[0] contains a ${statement.toUpperCase()} statement. transaction() wraps the queries in BEGIN and COMMIT itself, so they must not contain any`;
  }
  if (reason === "return-before-end" || reason === "return-replaces-results") {
    return "queries[0] contains a RETURN statement which is followed by another statement (in queries[0]). Inside a transaction RETURN ends it early: the statements after it would be skipped but the transaction would still commit. Use SELECT or a bare expression instead, or move the RETURN to the end";
  }
  return;
};
var requestErrorText = (error) => {
  if (error instanceof LiveRegistrationError) return error.message;
  if (error instanceof Error && transactionRefusals.has(error.message))
    return error.message;
  const refusal = batchRefusal(error);
  if (refusal !== void 0) return refusal;
  return "SurrealDB request failed";
};
var makeRequestError = (statement, cause) => {
  const delivery = isSurrealError(cause) ? deliveryOf(cause) : void 0;
  const message = requestErrorText(cause);
  return delivery === void 0 ? new StatementRequestError({ statement, message, cause }) : new StatementRequestError({ statement, message, cause, delivery });
};
var declaredBy = (statements, reason) => {
  const declaring = statements.filter(
    (statement) => statement.throws.includes(reason)
  );
  const names = [...new Set(declaring.map((statement) => statement.name))];
  if (names.length > 1) {
    return {
      statement: `one of ${names.map((name) => `\`${name}\``).join(", ")}`
    };
  }
  const [first] = declaring;
  if (first === void 0) return void 0;
  const site = first.throwSites?.[reason];
  return site === void 0 ? { statement: first.name } : { statement: first.name, source: site.source, lines: site.lines };
};
var duplicateMessage = /^Database index `[\s\S]+` already contains [\s\S]+, with record `[\s\S]+`$/u;
var isIndexDuplicate = (error) => {
  const kind = serverKind(error) ?? error.kind;
  return typeof kind === "string" && kind !== "Thrown" && duplicateMessage.test(error.message);
};
var conflictingIndex = (error, declared) => {
  if (!isIndexDuplicate(error)) return;
  const { message } = error;
  let found;
  for (const index of declared) {
    if (message.startsWith(
      `Database index \`${index}\` already contains `
    ) && (found === void 0 || index.length > found.length)) {
      found = index;
    }
  }
  return found;
};
var isRecordExists = (error) => {
  if ((serverKind(error) ?? error.kind) !== "AlreadyExists") return false;
  if (isIndexDuplicate(error)) return false;
  const { details } = error;
  return typeof details === "object" && details?.kind === "Record";
};
var indexDeclarer = (statements, index) => {
  const names = [
    ...new Set(
      statements.filter((statement) => statement.uniqueIndexes?.includes(index)).map((statement) => statement.name)
    )
  ];
  return names.length === 1 ? names[0] : `one of ${names.map((name) => `\`${name}\``).join(", ")}`;
};
var thrownBy = (error) => {
  const kind = serverKind(error);
  if (kind === void 0) return;
  const fromEvent = eventThrow(error.message);
  if (fromEvent !== void 0) {
    return {
      reason: fromEvent.reason,
      event: fromEvent.events[0],
      events: fromEvent.events
    };
  }
  if (kind !== "Thrown") return;
  return {
    reason: error.message.startsWith(thrownPrefix) ? error.message.slice(thrownPrefix.length) : error.message
  };
};
var classify = (name, statements, cause) => {
  const declared = new Set(
    statements.flatMap((statement) => statement.uniqueIndexes ?? [])
  );
  let unexpected;
  for (let error = cause; error instanceof Error; error = error.cause) {
    const thrown = thrownBy(error);
    if (thrown !== void 0) {
      const declarer = declaredBy(statements, thrown.reason);
      if (declarer !== void 0) {
        return new StatementThrown({ ...declarer, ...thrown });
      }
      unexpected ??= thrown;
    }
    if (isConflict(error)) {
      return new StatementConflict({
        statement: name,
        message: "Transaction conflict",
        cause
      });
    }
    if (isIndexDuplicate(error)) {
      const index = conflictingIndex(error, declared);
      if (index !== void 0) {
        return new StatementIndexConflict({
          statement: indexDeclarer(statements, index),
          index,
          cause
        });
      }
      continue;
    }
    if (isRecordExists(error)) {
      return new StatementRecordExists({
        statement: name,
        message: `\`${name}\` tried to create a record whose id already exists`,
        cause
      });
    }
  }
  if (unexpected !== void 0) {
    return new StatementUnexpectedThrow({
      statement: name,
      ...unexpected,
      cause
    });
  }
  return makeRequestError(name, cause);
};

// src/client/internal/decode.ts
import { Effect, Schema } from "effect";
var changesOf = (statements) => statements.some((statement) => statement.writes === true) ? "writes" : statements.every((statement) => statement.writes === false) ? "none" : "maybe";
var committedNote = (changes) => changes === "writes" ? ". The request succeeded and its writes are committed, so do not send it again to retry" : changes === "maybe" ? ". The request succeeded and may have written: it is not known whether it writes, and any writes it made are committed; read the data back before sending it again" : "";
var decodeOutcome = (request, changes) => (error) => changes !== "none" && error instanceof StatementDecodeError ? new StatementWriteOutcomeError({ request, cause: error }) : error;
var decode = (statement, results, offset, writes) => {
  const at2 = offset + statement.valueSlot - 1;
  for (let slot = offset; slot < offset + statement.slots; slot++) {
    if (slot !== at2 && results[slot] !== void 0) {
      return Effect.fail(
        new StatementDecodeError({
          statement: statement.name,
          slot: slot - offset + 1,
          committed: writes !== "none",
          message: `result ${slot - offset + 1} of ${statement.slots} must be NONE; only result ${statement.valueSlot} of a statement is decoded${committedNote(writes)}`
        })
      );
    }
  }
  const value = results[at2];
  if (statement.nonEmpty === true && (value === void 0 || value === null || Array.isArray(value) && value.length === 0)) {
    return Effect.fail(
      new StatementEmptyResult({
        statement: statement.name,
        slot: statement.valueSlot,
        message: `\`${statement.name}\` returned nothing, although it returns a row whenever it applies: the session may lack permission for it (SurrealDB reports a denied write as an empty result, without an error), and it wrote nothing`
      })
    );
  }
  return Schema.decodeUnknownEffect(statement.result)(value, {
    onExcessProperty: "error"
  }).pipe(
    Effect.mapError(
      (error) => new StatementDecodeError({
        statement: statement.name,
        slot: statement.valueSlot,
        committed: writes !== "none",
        message: `${codecIssueText(error.issue, statement.result.ast)}${committedNote(writes)}`
      })
    )
  );
};
var countOf = (name, results, expected, writes) => Array.isArray(results) && results.length === expected ? Effect.succeed(results) : Effect.fail(
  new StatementDecodeError({
    statement: name,
    slot: 0,
    committed: writes !== "none",
    message: `expected ${expected} results, one per SurrealQL statement, and received ${Array.isArray(results) ? results.length : "no list"}${committedNote(writes)}`
  })
);

// src/client/internal/encode.ts
import { Effect as Effect2, Schema as Schema2, SchemaAST } from "effect";

// src/client/values.ts
import {
  BoundExcluded,
  BoundIncluded,
  DateTime as DateTime2,
  Decimal as Decimal2,
  Duration as Duration2,
  FileRef,
  Geometry,
  Range,
  RecordId,
  RecordIdRange,
  StringRecordId,
  Table,
  Uuid as Uuid2
} from "surrealdb";
var MAX_NUMBER = 2 ** 53;
var MAX_BIGINT = 2n ** 64n;
var wellFormed = (text) => {
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit >= 55296 && unit <= 56319) {
      const next = text.charCodeAt(i + 1);
      if (!(next >= 56320 && next <= 57343)) return false;
      i++;
    } else if (unit >= 56320 && unit <= 57343) {
      return false;
    }
  }
  return true;
};
var leaves = [
  DateTime2,
  Duration2,
  Decimal2,
  Uuid2,
  Table,
  FileRef,
  StringRecordId
];
var fail = (path, problem) => ({
  path: [...path],
  problem
});
var checkBound = (bound, path, seen) => {
  if (bound === void 0) return void 0;
  if (bound instanceof BoundIncluded || bound instanceof BoundExcluded) {
    return check(bound.value, path, seen);
  }
  return fail(
    path,
    "a range bound that is not BoundIncluded or BoundExcluded"
  );
};
var checkObject = (value, path, seen) => {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) {
      path.push(index);
      const problem = check(value[index], path, seen);
      path.pop();
      if (problem !== void 0) return problem;
    }
    return void 0;
  }
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
    return void 0;
  }
  if (ArrayBuffer.isView(value)) {
    return fail(
      path,
      "an array buffer view, which the SDK sends as its raw bytes; send a Uint8Array"
    );
  }
  if (value instanceof Set) {
    let index = 0;
    for (const item of value) {
      path.push(index);
      const problem = check(item, path, seen);
      path.pop();
      if (problem !== void 0) return problem;
      index++;
    }
    return void 0;
  }
  if (value instanceof Map) {
    return fail(
      path,
      "a Map, which the SDK sends as a document whatever its keys; send a plain object"
    );
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? fail(path, "an invalid Date") : void 0;
  }
  if (value instanceof Geometry) {
    return check(value.toJSON(), path, seen);
  }
  if (value instanceof RecordId) {
    path.push("id");
    const problem = check(value.id, path, seen);
    path.pop();
    return problem;
  }
  if (value instanceof RecordIdRange || value instanceof Range) {
    path.push("begin");
    const begin = checkBound(value.begin, path, seen);
    path.pop();
    if (begin !== void 0) return begin;
    path.push("end");
    const end = checkBound(value.end, path, seen);
    path.pop();
    return end;
  }
  for (const leaf of leaves) {
    if (value instanceof leaf) return void 0;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return fail(
      path,
      "a non-plain object, which the SDK would send as its own enumerable fields; encode it to a SurrealDB value"
    );
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    return fail(path, "an object with symbol keys, which the SDK drops");
  }
  const record = value;
  for (const key2 of Object.keys(record)) {
    path.push(key2);
    const problem = wellFormed(key2) ? check(record[key2], path, seen) : fail(
      path,
      "a key with a lone UTF-16 surrogate, which UTF-8 cannot carry"
    );
    path.pop();
    if (problem !== void 0) return problem;
  }
  return void 0;
};
var check = (value, path, seen) => {
  switch (typeof value) {
    case "undefined":
    case "boolean":
      return void 0;
    case "string":
      return wellFormed(value) ? void 0 : fail(
        path,
        "a string with a lone UTF-16 surrogate, which UTF-8 cannot carry; the SDK would replace it with U+FFFD"
      );
    case "number":
      if (Object.is(value, -0)) {
        return fail(
          path,
          "negative zero, which surrealdb.js 2.1.1 encodes as positive zero"
        );
      }
      return Number.isInteger(value) && Math.abs(value) > MAX_NUMBER ? fail(
        path,
        "an integer beyond \xB12^53, which the SDK cannot encode as a number; send a bigint"
      ) : void 0;
    case "bigint":
      return value >= MAX_BIGINT || value < -MAX_BIGINT ? fail(
        path,
        "a bigint beyond 64 bits, which the SDK cannot encode"
      ) : void 0;
    case "symbol":
    case "function":
      return fail(
        path,
        `a ${typeof value}, which is not a SurrealDB value`
      );
    default: {
      if (value === null) return void 0;
      const object = value;
      if (seen.has(object)) {
        return fail(path, "a cycle, which cannot be sent");
      }
      seen.add(object);
      try {
        return checkObject(object, path, seen);
      } finally {
        seen.delete(object);
      }
    }
  }
};
var valueProblem = (value) => {
  const path = [];
  try {
    return check(value, path, /* @__PURE__ */ new Set());
  } catch {
    return fail(path, "a value that cannot be read to the end");
  }
};
var pathText = (binding, path) => `$${binding}${path.map((step) => typeof step === "number" ? `[${step}]` : "[*]").join("")}`;

// src/client/internal/encode.ts
var encode = (statement, input) => Effect2.forEach(
  Object.entries(statement.params),
  ([name, codec]) => Schema2.encodeUnknownEffect(codec)(input[name]).pipe(
    Effect2.map((value) => [name, value]),
    Effect2.mapError(
      (error) => new StatementEncodeError({
        statement: statement.name,
        binding: name,
        message: codecIssueText(
          error.issue,
          SchemaAST.flip(codec.ast)
        )
      })
    )
  )
).pipe(Effect2.map((entries) => Object.fromEntries(entries)));
var checkValues = (bindings, owner, options) => {
  if (options?.unsafeSkipValueCheck === true) return Effect2.void;
  for (const [binding, value] of Object.entries(bindings)) {
    const found = valueProblem(value);
    if (found !== void 0) {
      return Effect2.fail(
        new StatementEncodeError({
          statement: owner(binding),
          binding,
          path: found.path,
          message: `${pathText(binding, found.path)} is ${found.problem}; nothing was sent`
        })
      );
    }
  }
  return Effect2.void;
};

// src/statement/refs.ts
var key = /* @__PURE__ */ Symbol.for("effect-surrealkit/SearchRefs");
var empty = {
  matches: /* @__PURE__ */ new Map(),
  reads: /* @__PURE__ */ new Set(),
  knn: /* @__PURE__ */ new Set(),
  distance: false
};
var refsOf = (params) => params[key];
var define = (params, refs) => {
  Object.defineProperty(params, key, {
    value: refs,
    enumerable: false,
    configurable: true
  });
};
var withRefs = (params, refs) => {
  if (refs === void 0) return params;
  const extra = {};
  define(extra, { ...empty, ...refs });
  const joined = joinRefs([params, extra]);
  if (joined !== void 0) define(params, joined);
  return params;
};
var joinRefs = (sets) => {
  let joined;
  for (const set of sets) {
    const refs = refsOf(set);
    if (refs === void 0) continue;
    if (joined === void 0) {
      joined = refs;
      continue;
    }
    const matches = new Map(joined.matches);
    for (const [ref, field] of refs.matches) {
      const existing = matches.get(ref);
      if (existing !== void 0 && existing !== field) {
        throw new RangeError(
          `match reference ${ref} is defined on both \`${existing}\` and \`${field}\`; give each match its own reference number`
        );
      }
      matches.set(ref, field);
    }
    const knn = /* @__PURE__ */ new Set([...joined.knn, ...refs.knn]);
    if (knn.size > 1) {
      throw new RangeError(
        `a SELECT takes one nearest-neighbour search, and this one has ${knn.size}: ${[...knn].map((text) => `\`${text}\``).join(", ")} (SurrealDB 4 refuses a second <|k, \u2026|> in a WHERE clause)`
      );
    }
    joined = {
      matches,
      reads: /* @__PURE__ */ new Set([...joined.reads, ...refs.reads]),
      knn,
      distance: joined.distance || refs.distance
    };
  }
  return joined;
};
var assertNotNested = (sets, operator) => {
  for (const set of sets) {
    const text = [...refsOf(set)?.knn ?? []][0];
    if (text !== void 0) {
      throw new RangeError(
        `the nearest-neighbour search \`${text}\` is under ${operator}; SurrealDB takes one only at the top level of WHERE, joined with AND`
      );
    }
  }
};
var assertResolved = (params, what) => {
  const refs = refsOf(params);
  if (refs === void 0) return;
  for (const ref of [...refs.reads].sort((a, b) => a - b)) {
    if (!refs.matches.has(ref)) {
      throw new RangeError(
        `${what} reads the score of match reference ${ref}, which no match in it defines${refs.matches.size === 0 ? "" : ` (it defines ${[...refs.matches.keys()].join(", ")})`}`
      );
    }
  }
  if (refs.distance && refs.knn.size === 0) {
    throw new RangeError(
      `${what} reads the nearest-neighbour distance (\`vector::distance::knn()\`) but makes no nearest-neighbour search`
    );
  }
};
var withoutRefs = (params) => refsOf(params) === void 0 ? params : { ...params };

// src/statement/statement.ts
var StatementTypeId = "~effect-surrealkit/Statement";
var SdkStatementKey = "~surrealdb/statement";
var isStatement = (value) => typeof value === "object" && value !== null && StatementTypeId in value;
var identifier = /^[A-Za-z_][A-Za-z0-9_]*$/u;
var sessionNames = /* @__PURE__ */ new Set([
  "auth",
  "access",
  "session",
  "token"
]);
var scopedNames = /* @__PURE__ */ new Set([
  "this",
  "self",
  "parent",
  "value",
  "input",
  "before",
  "after",
  "event"
]);
var protocol = (statement) => {
  const writes = changesOf([statement]);
  Object.defineProperties(statement, {
    [SdkStatementKey]: { value: 1 },
    text: { value: statement.sql },
    bind: {
      value: (input = {}) => Effect3.gen(function* () {
        if (statement.transactional && (yield* statementTarget) === "transaction") {
          return yield* Effect3.fail(
            new StatementScopeError({
              statement: statement.name,
              message: "A statement with its own transaction cannot run on an interactive handle."
            })
          );
        }
        const bindings = yield* encode(statement, input);
        yield* checkValues(
          bindings,
          () => statement.name,
          void 0
        );
        return bindings;
      })
    },
    decode: {
      value: (results) => Effect3.flatMap(statementTarget, (target) => {
        const changes = target === "session" ? writes : "none";
        return countOf(
          statement.name,
          results,
          statement.slots,
          changes
        ).pipe(
          Effect3.flatMap(
            (all) => decode(statement, all, 0, changes)
          ),
          Effect3.mapError(decodeOutcome(statement.name, changes))
        );
      })
    },
    classify: {
      value: (error) => classify(statement.name, [statement], error)
    }
  });
};
var assertIdentifier = (name) => {
  if (!identifier.test(name)) {
    throw new RangeError(
      `\`$${name}\` is not a parameter name: use letters, digits and underscores, not starting with a digit`
    );
  }
  if (sessionNames.has(name)) {
    throw new RangeError(
      `\`$${name}\` is set by SurrealDB and cannot be bound or defined by a statement`
    );
  }
};
var assertBindingName = (name) => {
  assertIdentifier(name);
  if (scopedNames.has(name)) {
    throw new RangeError(
      `\`$${name}\` is set by SurrealDB inside clauses, subqueries and field definitions, so a binding of that name can be shadowed; rename the binding`
    );
  }
};
var terminated = (sql) => {
  let text = sql.trimEnd();
  while (text.endsWith(";")) text = text.slice(0, -1).trimEnd();
  return text.length === 0 ? "" : `${text};`;
};
var assertStatement = (statement) => {
  if (statement.sql.trim().length === 0) {
    throw new RangeError(`statement \`${statement.name}\` has no text`);
  }
  if (!Number.isInteger(statement.slots) || statement.slots < 1) {
    throw new RangeError(
      `statement \`${statement.name}\` returns ${statement.slots} results; a statement returns at least one`
    );
  }
  if (!Number.isInteger(statement.valueSlot) || statement.valueSlot < 1 || statement.valueSlot > statement.slots) {
    throw new RangeError(
      `statement \`${statement.name}\` decodes result ${statement.valueSlot}, outside its ${statement.slots} results`
    );
  }
  for (const name of Object.keys(statement.params)) assertBindingName(name);
  for (const name of statement.defines) assertIdentifier(name);
};
var assertUniqueIndexes = (statement) => {
  const declared = statement.uniqueIndexes ?? [];
  if (declared.some((index) => index.length === 0)) {
    throw new RangeError(
      `statement \`${statement.name}\` declares a unique index with no name`
    );
  }
  if (declared.length > 0 && statement.writes === false) {
    throw new RangeError(
      `statement \`${statement.name}\` is declared not to write, so it cannot duplicate a value of a unique index; remove \`uniqueIndexes\` or declare \`writes\``
    );
  }
};
var wordChar = /[A-Za-z0-9_]/u;
var skipComment = (sql, at2) => {
  const two = sql.slice(at2, at2 + 2);
  if (two === "/*") {
    const end = sql.indexOf("*/", at2 + 2);
    return end === -1 ? sql.length : end + 2;
  }
  if (two === "--" || two === "//" || sql[at2] === "#") {
    const end = sql.indexOf("\n", at2);
    return end === -1 ? sql.length : end + 1;
  }
  return at2;
};
var skipBlank = (sql, at2) => {
  let index = at2;
  for (; ; ) {
    while (index < sql.length && /\s/u.test(sql[index] ?? "")) index += 1;
    const next = skipComment(sql, index);
    if (next === index) return index;
    index = next;
  }
};
var closers = {
  "'": "'",
  '"': '"',
  "`": "`",
  "\u27E8": "\u27E9"
};
var scanTopLevel = (sql) => {
  const names = [];
  const keywords = [];
  let depth = 0;
  let atStart = true;
  let index = 0;
  while (index < sql.length) {
    const blank = skipBlank(sql, index);
    if (blank !== index) {
      index = blank;
      continue;
    }
    const char = sql[index] ?? "";
    const closer = closers[char];
    if (closer !== void 0) {
      index += 1;
      while (index < sql.length && sql[index] !== closer) {
        index += sql[index] === "\\" ? 2 : 1;
      }
      index += 1;
      atStart = false;
    } else if ("([{".includes(char)) {
      depth += 1;
      index += 1;
      atStart = false;
    } else if (")]}".includes(char)) {
      depth = Math.max(0, depth - 1);
      index += 1;
    } else if (char === ";") {
      if (depth === 0) atStart = true;
      index += 1;
    } else if (wordChar.test(char)) {
      let end = index;
      while (end < sql.length && wordChar.test(sql[end] ?? "")) end += 1;
      const word = sql.slice(index, end).toUpperCase();
      if (depth === 0 && atStart) keywords.push(word);
      if (depth === 0 && atStart && word === "LET") {
        let at2 = skipBlank(sql, end);
        if (sql[at2] === "$") at2 += 1;
        let close = at2;
        while (close < sql.length && wordChar.test(sql[close] ?? ""))
          close += 1;
        if (close > at2) names.push(sql.slice(at2, close));
      }
      index = end;
      atStart = false;
    } else {
      index += 1;
      atStart = false;
    }
  }
  return { keywords, lets: names };
};
var make = (options) => {
  const uniqueIndexes = [...new Set(options.uniqueIndexes ?? [])].sort();
  const statement = {
    [StatementTypeId]: StatementTypeId,
    name: options.name ?? "statement",
    sql: terminated(options.sql),
    // A built statement's search references are resolved and its own, so a
    // block or a transaction that takes it in never joins them.
    params: withoutRefs(options.params),
    result: options.result,
    slots: options.slots ?? 1,
    valueSlot: options.valueSlot ?? options.slots ?? 1,
    throws: options.throws ?? [],
    ...uniqueIndexes.length > 0 && { uniqueIndexes },
    defines: options.defines ?? [],
    transactional: options.transactional ?? false,
    ...options.writes !== void 0 && { writes: options.writes },
    nonEmpty: options.nonEmpty ?? false,
    ...options.sources !== void 0 && options.sources.length > 0 && { sources: options.sources },
    ...options.throwSites !== void 0 && {
      throwSites: options.throwSites
    },
    ...options.tables !== void 0 && { tables: options.tables },
    ...options.functions !== void 0 && {
      functions: options.functions
    },
    ...options.openTargets !== void 0 && {
      openTargets: options.openTargets
    },
    ...options.uses !== void 0 && { uses: options.uses }
  };
  protocol(statement);
  assertStatement(statement);
  assertUniqueIndexes(statement);
  assertResolved(options.params, `statement \`${statement.name}\``);
  if (options.defines === void 0) {
    const { lets } = scanTopLevel(statement.sql);
    if (lets.length > 0) {
      throw new RangeError(
        `statement \`${statement.name}\` LETs ${[...new Set(lets)].map((name) => `\`$${name}\``).join(
          ", "
        )} at the top level but declares no \`defines\`, so a transaction could not refuse a binding it shadows; declare \`defines\`, or build it with \`part\` and \`sequence\``
      );
    }
  }
  return statement;
};
var declareThrows = (statement, messages) => {
  const declared = {
    ...statement,
    throws: [.../* @__PURE__ */ new Set([...statement.throws, ...messages])]
  };
  protocol(declared);
  return declared;
};

// src/statement/expr.ts
import { Schema as Schema3 } from "effect";
import {
  FileRef as FileRef2,
  Future,
  Geometry as Geometry2,
  Range as Range2,
  RecordId as RecordId2,
  RecordIdRange as RecordIdRange2,
  DateTime as SdkDateTime,
  Decimal as SdkDecimal,
  Duration as SdkDuration,
  Uuid as SdkUuid,
  StringRecordId as StringRecordId2,
  Table as Table2,
  toSurqlString
} from "surrealdb";
var ExprTypeId = "~effect-surrealkit/Expr";
var RowScope = class {
  constructor(kind, table) {
    this.kind = kind;
    this.table = table;
  }
  kind;
  table;
};
var Level = {
  atom: 0,
  comparison: 1,
  and: 2,
  or: 3,
  raw: 4
};
var isExpr = (value) => typeof value === "object" && value !== null && ExprTypeId in value;
var isPath = (value) => isExpr(value) && value[ExprTypeId].path !== void 0;
var codecOf = (expr) => expr[ExprTypeId].codec;
var sqlOf = (expr) => expr[ExprTypeId].sql;
var paramsOf = (expr) => expr[ExprTypeId].params;
var makeExpr = (codec, sql, params, level, context) => ({
  [ExprTypeId]: {
    codec,
    sql,
    params,
    level,
    ...context !== void 0 && { context }
  }
});
var contextOf = (expr) => expr[ExprTypeId].context;
var joinMaps = (maps) => {
  let joined;
  let only;
  for (const map of maps) {
    if (map === void 0 || map.size === 0) continue;
    if (only === void 0 && joined === void 0) {
      only = map;
      continue;
    }
    joined ??= new Map(only);
    for (const [key2, value] of map) {
      if (!joined.has(key2)) joined.set(key2, value);
    }
  }
  return joined ?? only;
};
var joinSets = (sets) => {
  const present = sets.filter(
    (set) => set !== void 0 && set.size > 0
  );
  if (present.length <= 1) return present[0];
  return new Set(present.flatMap((set) => [...set]));
};
var joinContexts = (contexts) => {
  const present = contexts.filter(
    (context) => context !== void 0
  );
  if (present.length <= 1) return present[0];
  const reads = joinMaps(present.map((context) => context.reads));
  const loose = joinMaps(present.map((context) => context.loose));
  const placed = joinMaps(present.map((context) => context.placed));
  const readers = joinSets(present.map((context) => context.readers));
  return reads === void 0 && loose === void 0 && placed === void 0 && readers === void 0 ? void 0 : {
    ...reads !== void 0 && { reads },
    ...loose !== void 0 && { loose },
    ...placed !== void 0 && { placed },
    ...readers !== void 0 && { readers }
  };
};
var derive = (codec, sql, level, operands, params) => makeExpr(
  codec,
  sql,
  params ?? mergeParams(...operands.map(paramsOf)),
  level,
  joinContexts(operands.map(contextOf))
);
var withContext = (expr, context) => {
  const { context: _, ...data } = expr[ExprTypeId];
  return {
    ...expr,
    [ExprTypeId]: { ...data, ...context !== void 0 && { context } }
  };
};
var makePath = (codec, sql, path, scope) => ({
  [ExprTypeId]: {
    codec,
    sql,
    params: {},
    level: Level.atom,
    path,
    ...scope !== void 0 && {
      context: { reads: /* @__PURE__ */ new Map([[scope, path.root]]) }
    }
  }
});
var pathOf = (expr) => expr[ExprTypeId].path;
var ownRow = (scope) => {
  switch (scope.kind) {
    case "edge":
      return `the edge (\`${scope.table}\`)`;
    case "target":
      return `the record it destructures (\`${scope.table}\`)`;
    case "reached":
      return `the record the step reaches (\`${scope.table}\`)`;
    case "node":
      return "each record the path reaches";
    default:
      return `the row of \`${scope.table}\``;
  }
};
var otherRow = (scope) => {
  switch (scope.kind) {
    case "edge":
      return `the edge \`${scope.table}\` of a step`;
    case "target":
      return `the record of \`${scope.table}\` a destructuring reads`;
    case "reached":
      return `the record of \`${scope.table}\` a step's \`whereTarget\` reads`;
    case "node":
      return "the node of a recursive path";
    case "select":
      return `the row of a select of \`${scope.table}\``;
    default:
      return `the row of a write to \`${scope.table}\``;
  }
};
var outerAdvice = (site, field, from) => {
  const via = from.kind === "select" ? ` To read the select's row from a step's \`where\` directly under it, use \`parent(row.${field})\`; anywhere else, bind` : " Bind";
  switch (site.own?.kind) {
    case "target":
      return `${via} the value with \`param\`, or project the outer field beside the destructured object.`;
    default:
      return `${via} the value with \`param\`.`;
  }
};
var admit = (site, exprs) => {
  const context = joinContexts(exprs.map(contextOf));
  if (context === void 0) return void 0;
  for (const [scope, field] of context.reads ?? []) {
    if (scope === site.own) continue;
    throw new RangeError(
      site.own === void 0 ? `\`${field}\` is a field of ${otherRow(scope)}, and ${site.what} has no row to read it from.${outerAdvice(site, field, scope)}` : `\`${field}\` is a field of ${otherRow(scope)}, but in ${site.what} a field path reads ${ownRow(site.own)}, so it would read that row's \`${field}\` instead.${outerAdvice(site, field, scope)}`
    );
  }
  const loose = context.loose ?? /* @__PURE__ */ new Map();
  const placed = context.placed ?? /* @__PURE__ */ new Map();
  if (site.parents === "place") {
    const [nested] = placed.values();
    if (nested !== void 0) {
      throw new RangeError(
        `\`parent(row.${nested})\` is in a step inside ${site.what}; \`parent\` reads the select's row only from a step directly under it`
      );
    }
  } else {
    const [field] = loose.values();
    if (field !== void 0) {
      throw new RangeError(
        site.parents === "select" ? `\`parent(row.${field})\` reads the select's row from inside a step's \`where\` (\`outgoing(store, row.id, 'edge', { where: (edge) => eq(edge.${field}, parent(row.${field})) })\`); in ${site.what}, read \`row.${field}\` itself` : `\`parent(row.${field})\` is refused in ${site.what}: ${site.refused ?? "it reads the row of a select only from a step directly under it"}`
      );
    }
    for (const [scope, field2] of placed) {
      if (site.parents === "select" && scope === site.own) continue;
      throw new RangeError(
        site.parents === "select" ? `\`parent(row.${field2})\` reads ${otherRow(scope)}, and this step is in ${site.what}; place the step directly under that select` : `\`parent(row.${field2})\` is refused in ${site.what}: ${site.refused ?? "it reads the row of a select only from a step directly under it"}`
      );
    }
  }
  const reads = new Map(context.reads);
  if (site.own !== void 0) reads.delete(site.own);
  const kept = new Map(placed);
  if (site.parents === "place") for (const entry of loose) kept.set(...entry);
  if (site.parents === "select" && site.own !== void 0) {
    kept.delete(site.own);
  }
  return reads.size === 0 && kept.size === 0 && context.readers === void 0 ? void 0 : {
    ...reads.size > 0 && { reads },
    ...kept.size > 0 && { placed: kept },
    ...context.readers !== void 0 && {
      readers: context.readers
    }
  };
};
var settle = (context, what) => {
  if (context === void 0) return void 0;
  admit({ own: void 0, what, parents: "refuse" }, [
    makeExpr(Schema3.Unknown, "", {}, Level.atom, context)
  ]);
  return context.readers;
};
var assertReader = (subject, readers, what) => {
  for (const reader of readers ?? []) {
    if (reader === subject) continue;
    throw new RangeError(
      subject === "privileged" ? `${what} reads its table as a privileged reader, but a link, step or FETCH in it reads records through a restricted store view (\`readAs(store)\`); read both as one reader: the table through \`readAs(table)\` too, or the store without \`readAs\`` : `${what} reads its table through \`readAs\`, but a link, step or FETCH in it reads records through the privileged store; read those through \`readAs(store)\` too, so every record decodes with its \`visible\` row`
    );
  }
};
var parent = (field) => {
  const data = isExpr(field) ? field[ExprTypeId] : void 0;
  const [scope] = data?.context?.reads?.keys() ?? [];
  if (data?.path === void 0 || scope === void 0) {
    throw new TypeError(
      "`parent` takes a field path of a select\u2019s row, like `parent(row.name)`"
    );
  }
  if (scope.kind !== "select") {
    throw new TypeError(
      `\`parent(${data.sql})\` reads a field of ${otherRow(scope)}; \`parent\` reads only a select's row`
    );
  }
  return makeExpr(
    data.codec,
    `$parent.${data.sql}`,
    {},
    Level.atom,
    { loose: /* @__PURE__ */ new Map([[scope, data.path.root]]) }
  );
};
var operand = (expr) => {
  const { level, sql } = expr[ExprTypeId];
  return level === Level.atom ? sql : `(${sql})`;
};
var conjunct = (expr, within) => {
  const { level, sql } = expr[ExprTypeId];
  return level <= Level.comparison || level === within ? sql : `(${sql})`;
};
var mergeParams = (...sets) => {
  const merged = {};
  for (const set of sets) {
    for (const [name, codec] of Object.entries(set)) {
      const existing = merged[name];
      if (existing !== void 0 && existing !== codec) {
        throw new RangeError(
          `binding \`$${name}\` is declared with two different codecs; declare it once and reuse the expression`
        );
      }
      merged[name] = codec;
    }
  }
  return withRefs(merged, joinRefs(sets));
};
var param = (name, codec) => {
  assertBindingName(name);
  return makeExpr(
    codec,
    `$${name}`,
    { [name]: codec },
    Level.atom
  );
};
var noLiteral = (what) => new RangeError(`${what} has no SurrealQL literal; bind it with \`param\``);
var describe = (value) => {
  const name = value.constructor?.name;
  return typeof name === "string" && name.length > 0 ? `a ${name}` : "this value";
};
var stringLiteral = (value) => JSON.stringify(Schema3.encodeUnknownSync(SurrealString)(value));
var assertKey = (value, seen) => {
  if (typeof value === "string") {
    stringLiteral(value);
  } else if (typeof value === "bigint") {
    int64(value);
  } else if (typeof value === "object" && value !== null) {
    if (seen.has(value)) throw noLiteral("a cyclic value");
    seen.add(value);
    if (value instanceof SdkDateTime) {
      throw new RangeError(
        "a record id or range whose key holds a datetime has no faithful literal (the SDK spells the datetime); bind it with `param`"
      );
    }
    if (value instanceof RecordId2) assertKey(value.id, seen);
    else if (value instanceof Range2 || value instanceof RecordIdRange2) {
      assertKey(value.begin?.value, seen);
      assertKey(value.end?.value, seen);
    } else if (Array.isArray(value)) {
      for (const item of value) assertKey(item, seen);
    } else if (isPlainObject(value)) {
      for (const [key2, item] of Object.entries(value)) {
        stringLiteral(key2);
        assertKey(item, seen);
      }
    }
    seen.delete(value);
  }
};
var inline = (value, seen) => {
  switch (typeof value) {
    case "string":
      return `s${stringLiteral(value)}`;
    case "number":
      if (!Number.isFinite(value)) {
        throw new RangeError(
          `${String(value)} has no portable SurrealQL literal; bind it with \`param\``
        );
      }
      return toSurqlString(value);
    case "bigint":
      return String(int64(value));
    case "boolean":
      return String(value);
    case "undefined":
      return "NONE";
    case "object":
      break;
    default:
      throw noLiteral(`a ${typeof value}`);
  }
  if (value === null) return "NULL";
  if (value instanceof Set || value instanceof Map) {
    throw new RangeError(
      "a Set or Map has no SurrealQL literal; bind it with `param`"
    );
  }
  if (seen.has(value)) throw noLiteral("a cyclic value");
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return `[ ${value.map((item) => inline(item, seen)).join(", ")} ]`;
    }
    if (isPlainObject(value)) {
      const entries = Object.entries(value).map(
        ([key2, item]) => `${stringLiteral(key2)}: ${inline(item, seen)}`
      );
      return `{ ${entries.join(", ")} }`;
    }
    if (value instanceof SdkDateTime) {
      return `d${JSON.stringify(dateTimeToString(value))}`;
    }
    if (value instanceof RecordId2 || value instanceof StringRecordId2 || value instanceof RecordIdRange2 || value instanceof Range2) {
      if (value instanceof StringRecordId2)
        stringLiteral(value.toString());
      else assertKey(value, /* @__PURE__ */ new Set());
      return toSurqlString(value);
    }
    if (value instanceof SdkUuid || value instanceof SdkDecimal || value instanceof SdkDuration || value instanceof Table2 || value instanceof FileRef2 || value instanceof Future || value instanceof Geometry2 || value instanceof Date) {
      return toSurqlString(value);
    }
    throw noLiteral(describe(value));
  } finally {
    seen.delete(value);
  }
};
var primitiveCodec = (value) => {
  if (value === null) return Schema3.Null;
  if (value === void 0) return Schema3.Undefined;
  return Schema3.Literal(value);
};
function literal(value, codec) {
  if (codec === void 0 && typeof value === "object" && value !== null) {
    throw new TypeError(
      "only a primitive can be inlined without a codec; pass the codec, or bind the value with `param`"
    );
  }
  const encoded = codec === void 0 ? value : Schema3.encodeUnknownSync(codec)(value);
  const sql = inline(encoded, /* @__PURE__ */ new Set());
  return makeExpr(
    codec ?? primitiveCodec(value),
    sql,
    {},
    Level.atom
  );
}
var lift = (value) => isExpr(value) ? value : literal(value);
var unsafeExpr = (options) => {
  const params = options.params ?? {};
  for (const name of Object.keys(params)) assertBindingName(name);
  return makeExpr(
    options.codec,
    options.sql,
    params,
    options.atomic === true ? Level.atom : Level.raw
  );
};
var binary = (operator) => (left, right) => {
  const other = lift(right);
  return derive(
    Schema3.Boolean,
    `${operand(left)} ${operator} ${operand(other)}`,
    Level.comparison,
    [left, other]
  );
};
var eq = binary("=");
var ne = binary("!=");
var lt = binary("<");
var lte = binary("<=");
var gt = binary(">");
var gte = binary(">=");
var logical = (operator) => (...operands) => {
  const level = operator === "AND" ? Level.and : Level.or;
  if (operator === "OR") assertNotNested(operands.map(paramsOf), "OR");
  return derive(
    Schema3.Boolean,
    operands.map((item) => conjunct(item, level)).join(` ${operator} `),
    operands.length === 1 ? operands[0][ExprTypeId].level : level,
    operands
  );
};
var and = logical("AND");
var or = logical("OR");
var not = (value) => {
  assertNotNested([paramsOf(value)], "NOT");
  return derive(Schema3.Boolean, `!${operand(value)}`, Level.atom, [value]);
};
var isNone = (value) => derive(Schema3.Boolean, `${operand(value)} = NONE`, Level.comparison, [
  value
]);
var isNotNone = (value) => derive(Schema3.Boolean, `${operand(value)} != NONE`, Level.comparison, [
  value
]);
var liftCollection = (value) => isExpr(value) ? value : makeExpr(
  Schema3.Array(Schema3.Unknown),
  `[ ${value.map((item) => sqlOf(literal(item))).join(", ")} ]`,
  {},
  Level.atom
);
var inside = (needle, haystack) => {
  const collection = liftCollection(haystack);
  return derive(
    Schema3.Boolean,
    `${operand(needle)} INSIDE ${operand(collection)}`,
    Level.comparison,
    [needle, collection]
  );
};
var contains = (haystack, needle) => {
  const value = lift(needle);
  return derive(
    Schema3.Boolean,
    `${operand(haystack)} CONTAINS ${operand(value)}`,
    Level.comparison,
    [haystack, value]
  );
};
var orNone = (codec) => Schema3.is(codec)(void 0) ? codec : Schema3.UndefinedOr(codec);
function at(array, index) {
  if (!Number.isInteger(index) || index < 0) {
    throw new RangeError(
      `${index} is not an array index: use a non-negative integer`
    );
  }
  const codec = codecOf(array);
  if (!("value" in codec) || !Schema3.isSchema(codec.value)) {
    throw new TypeError(
      `\`${sqlOf(array)}\` is not an array expression, so it has no elements to index`
    );
  }
  const element = orNone(codec.value);
  const sql = `${operand(array)}[${index}]`;
  const path = pathOf(array);
  return path === void 0 ? derive(element, sql, Level.atom, [array]) : withContext(makePath(element, sql, path), contextOf(array));
}
var casts = {
  bool: Schema3.Boolean,
  datetime: DateTime,
  decimal: Decimal,
  duration: Duration,
  float: Schema3.Number,
  int: Int,
  number: SurrealNumber,
  string: SurrealString,
  uuid: Uuid
};
var cast = (kind, value) => derive(casts[kind], `<${kind}>${operand(value)}`, Level.atom, [value]);
var call = (fn, ...args) => {
  const values = args.map(lift);
  const target = fn;
  return derive(
    target.returns,
    `${target.name}(${values.map(sqlOf).join(", ")})`,
    Level.atom,
    values
  );
};

export {
  withRefs,
  assertResolved,
  withoutRefs,
  StatementEncodeError,
  StatementScopeError,
  StatementRequestError,
  StatementThrown,
  StatementUnexpectedThrow,
  StatementConflict,
  StatementIndexConflict,
  StatementRecordExists,
  StatementDecodeError,
  StatementEmptyResult,
  StatementWriteOutcomeError,
  StatementUnsupported,
  TransactionOutcomeUnknown,
  BulkWriteError,
  LiveQueryClosed,
  WatchQueryClosed,
  causedBy,
  serverKind,
  UnsupportedCapability,
  isUnsupported,
  isDefiniteRejection,
  isAuthenticationFailure,
  isClosedSession,
  isCollateralFailure,
  firstFailure,
  LiveRegistrationError,
  makeRequestError,
  classify,
  changesOf,
  committedNote,
  decodeOutcome,
  decode,
  countOf,
  encode,
  checkValues,
  StatementTypeId,
  SdkStatementKey,
  isStatement,
  assertIdentifier,
  assertBindingName,
  scanTopLevel,
  make,
  declareThrows,
  ExprTypeId,
  RowScope,
  Level,
  isExpr,
  isPath,
  codecOf,
  sqlOf,
  paramsOf,
  makeExpr,
  contextOf,
  joinContexts,
  derive,
  makePath,
  pathOf,
  admit,
  settle,
  assertReader,
  parent,
  operand,
  conjunct,
  mergeParams,
  param,
  literal,
  unsafeExpr,
  eq,
  ne,
  lt,
  lte,
  gt,
  gte,
  and,
  or,
  not,
  isNone,
  isNotNone,
  inside,
  contains,
  orNone,
  at,
  cast,
  call
};
//# sourceMappingURL=chunk-FS7E2H2C.js.map