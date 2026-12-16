import { Schema, Effect, Schedule, Stream } from 'effect';
import { Delivery, ServerFailure, DateTime, Decimal, Duration, Uuid, Surreal, Capability, HttpQueryBudget } from 'surrealdb';
import { f as FunctionDescriptor } from './table-Dzo4_suT.js';
import { B as BindingUses } from './uses-D--Wj5lt.js';
import * as effect_Cause from 'effect/Cause';
import * as effect_Types from 'effect/Types';

declare const StatementEncodeError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementEncodeError";
} & Readonly<A>;
/**
 * A binding's value failed its codec, or its encoded value is not one the
 * SDK sends without loss (`path` says where inside it). Nothing was sent:
 * an out-of-range decimal or datetime, for instance, would otherwise hang
 * the request, and a lone surrogate or a class instance would be altered.
 */
declare class StatementEncodeError extends StatementEncodeError_base<{
    readonly statement: string;
    readonly binding: string;
    /** Where inside the encoded value the problem is; empty for the value. */
    readonly path?: ReadonlyArray<string | number>;
    readonly message: string;
}> {
    toJSON(): unknown;
}
declare const StatementScopeError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementScopeError";
} & Readonly<A>;
/**
 * `transaction` refused its statements before sending anything, because
 * they cannot share one variable scope or one transaction: a binding
 * another statement `LET`s, one name bound to two different values, or a
 * statement that writes its own `BEGIN`, `COMMIT` or `CANCEL`.
 */
declare class StatementScopeError extends StatementScopeError_base<{
    readonly statement: string;
    /** The binding at issue; absent for a statement's own transaction. */
    readonly binding?: string;
    readonly message: string;
}> {
}
declare const StatementRequestError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementRequestError";
} & Readonly<A>;
/** The request failed: transport, permissions, a SurrealQL error. */
declare class StatementRequestError extends StatementRequestError_base<{
    readonly statement: string;
    readonly message: string;
    readonly cause: unknown;
    /**
     * Whether the request reached the server, when `cause` is an instance of an
     * SDK error class (`isSurrealError(cause)` -> `deliveryOf(cause)`). Absent
     * for non-SDK errors or a second installed copy of `surrealdb` (unlike the
     * shape-based `serverKind`).
     */
    readonly delivery?: Delivery;
}> {
    toJSON(): unknown;
}
declare const StatementThrown_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementThrown";
} & Readonly<A>;
/**
 * The statement raised one of the `THROW` messages it declares. A message
 * it does not declare is a {@link StatementUnexpectedThrow}. When the part
 * that declares the message carries `source` and `throwsAt`, so does this.
 *
 * The message may be thrown by an event that a write of the statement
 * fired. The engine then names the event in front of the message; `reason`
 * is the thrown text alone, and `event` and `events` say which event it
 * came through.
 */
declare class StatementThrown<Reason extends string = string> extends StatementThrown_base<{
    readonly statement: string;
    readonly reason: string;
    /** Where the declaring part came from, such as its `.surql` file. */
    readonly source?: string;
    /** The lines of `source` that throw this message. */
    readonly lines?: ReadonlyArray<number>;
    /**
     * The event that a write of the statement fired, when the message was
     * thrown inside an event: the first of `events`.
     */
    readonly event?: string;
    /**
     * Every event the message passed through, outermost first, when it was
     * thrown inside an event. The last is the event whose body threw; the
     * ones before it are events whose own writes fired the next.
     */
    readonly events?: ReadonlyArray<string>;
}> {
    readonly reason: Reason;
    get message(): string;
}
declare const StatementUnexpectedThrow_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementUnexpectedThrow";
} & Readonly<A>;
/**
 * The statement raised a `THROW` whose message it does not declare: a
 * dynamic message, or text that changed without its declaration.
 */
declare class StatementUnexpectedThrow extends StatementUnexpectedThrow_base<{
    readonly statement: string;
    /**
     * The thrown text, without the engine's prefixes, available for
     * deliberate inspection.
     */
    readonly reason: string;
    /** As for {@link StatementThrown}: the event a write of the statement fired. */
    readonly event?: string;
    /** As for {@link StatementThrown}: every event the message passed through. */
    readonly events?: ReadonlyArray<string>;
    readonly cause: unknown;
}> {
    get message(): string;
    toJSON(): unknown;
}
declare const StatementConflict_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementConflict";
} & Readonly<A>;
/**
 * The engine reported a transaction conflict with a concurrent write. The
 * request changed nothing and can be sent again.
 */
declare class StatementConflict extends StatementConflict_base<{
    readonly statement: string;
    readonly message: string;
    readonly cause: unknown;
}> {
    toJSON(): unknown;
}
declare const StatementIndexConflict_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementIndexConflict";
} & Readonly<A>;
/**
 * A write would duplicate a value of a unique index the statement declares
 * (`uniqueIndexes`; a write builder declares its table's). Nothing was
 * written by the statement that failed. SurrealDB reports the index by name
 * only, so a write that calls a function writing to another table with an
 * index of the same name reports that index under this name.
 *
 * The message names the statement and the index. The duplicated value and
 * the record that holds it are only in the engine's error, `cause`.
 *
 * `UPSERT`, `INSERT IGNORE` and `INSERT … ON DUPLICATE KEY UPDATE` are
 * SurrealDB's own ways to write a row whose value may be taken; this error
 * is for a write that expects the value to be free.
 */
