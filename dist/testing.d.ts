import { Effect, Context, Layer, Scope } from 'effect';
import { F as LiveHandle } from './client-DXizfb-q.js';
import { SurrealClient, Queryable, Client, Bound, TransactionError } from './client.js';
import { StatementError, StatementUnsupported } from './client.js';
import { Params, Codec, Statement, Input } from './statement.js';
import { Namespace, Database as Database$1, AccessName } from 'surrealdb';
import * as effect_Cause from 'effect/Cause';
import * as effect_Types from 'effect/Types';
import { HoleDelimiters } from './analyze.js';
import './live-CcObyseJ.js';
import './table-BuxDe-L5.js';
import 'surrealdb/promise';
import './uses-D--Wj5lt.js';

/**
 * Whether the client still reads an engine's constraint errors: a check to
 * run against a new SurrealDB version before relying on
 * `StatementIndexConflict` and `StatementRecordExists` with it.
 */

/**
 * Whether the client still classifies the engine's constraint errors: it
 * defines the table `effect_surrealkit_constraint_check` with a unique
 * index in the client's database, writes a duplicate value and an id that
 * exists, and removes the table. `indexConflict` and `recordExists` are
 * true when they fail as `StatementIndexConflict` and
 * `StatementRecordExists`; `got` holds what each failed with otherwise
 * (`StatementRequestError` on an engine whose message the client does not
 * read). Run it against a disposable database, such as `memoryLayer`.
 */
declare const checkConstraintErrors: Effect.Effect<{
    readonly indexConflict: boolean;
    readonly recordExists: boolean;
    readonly got: {
        readonly duplicate: string;
        readonly existing: string;
    };
}, StatementError<never, string>, SurrealClient>;

declare const TestingError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "TestingError";
} & Readonly<A>;
/**
 * A test database could not be started or prepared: `@surrealdb/node` is
 * not installed or did not start, schema text failed, or a record user could
 * not sign up. `cause` is the SDK's or the engine's error.
 */
declare class TestingError extends TestingError_base<{
    readonly message: string;
    readonly cause?: unknown;
}> {
}
declare const IndexExpectationError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "IndexExpectationError";
} & Readonly<A>;
/**
 * The engine's plan for a statement did not read the index as expected:
 * `expected` says whether it should have, `used` lists the indexes the plan
 * does read, and `plan` is the plan as `EXPLAIN` returned it.
 */
declare class IndexExpectationError extends IndexExpectationError_base<{
    readonly statement: string;
    readonly index: string;
    readonly expected: 'used' | 'unused';
    readonly used: ReadonlyArray<string>;
    readonly plan: unknown;
    readonly message: string;
}> {
}
declare const KeyRangeExpectationError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "KeyRangeExpectationError";
} & Readonly<A>;
/**
 * The engine's plan for a statement did not read `table` by a range of its
 * record ids: `keyRanges` lists the key ranges the plan does read (of other
 * tables), `sources` the operators of the nodes it reads rows from, and
 * `plan` is the plan as `EXPLAIN` returned it.
 */
declare class KeyRangeExpectationError extends KeyRangeExpectationError_base<{
    readonly statement: string;
    readonly table: string;
    readonly keyRanges: ReadonlyArray<{
        readonly table: string;
        readonly key?: string;
        readonly range?: string;
    }>;
    readonly sources: ReadonlyArray<string>;
    readonly plan: unknown;
    readonly message: string;
}> {
}

/**
 * A database for tests: an in-memory engine (`@surrealdb/node`'s
 * `NodeEngine.layer`, imported only when one is started, under the SDK's
 * `Surreal.layer`), or any Promise client a test already has, with schema
 * text to load and record users to sign up.
 */