declare class StatementIndexConflict<Index extends string = string> extends StatementIndexConflict_base<{
    /** The statement that declares the index; in a transaction, `one of …` when several do. */
    readonly statement: string;
    readonly index: string;
    readonly cause: unknown;
}> {
    readonly index: Index;
    get message(): string;
    toJSON(): unknown;
}
declare const StatementRecordExists_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementRecordExists";
} & Readonly<A>;
/**
 * A write tried to create a record whose id already exists (`CREATE` or
 * `INSERT` of an id that is taken). The id is only in the engine's error,
 * `cause`. `UPSERT`, `INSERT IGNORE` and `INSERT … ON DUPLICATE KEY UPDATE`
 * write such a record without this error.
 */
declare class StatementRecordExists extends StatementRecordExists_base<{
    /** The statement, or the transaction, that was sent. */
    readonly statement: string;
    readonly message: string;
    readonly cause: unknown;
}> {
    toJSON(): unknown;
}
declare const StatementDecodeError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementDecodeError";
} & Readonly<A>;
/**
 * The engine answered, and the answer is not what the statement declares:
 * a different number of results, a value where NONE was required, or a
 * final result its codec refuses. For a write, the client reports the failure
 * inside a {@link StatementWriteOutcomeError} and records whether the engine
 * acknowledged the write before decoding failed.
 */
declare class StatementDecodeError extends StatementDecodeError_base<{
    readonly statement: string;
    /** The 1-based result that failed, or 0 for the count of results. */
    readonly slot: number;
    /**
     * The request succeeded and the statement is not known to be
     * read-only, so whatever it wrote is committed although the result
     * could not be decoded. The message says whether it certainly wrote or
     * may have.
     */
    readonly committed: boolean;
    readonly message: string;
}> {
}
declare const StatementEmptyResult_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementEmptyResult";
} & Readonly<A>;
/**
 * A statement that always returns a row when it applies (a `create` or
 * `relate` that returns rows) returned NONE or an empty list. SurrealDB
 * reports a write the session's permissions deny as an empty result,
 * without an error, so the session may lack permission; nothing was
 * written by that statement.
 */
declare class StatementEmptyResult extends StatementEmptyResult_base<{
    readonly statement: string;
    /** The 1-based result that was empty. */
    readonly slot: number;
    readonly message: string;
}> {
}
declare const StatementWriteOutcomeError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementWriteOutcomeError";
} & Readonly<A>;
/**
 * A write or a statement that may write returned data its result codec refused.
 * `cause.committed` is true after the engine acknowledged the request. A
 * stream can fail while decoding provisional rows, before the write is
 * acknowledged. Read back the data before replaying the request.
 */
declare class StatementWriteOutcomeError extends StatementWriteOutcomeError_base<{
    /** The statement, or the transaction, that was sent. */
    readonly request: string;
    readonly cause: StatementDecodeError;
}> {
    get message(): string;
}
/**
 * Every error of running a statement that can `THROW` the messages `Throws`
 * and duplicate a value of the unique indexes `Unique`. As for
 * `Statement`, leaving `Unique` out means any index.
 */
type StatementError<Throws extends string = never, Unique extends string = string> = StatementEncodeError | StatementScopeError | StatementRequestError | StatementUnexpectedThrow | StatementConflict | StatementRecordExists | StatementDecodeError | StatementEmptyResult | StatementWriteOutcomeError | ([Throws] extends [never] ? never : StatementThrown<Throws>) | ([Unique] extends [never] ? never : StatementIndexConflict<Unique>);
declare const StatementUnsupported_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StatementUnsupported";
} & Readonly<A>;
/** The transport or engine lacks a required feature. No write request was sent. */
declare class StatementUnsupported extends StatementUnsupported_base<{
    readonly feature: 'interactive transaction' | 'live query' | 'stream';
    readonly statement?: string;
    readonly message: string;
    readonly cause?: unknown;
}> {
    toJSON(): unknown;
}
declare const TransactionOutcomeUnknown_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "TransactionOutcomeUnknown";
} & Readonly<A>;
/** The commit was sent and no answer arrived. Read back before retrying. */
declare class TransactionOutcomeUnknown extends TransactionOutcomeUnknown_base<{
    readonly message: string;
    readonly cause: unknown;
}> {
    toJSON(): unknown;
}
declare const BulkWriteError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "BulkWriteError";
} & Readonly<A>;
/** A non-atomic bulk write failed after committing any preceding chunks. */
declare class BulkWriteError<Throws extends string = never, Unique extends string = string> extends BulkWriteError_base<{
    readonly statement: string;
    /** Zero-based index of the failed chunk. */
    readonly chunk: number;
    readonly chunksCommitted: number;
    readonly rowsCommitted: number;
    /** Final counts, including the current chunk if acknowledged but undecodable. */
    readonly outcome?: BulkOutcome;
    readonly cause: StatementError<Throws, Unique>;
}> {
}
declare const LiveQueryClosed_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "LiveQueryClosed";
} & Readonly<A>;
/** The live query ended without the caller closing it. */
declare class LiveQueryClosed extends LiveQueryClosed_base<{
    readonly statement: string;
    readonly reason: 'killed' | 'disconnected' | 'gap' | 'overflow';
    readonly message: string;
}> {
}
declare const WatchQueryClosed_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "WatchQueryClosed";
} & Readonly<A>;
/** The observer's connection, authority or notification feed was lost. */
declare class WatchQueryClosed extends WatchQueryClosed_base<{
    readonly statement: string;
    readonly reason: 'disconnected' | 'session-closed' | 'identity-changed' | 'authentication' | 'source-gap' | 'source-overflow';
    readonly message: string;
}> {
}

/**
 * A statement: one request to SurrealDB, described as a value.
 *
 * The SurrealQL text is static. Every value enters through a named binding
 * that carries its own codec, so the text never depends on input, and the
 * final result is decoded by a codec the statement names. Nothing here talks
 * to a database: `effect-surrealkit/client` runs statements.
 *
 * A statement is also a typed statement of the SurrealDB SDK's protocol,
 * version 1 (`"~surrealdb/statement": 1`, `text`, `bind`, `decode`,
 * `classify`), so the SDK's `execute` runs it with no adapter: `bind` encodes
 * the input through the codecs and checks every value, `decode` checks the
 * number of results and decodes the one at `valueSlot`, and `classify` turns
 * a declared `THROW`, a transaction conflict, a record that exists or a
 * duplicate on a declared unique index into the client's own error.
 */

/** A codec that needs no services, so a statement needs only a client. */
type Codec = Schema.Codec<unknown, unknown, never, never>;
/** The codec of each named binding of a statement or expression. */
type Params = {
    readonly [name: string]: Codec;
};
/** No bindings. */
type NoParams = Record<never, never>;
/** Flattens an intersection so hovers and errors show one object. */
type Simplify<A> = {
    readonly [K in keyof A]: A[K];
} & {};
type OptionalNames<P extends Params> = {
    [K in keyof P]: undefined extends P[K]['Type'] ? K : never;
}[keyof P];
/**
 * The values a caller supplies: one per binding, as the codec's decoded type,
 * in the order the statement reads them. A binding whose codec accepts
 * `undefined` (NONE) may be omitted.
 */
type Input<P extends Params> = Simplify<{
    readonly [K in keyof P as undefined extends P[K]['Type'] ? never : K]: P[K]['Type'];
} & {
    readonly [K in keyof P as undefined extends P[K]['Type'] ? K : never]?: P[K]['Type'];
}>;
type RequiredNames<P extends Params> = Exclude<keyof P, OptionalNames<P>>;
/**
 * The expected type of the input of a statement reading `P`, given the
 * input as the caller wrote it, `I`: `Input<P>`, unless `I` leaves a
 * binding without a value and names nothing else, when it is a message
 * naming each such binding. The compiler reports an unknown or misspelt
 * name and a wrong value against `Input<P>` as it always does.
 *
 * The first branch is never taken (no statement reads `never`); it is where
 * the compiler infers `I` from the argument. It tests `P`, not `I`, because
 * the compiler narrows `I` to `never` inside a branch that tests `I`
 * against `never`. The second tests `I` against `Input<P>` itself, so
 * generic code that forwards an `Input<P>` passes.
 */
type CheckedInput<P extends Params, I> = [P] extends [never] ? I : [I] extends [Input<P>] ? Input<P> : [Exclude<keyof I, keyof P>] extends [never] ? [Exclude<RequiredNames<P>, keyof I>] extends [never] ? Input<P> : `binding \`${Exclude<RequiredNames<P>, keyof I> & string}\` has no value` : Input<P>;
declare const StatementTypeId = "~effect-surrealkit/Statement";
/** The key and version of the SDK's typed-statement protocol. */
declare const SdkStatementKey = "~surrealdb/statement";
/** What `classify` gives in place of a server failure. */
type Classified<Throws extends string, Unique extends string> = StatementRequestError | StatementConflict | StatementRecordExists | StatementIndexConflict<Unique> | StatementThrown<Throws> | StatementUnexpectedThrow;
/**
 * - `sql`: the SurrealQL text, one or more statements.
 * - `params`: the codec of every binding the text reads. Values are encoded
 *   through them before anything is sent.
 * - `result`: decodes the result at `valueSlot`.
 * - `slots`: how many results the text returns, one per top-level statement.
 *   Every one but the one at `valueSlot` must be NONE (`LET`, guards,
 *   `BEGIN`, `COMMIT`).
 * - `valueSlot`: the 1-based position of the result `result` decodes,
 *   `slots` unless the text ends with transaction control (`sequence`
 *   derives it; `make` takes it as declared).
 * - `throws`: the `THROW` messages the text can raise, which a client
 *   surfaces as a typed error rather than a request failure.
 * - `uniqueIndexes`: the unique indexes a write of the text can duplicate a
 *   value of, by name (absent when none), which a client surfaces as a typed
 *   `StatementIndexConflict` rather than a request failure. Write builders
 *   take them from the table's `indexes`; `make` and `sequence` take them as
 *   declared.
 * - `defines`: the names the text `LET`s at the top level. Statements in one
 *   transaction share one variable scope, so a client refuses to bind a name
 *   another statement of the same transaction defines.
 * - `transactional`: the text writes its own `BEGIN`, `COMMIT` or `CANCEL`,
 *   so it cannot run inside a client's `transaction`.
 * - `writes`: whether the text changes data or schema, in three states.
 *   `true`: it certainly does, so a client that cannot decode its result
 *   says its writes are committed. `false`: it certainly does not, so a
 *   result that does not decode is a plain `StatementDecodeError`. Absent:
 *   unknown (authored text can call a function that writes), so a client
 *   says any writes it made are committed. Write builders set `true`, a
 *   `select` of stored fields `false`; `sequence` derives it from its
 *   parts; `make` takes it as declared.
 * - `nonEmpty`: the last result is a row, or a non-empty list, whenever
 *   the statement applies (`create` and `relate` returning rows), so a
 *   client reports NONE or an empty list as an empty result, which
 *   permissions cause.
 * - `sources`: where the text came from (the `source` of each part), for
 *   messages and tracing.
 * - `variant`: for a variant of a statement family, the key that selected
 *   it (`axis=value, …`). The statement's name is the family's, so its
 *   metrics are the family's; a run records the key on its span.
 * - `throwSites`: for a `THROW` message, the source and lines of the
 *   first part that declares it with both.
 * - `tables`, `functions` and `openTargets`: the static tables the text
 *   reads and writes, the custom functions it calls, and whether some
 *   target is not a static name, so the lists may be incomplete.
 *   `sequence` sets them, the union over its parts; builders leave them
 *   out; `make` takes them as declared.
 */