/** A second session of a {@link Connection}, as `newSession` gives it. */
interface SessionHandle extends Queryable {
    readonly query: (text: string) => PromiseLike<ReadonlyArray<unknown>>;
    readonly use: (target: {
        readonly namespace?: Namespace;
        readonly database?: Database$1;
    }) => PromiseLike<void>;
    readonly signup: (credentials: {
        readonly access: AccessName;
        readonly namespace: Namespace;
        readonly database: Database$1;
        readonly variables: Readonly<Record<string, unknown>>;
    }) => PromiseLike<unknown>;
    readonly close: () => PromiseLike<void>;
}
/**
 * What the helpers need from a Promise client of `surrealdb/promise`:
 * `runEffect` for the client, queries, and new sessions for record users.
 */
interface Connection extends Queryable {
    readonly query: (text: string) => PromiseLike<ReadonlyArray<unknown>>;
    readonly newSession?: () => PromiseLike<SessionHandle>;
}
/** A database a test owns: its connection, scope and client. */
interface Database {
    readonly connection: Connection;
    readonly namespace: string;
    readonly database: string;
    /** A client with the connection's own (root) authentication. */
    readonly client: Client;
    /** Runs SurrealQL schema text (`DEFINE …`) in the database. */
    readonly load: (schema: string) => Effect.Effect<void, TestingError>;
}
declare const TestDatabase_base: Context.ServiceClass<TestDatabase, "effect-surrealkit/testing/TestDatabase", Database>;
/** The test database in context. */
declare class TestDatabase extends TestDatabase_base {
}
/**
 * A {@link Database} over a connection that is already in `namespace` and
 * `database` with the authentication its statements should run with.
 */
declare const fromConnection: (connection: Connection, scope: {
    readonly namespace: string;
    readonly database: string;
}) => Database;
/** {@link TestDatabase} and {@link SurrealClient} over an existing connection. */
declare const layerFrom: (connection: Connection, scope: {
    readonly namespace: string;
    readonly database: string;
}) => Layer.Layer<TestDatabase | SurrealClient>;
interface MemoryOptions {
    /** SurrealQL schema text to load once the database is up. */
    readonly schema?: string;
    /** Default `test`. */
    readonly namespace?: string;
    /** Default `test`. */
    readonly database?: string;
    /** Where the engine keeps its data. Default `memory`. */
    readonly storage?: Storage;
}
/** Where the engine keeps its data, as `NodeEngine.layer` takes it. */
type Storage = 'memory' | `rocksdb://${string}` | `surrealkv://${string}` | `surrealkv+versioned://${string}`;
/**
 * Starts an in-memory SurrealDB engine in this process and closes it when the
 * scope closes. Each call is a database of its own.
 */
declare const memory: (options?: MemoryOptions) => Effect.Effect<Database, TestingError, Scope.Scope>;
/**
 * {@link TestDatabase} and its {@link SurrealClient} over a fresh in-memory
 * engine, with `options.schema` loaded.
 *
 * @example
 * it.effect('finds an adult', () =>
 *   run(adults, { minimum: 18 }).pipe(
 *     Effect.provide(memoryLayer({ schema: 'DEFINE TABLE person …;' })),
 *   ),
 * );
 */
declare const memoryLayer: (options?: MemoryOptions) => Layer.Layer<TestDatabase | SurrealClient, TestingError>;
/** Loads schema text into the {@link TestDatabase} in context. */
declare const loadSchema: (schema: string) => Effect.Effect<void, TestingError, TestDatabase>;
interface RecordUserOptions {
    /** The `DEFINE ACCESS … TYPE RECORD` to sign up through. */
    readonly access: string;
    /** The variables its `SIGNUP` reads (`$name`, `$pass`, …). */
    readonly variables?: Readonly<Record<string, unknown>>;
}
/** A record user's session and a client that runs statements as it. */
interface RecordUser {
    readonly session: SessionHandle;
    readonly client: Client;
}
/**
 * Signs a new record user up through an access method of the
 * {@link TestDatabase} and returns a client for that session, so a test can
 * prove what a restricted session sees. The session closes with the scope.
 *
 * @example
 * const ann = yield* recordUser({ access: 'user', variables: { name: 'ann' } });
 * const rows = yield* ann.client.run(visible);
 */