interface Statement<P extends Params = Params, R extends Codec = Codec, Throws extends string = never, Unique extends string = string> {
    readonly [StatementTypeId]: typeof StatementTypeId;
    /** The version of the SDK's typed-statement protocol this value speaks. */
    readonly [SdkStatementKey]: 1;
    /** The text, as the SDK's protocol names it: `sql`. */
    readonly text: string;
    /**
     * The bindings for an input: encoded by the codecs, every value checked.
     * The SDK's `execute` takes the input whole, `{}` when nothing is bound.
     */
    bind(input: Input<P>): Effect.Effect<Readonly<Record<string, unknown>>, StatementEncodeError | StatementScopeError>;
    /** The result, from the answer of every statement of the text. */
    decode(results: ReadonlyArray<unknown>): Effect.Effect<R['Type'], StatementDecodeError | StatementEmptyResult | StatementWriteOutcomeError>;
    /** What a server failure becomes. */
    readonly classify: (error: ServerFailure) => Classified<Throws, Unique>;
    readonly name: string;
    readonly sql: string;
    readonly params: P;
    readonly result: R;
    readonly slots: number;
    readonly valueSlot: number;
    readonly throws: ReadonlyArray<Throws>;
    readonly uniqueIndexes?: ReadonlyArray<Unique>;
    readonly defines: ReadonlyArray<string>;
    readonly transactional: boolean;
    readonly writes?: boolean;
    readonly nonEmpty?: boolean;
    readonly sources?: ReadonlyArray<string>;
    readonly variant?: string;
    readonly throwSites?: Readonly<Record<string, ThrowSite>>;
    readonly tables?: {
        readonly read: ReadonlyArray<string>;
        readonly written: ReadonlyArray<string>;
    };
    readonly functions?: ReadonlyArray<string>;
    readonly openTargets?: boolean;
    /**
     * What each binding is used as, where the analyzer could tell: an
     * argument of a custom function, the key of a `type::record`, or a
     * field of the one table a query targets. `sequence` sets it, merged
     * over its parts for the names that remain bindings, when there is any;
     * `make` takes it as declared.
     */
    readonly uses?: BindingUses;
}
/** Where a declared `THROW` message comes from. */
interface ThrowSite {
    readonly source: string;
    readonly lines: ReadonlyArray<number>;
}
/** Any statement, whatever it binds, returns, throws and can duplicate. */
type AnyStatement = Statement<Params, Codec, string, string>;
/** The decoded result of a statement. */
type Result<S> = S extends Statement<Params, infer R, string, string> ? R['Type'] : never;
/** The messages a statement declares it can `THROW`. */
type Thrown<S> = S extends Statement<Params, Codec, infer T, string> ? T : never;
/** The unique indexes a statement declares it can duplicate a value of. */
type UniqueIndexes<S> = S extends Statement<Params, Codec, string, infer U> ? U : never;
declare const isStatement: (value: unknown) => value is AnyStatement;
/**
 * Declares a statement from its parts. The text is stored with exactly one
 * final `;`. Nothing checks that `params` are the
 * names `sql` reads, nor that `defines` and `transactional` say what the text
 * does, so prefer a builder (`select`, `create`, …) or, for authored
 * SurrealQL, `part` and `sequence`, which derive all of it from the text.
 *
 * One cheap check runs: text that appears to `LET` a name at the top level
 * must declare `defines`, since a transaction relies on it to refuse a
 * binding that the `LET` would shadow.
 */
declare const make: <const P extends Params, R extends Codec, const Throws extends string = never, const Unique extends string = never>(options: {
    readonly name?: string;
    readonly sql: string;
    readonly params: P;
    readonly result: R;
    readonly slots?: number;
    /** The 1-based result `result` decodes, in `1..slots`. Default `slots`. */
    readonly valueSlot?: number;
    readonly throws?: ReadonlyArray<Throws>;
    /**
     * The unique indexes a write of the text can duplicate a value of, by
     * name. A duplicate on one of them fails with `StatementIndexConflict`,
     * on any other with `StatementRequestError`. Default none.
     */
    readonly uniqueIndexes?: ReadonlyArray<Unique>;
    /** The names the text `LET`s at the top level. Default none. */
    readonly defines?: ReadonlyArray<string>;
    /** The text writes its own `BEGIN`, `COMMIT` or `CANCEL`. Default false. */
    readonly transactional?: boolean;
    /** The text can change data or schema. Default false. */
    readonly writes?: boolean;
    /**
     * The last result is a row or a non-empty list whenever the statement
     * applies. Default false.
     */
    readonly nonEmpty?: boolean;
    /** Where the text came from. */
    readonly sources?: ReadonlyArray<string>;
    /** The source and lines of each declared `THROW` message. */
    readonly throwSites?: Readonly<Record<string, ThrowSite>>;
    /** The static tables the text reads and writes. Default unknown. */
    readonly tables?: {
        readonly read: ReadonlyArray<string>;
        readonly written: ReadonlyArray<string>;
    };
    /** The custom functions the text calls. Default unknown. */
    readonly functions?: ReadonlyArray<string>;
    /** Some target is not a static table name. Default unknown. */
    readonly openTargets?: boolean;
    /** What each binding is used as, where known. Default unknown. */
    readonly uses?: BindingUses;
}) => Statement<P, R, Throws, Unique>;
/**
 * `statement`, also declaring `messages`: `THROW` messages its own text does
 * not raise but a run of it can meet, because an event of a table it writes
 * throws them (or a function it calls does). A client then fails with a typed
 * `StatementThrown` for each of them, where it would otherwise report a
 * `StatementUnexpectedThrow`.
 *
 * Nothing checks the messages against the schema: an event is not part of the
 * statement's text. A builder (`create`, `update`, …) declares no message,
 * and `part` refuses one its text never throws, so this is how a write says
 * what the events it fires can throw.
 *
 * @example
 * ```ts
 * const addReading = declareThrows(
 *   create(ReadingTable).content(param('reading', ReadingCreate)).build(),
 *   ['reading_refused'],
 * );
 * ```
 */
declare const declareThrows: <P extends Params, R extends Codec, Throws extends string, Unique extends string, const More extends string>(statement: Statement<P, R, Throws, Unique>, messages: ReadonlyArray<More>) => Statement<P, R, Throws | More, Unique>;

/**
 * Expressions: SurrealQL fragments as plain values.
 *
 * An expression carries its static text, the codec of the value it yields
 * (in the native world, so a returned value decodes with it) and the codec of
 * every binding it reads. Combining expressions combines their bindings, so
 * a statement cannot read a binding it did not declare.
 */

declare const ExprTypeId = "~effect-surrealkit/Expr";
interface ExprData<S extends Codec, P extends Params> {
    readonly codec: S;
    readonly sql: string;
    readonly params: P;
    /** How loosely the text binds, which decides where it needs parentheses. */
    readonly level: Level;
    /** Set when the text is a field path of the row. */
    readonly path?: PathData;
    /** What the text reads besides its bindings; absent when nothing. */
    readonly context?: Context;
}
/**
 * The row a row object's field paths read: a select's or a write's row, the
 * edge a step's `where` reads, the record a destructuring reads, or the node
 * a recursive path repeats its step from. A path's text is relative, so it
 * reads whichever row is current where it is placed; the scope says which
 * row it was written for.
 *
 * @internal
 */
declare class RowScope {
    readonly kind: 'select' | 'write' | 'edge' | 'target' | 'reached' | 'node';
    readonly table: string;
    constructor(kind: 'select' | 'write' | 'edge' | 'target' | 'reached' | 'node', table: string);
}
/**
 * Which row of each table a statement reads: the generated `select` row of
 * a privileged reader, or the `visible` row of a session whose field
 * permissions may hide fields (`readAs`).
 */
type Reader = 'privileged' | 'restricted';
/**
 * What an expression reads besides its bindings, merged wherever expressions
 * are combined ({@link derive}) and checked where a callback's result is
 * placed ({@link admit}) and where a statement is built.
 *
 * @internal
 */
interface Context {
    /** Each row whose field paths the text reads, with the first field read. */
    readonly reads?: ReadonlyMap<RowScope, string>;
    /** `parent(row.field)` reads not yet inside a step's `where`. */
    readonly loose?: ReadonlyMap<RowScope, string>;
    /** `parent(row.field)` reads inside a step's `where`, awaiting their select. */
    readonly placed?: ReadonlyMap<RowScope, string>;
    /** The readers of the store views the text reads records through. */
    readonly readers?: ReadonlySet<Reader>;
}
/**
 * Where a field path starts: the top-level field it reads, as the row
 * schema names it and as the text spells it.
 *
 * @internal
 */
interface PathData {
    readonly root: string;
    readonly rootSql: string;
}
/**
 * Binding strength, loosest last: a field, binding, literal or call; a
 * comparison; a conjunction; a disjunction; raw text of unknown shape.
 *
 * @internal
 */
declare const Level: {
    readonly atom: 0;
    readonly comparison: 1;
    readonly and: 2;
    readonly or: 3;
    readonly raw: 4;
};
/** @internal */
type Level = (typeof Level)[keyof typeof Level];
/**
 * A SurrealQL expression yielding a value of codec `S`, reading the bindings
 * `P`. Its data sits under one key so that a row's nested fields can be
 * plain properties without ever colliding with it.
 */
interface Expr<S extends Codec = Codec, P extends Params = Params> {
    readonly [ExprTypeId]: ExprData<S, P>;
}
/**
 * A field path of the row (`name`, `address.city`, `phones[0]`): what
 * `ORDER BY` accepts. The row's field expressions are paths, and so is an
 * element of one ({@link at}); nothing else is.
 */
interface Path<S extends Codec = Codec> extends Expr<S, NoParams> {
    readonly [ExprTypeId]: ExprData<S, NoParams> & {
        readonly path: PathData;
    };
}
/** The codec of the value an expression yields. */
type CodecOf<E> = E extends Expr<infer S, Params> ? S : never;
/** The bindings an expression reads. */
type ParamsOf<E> = E extends Expr<Codec, infer P> ? P : never;
type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (value: infer I) => void ? I : never;
/** The bindings several expressions read together. */
type ParamsOfAll<E> = [ParamsOf<E>] extends [never] ? NoParams : UnionToIntersection<ParamsOf<E>> extends infer I extends Params ? I : NoParams;
declare const isExpr: (value: unknown) => value is Expr;
/** Whether `value` is a field path of a row. */
declare const isPath: (value: unknown) => value is Path;
/** The codec of the value `expr` yields. */
declare const codecOf: <S extends Codec>(expr: Expr<S, Params>) => S;
/** The SurrealQL text of `expr`. */
declare const sqlOf: (expr: Expr) => string;
/** The codec of each binding `expr` reads. */
declare const paramsOf: <P extends Params>(expr: Expr<Codec, P>) => P;
/**
 * `$parent.field`: a field of the row of the select a step sits directly
 * under, read from the step's `where`, whose own field paths read the edge.
 * `field` is a field path of that select's row.
 *
 * It is accepted only there: SurrealDB 3.3 and 4.0 agree on `$parent` in a
 * step's `where` directly under a select's row (chained steps and a step
 * from a binding included), and disagree inside a destructuring (3.3 binds
 * the outer row, 4.0 the destructured record), under a recursive path and
 * under a bare `RETURN` or a block, so each of those refuses it when the
 * statement is built.
 *
 * @example
 * select(PersonTable).project((row) => ({
 *   peers: outgoing(store, row.id, 'knows', {
 *     where: (edge) => ne(edge.out, parent(row.id)),
 *   }),
 * }));
 * // SELECT id->(knows WHERE out != $parent.id)->? AS peers FROM ⟨person⟩
 */