declare const recordUser: (options: RecordUserOptions) => Effect.Effect<RecordUser, TestingError, TestDatabase | Scope.Scope>;

/**
 * Schema drift: what a store registry declares, compared with what a live
 * database defines.
 *
 * The statements trust the generated descriptors: an `ENFORCED` relation's
 * endpoints are typed as present, a lookup names a unique index, a search a
 * FULLTEXT or vector index. A database whose schema moved on from the one
 * the descriptors were generated from breaks those promises at run time,
 * so a test can ask for the differences first.
 *
 * It reads `INFO FOR DB STRUCTURE` and `INFO FOR TABLE … STRUCTURE`, which
 * SurrealDB 3.3 and 4.0 answer alike for what is compared here
 * (`test/conformance.test.ts` pins both): each table's `kind` (`NORMAL`,
 * `ANY`, which a table defined without `TYPE` is too, or `RELATION` with its
 * `in` and `out` tables, as the SDK's `Table` values and absent for any
 * table, and `enforced`), and each index's `cols` (field paths as SurrealQL spells
 * them, `tags.*`, `` `odd.name` ``) and `index` (empty for a standard index,
 * otherwise its definition, starting with its kind: `UNIQUE`, `COUNT`,
 * `FULLTEXT`, `HNSW`, `DISKANN`). SurrealDB 4.0 also lists, on the `id`
 * field of a table whose record id names its parts (`TYPE [city: string,
 * at: datetime]`), its `components`, each with its `name`, in position
 * order (`test/statement-engine.test.ts` pins it); a table whose id names
 * nothing has none.
 */

/** What the drift check reads of a generated table descriptor. */
interface DeclaredTable {
    readonly name: string;
    /** `normal`, `any` or `relation`, as the emitter writes it. */
    readonly type?: string;
    /** The names of the parts of the record id, in order, when it names them. */
    readonly idParts?: ReadonlyArray<string>;
    readonly edge?: {
        readonly in: ReadonlyArray<unknown>;
        readonly out: ReadonlyArray<unknown>;
        readonly enforced: boolean;
    };
    readonly indexes?: {
        readonly [name: string]: {
            readonly type: string;
            readonly columns: ReadonlyArray<ReadonlyArray<string>>;
        };
    };
}
/** What the drift check reads of a generated store registry. */
interface DeclaredStore {
    readonly tables: {
        readonly [name: string]: DeclaredTable;
    };
}
/** One way the live database differs from the store's declarations. */
interface SchemaDifference {
    readonly kind: 'missing-table' | 'table-kind' | 'relation-enforced' | 'relation-endpoints' | 'id-parts' | 'missing-index' | 'index-kind' | 'index-fields';
    readonly table: string;
    readonly index?: string;
    /** What the descriptors declare, and what the database defines. */
    readonly declared: string;
    readonly live: string;
    readonly message: string;
}

/**
 * The differences between what `store` declares and what the
 * {@link TestDatabase} in context defines, in the store's table order: a
 * declared table the database lacks, a table of another kind, a relation
 * whose `ENFORCED` flag or endpoint tables differ, a record id whose named
 * parts differ, and a declared index that is missing, of another kind or
 * over other fields. Definitions the store does not declare are not
 * differences. An empty list is a match.
 *
 * @example
 * const differences = yield* schemaDrift(store);
 * expect(differences).toEqual([]);
 */
declare const schemaDrift: (store: DeclaredStore) => Effect.Effect<ReadonlyArray<SchemaDifference>, TestingError, TestDatabase>;