declare const parent: <const F extends Expr>(field: F extends Path ? F : "`parent` takes a field path of a select\u2019s row, like `parent(row.name)`") => Expr<CodecOf<F>, NoParams>;
/**
 * A named binding. The value is supplied when the statement runs and is
 * encoded through `codec` first, so a value the codec refuses never reaches
 * the engine.
 */
declare const param: <const Name extends string, S extends Codec>(name: Name, codec: S) => Expr<S, { readonly [K in Name]: S; }>;
/** A value SurrealQL can spell as a literal without a codec. */
type Primitive = string | number | boolean | bigint | null | undefined;
/** The codec of an inline primitive. */
type LiteralCodec<V> = [V] extends [null] ? Schema.Null : [V] extends [undefined] ? Schema.Undefined : V extends string | number | boolean | bigint ? Schema.Literal<V> : never;
/**
 * A constant written into the statement text. The constant is part of the
 * statement, not input: it is fixed when the statement is defined, and is
 * spelt as SurrealQL spells it (`s"…"`, `d"…"`, `r"…"`).
 *
 * With a codec, the value is encoded through it first, so SDK values
 * (`DateTime`, `RecordId`, `Duration`, …) and nested data can be inlined.
 * Every part is then checked as a binding of its kind would be: a string
 * must be well-formed and an integer must fit a signed 64-bit int. A
 * datetime is written with `dateTimeToString`. A `Set`, a `Map`, bytes and
 * other values without a faithful literal are refused.
 * Never pass request input here: bind it with {@link param}.
 */
declare function literal<const V extends Primitive>(value: V): Expr<LiteralCodec<V>, NoParams>;
declare function literal<S extends Codec>(value: S['Type'], codec: S): Expr<S, NoParams>;
/** An expression, or a primitive to inline with {@link literal}. */
type Operand = Expr | Primitive;
/** The stored type an operand compares as. */
type OperandEncoded<V> = V extends Expr<infer S, Params> ? S['Encoded'] : V;
/** The bindings an operand reads. */
type OperandParams<V> = V extends Expr<Codec, infer P> ? P : NoParams;
/**
 * Raw SurrealQL with a declared codec and bindings: the escape hatch for
 * what the typed functions do not cover yet. Nothing checks the text, its
 * bindings or its codec, and the text is used as written, so it must never
 * be built from input.
 */
declare const unsafeExpr: <S extends Codec, P extends Params = NoParams>(options: {
    readonly sql: string;
    readonly codec: S;
    readonly params?: P;
    /** Set when the text needs no parentheses as an operand. */
    readonly atomic?: boolean;
}) => Expr<S, P>;
/**
 * The right operand `V`, when its stored type `B` compares with the left
 * operand's stored type `A`: one is assignable to the other. Refinements
 * and brands sit on the decoded type, so a branded or narrowed binding
 * still compares with its column, while a string never compares with an
 * int. Otherwise the operand's expected type is a message saying so.
 */
type Comparable<A, B, V> = [A] extends [B] ? V : [B] extends [A] ? V : 'these operands never compare: their stored types do not overlap';
type BooleanCodec = Schema.Codec<unknown, boolean, never, never>;
/** `left = right` */
declare const eq: <A extends Codec, PA extends Params, const B extends Operand>(left: Expr<A, PA>, right: Comparable<A["Encoded"], OperandEncoded<B>, B>) => Expr<Schema.Boolean, PA & OperandParams<B>>;
/** `left != right` */
declare const ne: <A extends Codec, PA extends Params, const B extends Operand>(left: Expr<A, PA>, right: Comparable<A["Encoded"], OperandEncoded<B>, B>) => Expr<Schema.Boolean, PA & OperandParams<B>>;
/** `left < right` */
declare const lt: <A extends Codec, PA extends Params, const B extends Operand>(left: Expr<A, PA>, right: Comparable<A["Encoded"], OperandEncoded<B>, B>) => Expr<Schema.Boolean, PA & OperandParams<B>>;
/** `left <= right` */
declare const lte: <A extends Codec, PA extends Params, const B extends Operand>(left: Expr<A, PA>, right: Comparable<A["Encoded"], OperandEncoded<B>, B>) => Expr<Schema.Boolean, PA & OperandParams<B>>;
/** `left > right` */
declare const gt: <A extends Codec, PA extends Params, const B extends Operand>(left: Expr<A, PA>, right: Comparable<A["Encoded"], OperandEncoded<B>, B>) => Expr<Schema.Boolean, PA & OperandParams<B>>;
/** `left >= right` */
declare const gte: <A extends Codec, PA extends Params, const B extends Operand>(left: Expr<A, PA>, right: Comparable<A["Encoded"], OperandEncoded<B>, B>) => Expr<Schema.Boolean, PA & OperandParams<B>>;
/** Every operand holds. */
declare const and: <const A extends readonly [Expr<BooleanCodec, Params>, ...ReadonlyArray<Expr<BooleanCodec, Params>>]>(...operands: A) => Expr<Schema.Boolean, ParamsOfAll<A[number]>>;
/** At least one operand holds. */
declare const or: <const A extends readonly [Expr<BooleanCodec, Params>, ...ReadonlyArray<Expr<BooleanCodec, Params>>]>(...operands: A) => Expr<Schema.Boolean, ParamsOfAll<A[number]>>;
/** `!value` */
declare const not: <P extends Params>(value: Expr<BooleanCodec, P>) => Expr<Schema.Boolean, P>;
/** `value = NONE`: the field is absent, or the expression yields nothing. */
declare const isNone: <P extends Params>(value: Expr<Codec, P>) => Expr<Schema.Boolean, P>;
/** `value != NONE` */
declare const isNotNone: <P extends Params>(value: Expr<Codec, P>) => Expr<Schema.Boolean, P>;
/** The element type of a stored array or set. */
type ElementOf<E> = E extends ReadonlyArray<infer I> ? I : E extends ReadonlySet<infer I> ? I : never;
type ListItem = string | number | boolean | bigint | null;
/** An array or set expression, or primitives to inline as an array. */
type Collection = Expr | ReadonlyArray<ListItem>;
type CollectionEncoded<V> = V extends Expr<infer S, Params> ? S['Encoded'] : V;
/** `needle INSIDE haystack`: the value is an element of the array or set. */
declare const inside: <A extends Codec, PA extends Params, const B extends Collection>(needle: Expr<A, PA>, haystack: Comparable<A["Encoded"], ElementOf<CollectionEncoded<B>>, B>) => Expr<Schema.Boolean, PA & OperandParams<B>>;
/** `haystack CONTAINS needle`: the array or set holds the value. */
declare const contains: <A extends Codec, PA extends Params, const B extends Operand>(haystack: Expr<A, PA>, needle: Comparable<ElementOf<A["Encoded"]>, OperandEncoded<B>, B>) => Expr<Schema.Boolean, PA & OperandParams<B>>;
/** The codec an array's element decodes with. */
type ItemOf<S extends Codec> = S['Encoded'] extends ReadonlyArray<unknown> ? S extends {
    readonly value: infer I extends Codec;
} ? I : never : never;
/** A codec that also accepts NONE, unless it already does. */
type OrNone<S extends Codec> = undefined extends S['Type'] ? S : Schema.UndefinedOr<S>;
type ArrayOnly<S extends Codec> = [ItemOf<S>] extends [never] ? {
    readonly 'this expression is not an array, so it has no elements to index': S['Encoded'];
} : unknown;
/**
 * `array[index]`: one element, or NONE past the end. A negative index is
 * not an offset from the end in SurrealQL, so it is refused. An element of
 * a field path is a field path.
 */
declare function at<S extends Codec>(array: Path<S> & ArrayOnly<S>, index: number): Path<OrNone<ItemOf<S>>>;
declare function at<S extends Codec, P extends Params>(array: Expr<S, P> & ArrayOnly<S>, index: number): Expr<OrNone<ItemOf<S>>, P>;
declare const casts: {
    readonly bool: Schema.Boolean;
    readonly datetime: Schema.declareConstructor<DateTime, DateTime, readonly [], DateTime>;
    readonly decimal: Schema.declareConstructor<Decimal, Decimal, readonly [], Decimal>;
    readonly duration: Schema.declareConstructor<Duration, Duration, readonly [], Duration>;
    readonly float: Schema.Number;
    readonly int: Schema.declareConstructor<number, number, readonly [], number>;
    readonly number: Schema.declareConstructor<number | bigint | Decimal, number | bigint | Decimal, readonly [], number | bigint | Decimal>;
    readonly string: Schema.declareConstructor<string, string, readonly [], string>;
    readonly uuid: Schema.declareConstructor<Uuid, Uuid, readonly [], Uuid>;
};
/** The kinds {@link cast} converts to, and the codec each yields. */
type CastKind = keyof typeof casts;
/**
 * `<kind>value`: SurrealQL's cast. The engine fails the statement when the
 * value cannot be converted.
 */
declare const cast: <K extends CastKind, P extends Params>(kind: K, value: Expr<Codec, P>) => Expr<(typeof casts)[K], P>;
/** A function descriptor whose codecs need no services. */
type PureFunction = FunctionDescriptor & {
    readonly args: Codec;
    readonly returns: Codec;
};
type ArgumentOf<E> = Expr<Schema.Codec<unknown, E, never, never>, Params> | Extract<E, Primitive>;
type ArgumentsOf<T extends ReadonlyArray<unknown>> = {
    readonly [I in keyof T]: ArgumentOf<T[I]>;
};
/** The arguments a generated function accepts, as expressions. */
type CallArguments<F extends PureFunction> = F['args']['Encoded'] extends infer T extends ReadonlyArray<unknown> ? ArgumentsOf<T> : never;
type Ordinals = readonly [
    'first',
    'second',
    'third',
    'fourth',
    'fifth',
    'sixth',
    'seventh',
    'eighth',
    'ninth',
    'tenth'
];
type OrdinalOf<I> = I extends keyof Ordinals ? Ordinals[I] : 'next';
/**
 * The function `F`, or a message when `A` leaves out an argument it needs.
 * An argument past the last is refused where it is ({@link CheckedArguments}).
 */
type CallTarget<F extends PureFunction, A extends ReadonlyArray<unknown>> = A['length'] extends CallArguments<F>['length'] ? F : [Exclude<keyof A & `${number}`, keyof CallArguments<F>>] extends [never] ? `\`${F['name']}\` needs more than ${A['length']} ${A['length'] extends 1 ? 'argument' : 'arguments'}` : F;
/**
 * The arguments `A` as the caller wrote them, each checked against the
 * parameter in its position: one that does not fit, or one past the last
 * parameter, is typed as a message naming the position.
 */
type CheckedArguments<F extends PureFunction, A extends ReadonlyArray<unknown>> = {
    readonly [I in keyof A]: I extends keyof CallArguments<F> ? A[I] extends CallArguments<F>[I] ? A[I] : `\`${F['name']}\` does not accept this as its ${OrdinalOf<I>} argument` : `\`${F['name']}\` takes no ${OrdinalOf<I>} argument`;
};
/**
 * Calls a `DEFINE FUNCTION` through its generated descriptor: the arguments
 * are checked against the declared parameter kinds, trailing optional ones
 * may be left out, and the result decodes with the declared return kind.
 */