/**
 * Whether the engine plans a `SELECT` through an index, read from its own
 * plan: the statement runs with `EXPLAIN` appended, through the client in
 * context, and nothing it would read is returned.
 *
 * SurrealDB 3.3 and 4.0 answer `SELECT … EXPLAIN` with the same plan
 * format: one root of a tree of `{ operator, attributes, children }` nodes
 * (`SelectProject`, `ProjectValue`, `UnwrapExactlyOne` for `ONLY`), where a node
 * that reads an index (`IndexScan` for `=` and ranges, `ORDER BY` and
 * `LIMIT` pushed into it) names it as `attributes.index`, and a table scan
 * names none. The prefix form `EXPLAIN SELECT …` returns text instead, so
 * it is not used. The plan of each builder shape (projection, `VALUE`,
 * `ONLY`, a condition with an indexed and an unindexed side) is pinned in
 * `test/testing.test.ts` on both engines.
 *
 * SurrealDB 4.0 can also read a table whose record id names its parts
 * (`DEFINE FIELD id ON reading TYPE [city: string, at: datetime]`) by a
 * range of its record ids, with no index: a condition that fixes the
 * leading parts plans as a `KeyRangeScan` node, which names the table as
 * `attributes.table`, the fixed parts as `attributes.key` and the bounds on
 * the part after them as `attributes.range`. {@link keyRangesOf} and
 * {@link expectKeyRange} read that node. The names are those of the
 * planner of SurrealDB 4.0.1, pinned in `test/testing.test.ts` ("key
 * ranges"). A plan is not a stable interface: another engine version may
 * name the node or its attributes differently, and SurrealDB 3.3 has no
 * such node, so there the expectation fails rather than passes.
 */

/**
 * The names of the indexes a plan reads: every `attributes.index` in the
 * tree, and `detail.plan.index` of an older planner's
 * `{ operation, detail }` rows, in the order the plan lists them.
 */
declare const indexesOf: (plan: unknown) => ReadonlyArray<string>;
/** A read of a table by a range of its record ids, as a plan names it. */
interface KeyRange {
    /** The table whose records are read. */
    readonly table: string;
    /**
     * The leading parts of the record id the conditions fix, as the engine
     * writes them: `city = 'London'`. Absent when none is fixed.
     */
    readonly key?: string;
    /**
     * The bounds on the part after them, as the engine writes them:
     * `at >= d'2026-01-01T00:00:00Z'`. Absent when there is none.
     */
    readonly range?: string;
}
/**
 * The key ranges a plan reads: every `KeyRangeScan` node of the tree, in
 * the order the plan lists them. That is how SurrealDB 4.0.1 plans a
 * condition on the leading named parts of a record id; see the note on
 * engine versions at the top of this file.
 *
 * A record-id range given as the subject (`FROM reading:[…]..[…]`, or an
 * `idRange`) is not listed. The planner chooses nothing there: the range
 * is the subject, and the plan shows it as a `RecordIdScan` node, or as a
 * `Values` node for the `type::record(…)` call that `idRange` and
 * `recordId` build, whose value is known only when the statement runs.
 */
declare const keyRangesOf: (plan: unknown) => ReadonlyArray<KeyRange>;
/** What {@link explain} returns. */
interface Explained {
    /** The plan, as the engine returned it. */
    readonly plan: unknown;
    /** The indexes the plan reads ({@link indexesOf}). */
    readonly indexes: ReadonlyArray<string>;
    /** The key ranges the plan reads ({@link keyRangesOf}). */
    readonly keyRanges: ReadonlyArray<KeyRange>;
}
/**
 * The plan of `statement` for `input`, with the indexes and the key ranges
 * it reads.
 */
declare const explain: <P extends Params, R extends Codec, T extends string, U extends string = never>(statement: Statement<P, R, T, U>, input: Input<P>) => Effect.Effect<Explained, StatementError<T, U>, SurrealClient>;
/**
 * Succeeds when the engine plans `statement` with `input` through the index
 * `index`; fails with an {@link IndexExpectationError} naming the indexes
 * it does read. The statement must be one `SELECT`.
 */
declare const expectIndex: <P extends Params, R extends Codec, T extends string, U extends string = never>(statement: Statement<P, R, T, U>, input: Input<P>, index: string) => Effect.Effect<void, IndexExpectationError | StatementError<T, U>, SurrealClient>;
/** Succeeds when the engine's plan of `statement` does not read `index`. */
declare const expectNoIndex: <P extends Params, R extends Codec, T extends string, U extends string = never>(statement: Statement<P, R, T, U>, input: Input<P>, index: string) => Effect.Effect<void, IndexExpectationError | StatementError<T, U>, SurrealClient>;
/**
 * Succeeds when the engine plans `statement` with `input` as a read of
 * `table` by a range of its record ids (a `KeyRangeScan` of it); fails with
 * a {@link KeyRangeExpectationError} that says what the plan reads rows
 * from instead, a `TableScan` when the conditions do not fix the leading
 * parts of the id. The statement must be one `SELECT`.
 *
 * It reads the plan of SurrealDB 4.0.1 and is specific to the engine
 * version, as the note at the top of this file says: after an engine
 * upgrade, a failure may mean the plan's names changed, not the plan.
 *
 * @example
 * const inCity = select(ReadingTable)
 *   .where((row) => eq(row.city, param('city', SurrealSchema.String)))
 *   .build('readings of a city');
 * yield* expectKeyRange(inCity, { city: 'London' }, 'reading');
 */
declare const expectKeyRange: <P extends Params, R extends Codec, T extends string, U extends string = never>(statement: Statement<P, R, T, U>, input: Input<P>, table: string) => Effect.Effect<void, KeyRangeExpectationError | StatementError<T, U>, SurrealClient>;

/**
 * A scripted client: canned results per statement name, with no engine.
 *
 * It is the real client over a scripted transport, so everything the client
 * checks before sending still runs: each binding through its codec, the
 * value check, the scope rules of a transaction, the number of results and
 * NONE in all but the last, and the result codec. What the SDK refuses on
 * its own before sending a transaction is refused the same way, with its
 * message: `BEGIN`, `COMMIT` or `CANCEL` in the text, and a `RETURN`
 * followed by another statement.
 */

declare const ReplyTypeId = "~effect-surrealkit/testing/Reply";
type LiveMessage = LiveHandle['messages'] extends AsyncIterable<infer Message> ? Message : never;
type Feature = StatementUnsupported['feature'];
/** What a scripted statement answers. */
type Reply = {
    readonly [ReplyTypeId]: 'result';
    /** The last result, as the SDK would return it (NONE is `undefined`). */
    readonly value: unknown;
} | {
    readonly [ReplyTypeId]: 'throw';
    readonly message: string;
    readonly events?: ReadonlyArray<string>;
} | {
    readonly [ReplyTypeId]: 'conflict';
} | {
    readonly [ReplyTypeId]: 'duplicate';
    readonly index: string;
} | {
    readonly [ReplyTypeId]: 'exists';
} | {
    readonly [ReplyTypeId]: 'failure';
    readonly message: string;
} | {
    readonly [ReplyTypeId]: 'events';
    readonly messages: ReadonlyArray<LiveMessage>;
} | {
    readonly [ReplyTypeId]: 'unsupported';
    readonly feature: Feature;
};
/** The statement's last result is `value`; the ones before it are NONE. */
declare const result: (value: unknown) => Reply;
/**
 * The statement raises `THROW message`, as the engine reports it. With
 * `events`, the message is thrown inside an event that a write of the
 * statement fired, as SurrealDB 4.0 reports that: an `Internal` error that
 * names each event the failure passed through, outermost first, in front of
 * the message.
 */
declare const thrown: (message: string, options?: {
    readonly events?: ReadonlyArray<string>;
}) => Reply;
/** The request conflicts with another transaction. */
declare const conflict: () => Reply;
/**
 * The write would duplicate a value of the unique index `index`, as
 * SurrealDB 3.3 and 4.0 report it. A statement that declares the index in
 * `uniqueIndexes` fails with `StatementIndexConflict`; any other with
 * `StatementRequestError`.
 */