declare const call: <F extends PureFunction, const A extends ReadonlyArray<unknown>>(fn: CallTarget<F, A>, ...args: CheckedArguments<F, A>) => Expr<F["returns"], ParamsOfAll<A[number]>>;

/** The names of the bindings whose decoded values are lists. */
type ListBindingsOf<P extends Params> = {
    [K in keyof P]-?: [P[K]['Type']] extends [never] ? never : [P[K]['Type']] extends [ReadonlyArray<unknown>] ? K : never;
}[keyof P] & string;
type BulkInput<P extends Params, K extends ListBindingsOf<P>, E, R> = Omit<Input<P>, K> & {
    readonly [Key in K]: Iterable<ElementOf<P[Key]['Type']>> | Stream.Stream<ElementOf<P[Key]['Type']>, E, R>;
};
interface BulkProgress {
    /** Chunks finished so far. */
    readonly chunks: number;
    /** Rows finished so far. */
    readonly rows: number;
    /** Total row count when the collection exposes its size. */
    readonly total: number | undefined;
}
/** A disjoint accounting of non-atomic input rows. Unknown totals stay unknown. */
interface BulkOutcome {
    readonly rowsCommitted: number;
    readonly chunksCommitted: number;
    readonly rowsFailed: number;
    readonly rowsUncertain: number;
    readonly rowsUnsent: number | undefined;
    readonly interrupted: boolean;
}
interface BulkOptions<K extends string, Row, E = never, R = never> {
    /** The list binding that holds the rows. */
    readonly over: K;
    /** Rows per request. A positive integer; defaults to 500. */
    readonly chunk?: number;
    /** Non-atomic root only. After preflight, runs once on success, failure or interruption. */
    readonly onOutcome?: (outcome: BulkOutcome) => Effect.Effect<void, never, R>;
    /** Commit all chunks together (default) or each chunk separately. */
    readonly atomic?: boolean;
    /** Called with the original rows before sending each chunk. Its failure stops the write. */
    readonly beforeChunk?: (chunk: {
        readonly index: number;
        readonly rows: ReadonlyArray<Row>;
    }) => Effect.Effect<void, E, R>;
    /** Called once each chunk is acknowledged. */
    readonly onProgress?: (progress: BulkProgress) => Effect.Effect<void, never, R>;
    /** Retry the whole atomic write or the conflicting non-atomic chunk. */
    readonly retry?: Schedule.Schedule<unknown, StatementConflict>;
    readonly unsafeSkipValueCheck?: boolean;
}
interface BulkSummary<A> {
    readonly rows: number;
    readonly chunks: number;
    /** The decoded result of each chunk, in order. */
    readonly results: ReadonlyArray<A>;
}
interface HttpBulkLimits {
    /** Inclusive ceiling on the complete encoded HTTP query RPC body. */
    readonly maxRequestBytes: number;
    /** Required for unsized atomic input. */
    readonly maxAtomicRows?: number;
}
/** An opt-in HTTP bulk operation. The ordinary Client and transaction
 * methods do not acquire any new service requirements. */
declare const httpBulk: <P extends Params, R extends Codec, T extends string, K extends ListBindingsOf<P>, E = never, C = never, U extends string = never>(statement: Statement<P, R, T, U>, input: BulkInput<P, K, E, C>, options: BulkOptions<K, ElementOf<P[K]["Type"]>, E, C> & HttpBulkLimits) => Effect.Effect<BulkSummary<R["Type"]>, StatementUnsupported | TransactionOutcomeUnknown | E | StatementError<T, U> | BulkWriteError<T, U>, Surreal | C | Capability.Endpoints | HttpQueryBudget>;

export { SdkStatementKey as $, type AnyStatement as A, type BulkOptions as B, type Codec as C, type ParamsOf as D, type Expr as E, type Path as F, type OperandParams as G, type HttpBulkLimits as H, type ItemOf as I, type Operand as J, type CallArguments as K, type ListBindingsOf as L, type CastKind as M, type NoParams as N, type OrNone as O, type Params as P, type CheckedInput as Q, type Result as R, StatementConflict as S, TransactionOutcomeUnknown as T, type Collection as U, type ElementOf as V, WatchQueryClosed as W, ExprTypeId as X, type Input as Y, type PureFunction as Z, type Reader as _, type BulkOutcome as a, StatementTypeId as a0, type ThrowSite as a1, type Thrown as a2, type UniqueIndexes as a3, and as a4, at as a5, call as a6, cast as a7, codecOf as a8, contains as a9, declareThrows as aa, eq as ab, gt as ac, gte as ad, inside as ae, isExpr as af, isNone as ag, isNotNone as ah, isPath as ai, isStatement as aj, literal as ak, lt as al, lte as am, make as an, ne as ao, not as ap, or as aq, param as ar, paramsOf as as, parent as at, sqlOf as au, unsafeExpr as av, type BulkInput as aw, type BulkProgress as b, type BulkSummary as c, BulkWriteError as d, LiveQueryClosed as e, StatementDecodeError as f, StatementEmptyResult as g, StatementEncodeError as h, type StatementError as i, StatementIndexConflict as j, StatementRecordExists as k, StatementRequestError as l, StatementScopeError as m, StatementThrown as n, StatementUnexpectedThrow as o, StatementUnsupported as p, StatementWriteOutcomeError as q, httpBulk as r, type Primitive as s, type ParamsOfAll as t, type Statement as u, type Simplify as v, type LiteralCodec as w, type OperandEncoded as x, type Comparable as y, type CodecOf as z };