declare const indexConflict: (index: string) => Reply;
/** The write creates a record whose id already exists. */
declare const recordExists: () => Reply;
/** The request fails, as a SurrealQL or transport error would. */
declare const failure: (message: string) => Reply;
/** The events a scripted live query delivers, in order. */
declare const events: (messages: ReadonlyArray<LiveMessage>) => Reply;
/** The scripted connection refuses a feature. For begin, use the script entry named begin. */
declare const unsupported: (feature: Feature) => Reply;
/**
 * The script: for each statement name, a reply, a plain value (the same as
 * `result(value)`), or a function of the statement's encoded bindings that
 * returns either. The begin, commit, cancel and kill entries also script
 * their corresponding lifecycle operations when a client uses them.
 */
type Script = Readonly<Record<string, unknown | ((bindings: Readonly<Record<string, unknown>>) => unknown)>>;
/** One request the scripted client answered. */
interface Call {
    /** The statement's name. */
    readonly statement: string;
    /** Its encoded bindings under the statement's own names. */
    readonly bindings: Readonly<Record<string, unknown>>;
    /** The transaction it was sent in, when it was. */
    readonly transaction?: string;
    /** The pipeline it was sent in, when it was. */
    readonly pipeline?: string;
    /** The interactive transaction it was sent in, when it was. */
    readonly interactive?: string;
    /** Lifecycle operations use their name in statement, or the live query's name for kill. */
    readonly operation?: 'begin' | 'commit' | 'cancel' | 'kill';
}
/** A client over a script, and the requests it answered, in order. */
interface FakeClient extends Client {
    readonly calls: ReadonlyArray<Call>;
}
/**
 * A client that answers each statement by its name from the script, and
 * records every request in calls. A missing reply is a request failure.
 */
declare const fake: (script: Script) => FakeClient;
/** Provides {@link SurrealClient} as a scripted client. */
declare const fakeLayer: (script: Script) => Layer.Layer<SurrealClient>;

declare const OperationExpectationError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "OperationExpectationError";
} & Readonly<A>;
/** Never include a binding, expected value or database row in the error. */
declare class OperationExpectationError extends OperationExpectationError_base<{
    readonly statement: string;
    readonly phase: 'result' | 'plan' | 'before' | 'during' | 'after' | 'fixture';
    readonly message: string;
}> {
}
/**
 * Check a bound statement with its own result codec. The optional index
 * assertion plans the same input on the same session before execution.
 * Writes execute normally. Use expectRollback for provisional writes.
 */
declare const expectOperation: <R extends Codec, T extends string, U extends string>(op: Bound<R, T, U>, expected: NoInfer<R["Type"]>, plan?: {
    readonly index: string;
    readonly expected: "used" | "unused";
}) => Effect.Effect<R["Type"], StatementError<T, U> | IndexExpectationError | OperationExpectationError, SurrealClient>;
/**
 * Check a mutation, its visible effect inside a transaction and the original
 * state after intentional cancellation. The read must be declared read-only.
 * This checks observed state, not a server acknowledgement of cancellation.
 */
declare const expectRollback: <R extends Codec, T extends string, U extends string, A extends Codec, V extends string, W extends string>(write: Bound<R, T, U>, expected: NoInfer<R["Type"]>, observe: Bound<A, V, W>, state: {
    readonly before: NoInfer<A["Type"]>;
    readonly during: NoInfer<A["Type"]>;
}) => Effect.Effect<void, StatementError<T, U> | StatementError<V, W> | TransactionError | OperationExpectationError, SurrealClient>;

/**
 * Injects the SDK's transaction conflict into the first matching requests.
 * None of an injected request reaches the engine. For per-statement answers,
 * the first matching statement receives the conflict and all other
 * statements report that they did not execute. The count includes matching
 * requests passed through after the injections are exhausted.
 */
declare const conflictingSession: <S extends Queryable>(session: S, options: {
    readonly marker: string;
    readonly times: number;
}) => {
    readonly session: S;
    readonly matched: {
        readonly count: number;
    };
};

/** A file by the name its problems carry, and its text. */
interface VerifyFile {
    readonly name: string;
    readonly sql: string;
}
interface VerifyInput {
    /**
     * The scopes as `renderStatementModules` takes them: each file is named
     * `<scope>/<name>.surql` in what is reported.
     */
    readonly scopes: ReadonlyArray<{
        readonly name: string;
        readonly files: ReadonlyArray<VerifyFile>;
    }>;
    /**
     * SurrealQL schema files, run first in this order, each named as given.
     * Optional: the parse and the result count do not depend on it.
     */
    readonly schema?: ReadonlyArray<VerifyFile>;
    /** The literal delimiters of a hole; default `__` and `__`. */
    readonly holes?: HoleDelimiters;
    /** How long one text or schema file may run; default 10. */
    readonly timeoutSeconds?: number;
}
/**
 * What a problem is: a parse error the engine reports (`parse`), another
 * refusal of the whole text (`refused`), a result count other than `slots`
 * (`count`), a text or schema file that did not finish within the timeout
 * (`timeout`), a schema statement that failed (`schema`), or a text the
 * analyzer refused (`analyzer`).
 */
type VerifyProblemKind = 'parse' | 'refused' | 'count' | 'timeout' | 'schema' | 'analyzer';
/** One problem: where it is, when the engine says, and what it is. */
interface VerifyProblem {
    readonly kind: VerifyProblemKind;
    readonly file: string;
    readonly line?: number;
    readonly column?: number;
    readonly text: string;
    /** `<file>[:<line>:<column>]: <text>`. */
    readonly message: string;
}
/** What a passing check sent, and the engine it ran on. */
interface Verification {
    /** As `@surrealdb/node` reports it, e.g. `4.0.1`. */
    readonly engine: string;
    /** The complete texts sent, by file name. */
    readonly sent: ReadonlyArray<string>;
    /** The fragments and templates, which cannot be sent as they stand. */
    readonly notSent: ReadonlyArray<string>;
}
declare const StatementVerificationError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementVerificationError";
} & Readonly<A>;
/** The engine refused or miscounted a text, or a schema file failed. */
declare class StatementVerificationError extends StatementVerificationError_base<{
    readonly engine: string;
    readonly problems: ReadonlyArray<VerifyProblem>;
    readonly message: string;
}> {
}
/**
 * Checks authored texts on a discarded in-memory engine (`@surrealdb/node`,
 * an optional peer, imported only here): loads `schema`, then sends each
 * complete text once with no bindings, in scope and file order, on one
 * database. Fails with {@link StatementVerificationError} on a parse error,
 * a result count other than the analyzer's `slots`, a schema file that does
 * not apply, or a text that does not finish within `timeoutSeconds`. A text
 * that does not finish is a problem of kind `timeout` however the engine
 * reports it: it did not finish within the limit on an empty database with
 * no bindings, so its result count was not verified. It is never reported as
 * verified and never as a parse error. Fails with `TestingError` when the
 * engine is not installed or does not start.
 *
 * The texts run: writes land in the discarded database, and the engine
 * denies `http::` functions, network targets and scripting, so nothing a
 * text does reaches outside it.
 */
declare const verifyStatements: (input: VerifyInput) => Effect.Effect<Verification, StatementVerificationError | TestingError>;

export { IndexExpectationError, KeyRangeExpectationError, OperationExpectationError, StatementVerificationError, TestDatabase, TestingError, checkConstraintErrors, conflict, conflictingSession, events, expectIndex, expectKeyRange, expectNoIndex, expectOperation, expectRollback, explain, failure, fake, fakeLayer, fromConnection, indexConflict, indexesOf, keyRangesOf, layerFrom, loadSchema, memory, memoryLayer, recordExists, recordUser, result, schemaDrift, thrown, unsupported, verifyStatements };
export type { Call, Connection, Database, DeclaredStore, DeclaredTable, Explained, FakeClient, KeyRange, MemoryOptions, RecordUser, RecordUserOptions, Reply, SchemaDifference, Script, Verification, VerifyFile, VerifyInput, VerifyProblem, VerifyProblemKind };
