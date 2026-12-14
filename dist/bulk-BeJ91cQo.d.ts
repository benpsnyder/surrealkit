import { Effect, Schedule, Result, Duration, Stream, Schema, Scope, Context, Layer } from 'effect';
import * as surrealdb from 'surrealdb';
import { Execute, Transaction, Work, Bindings, Classifier, TransactionHandle, Statement as Statement$1, TransactionBody, TransactionOptions as TransactionOptions$1, TransactionFailure, Surreal, Capability } from 'surrealdb';
import { P as Params, C as Codec, J as Input, o as Statement, d as StatementError, G as ElementOf, B as BulkWriteError, k as StatementUnsupported, S as StatementConflict, g as StatementRequestError, h as StatementScopeError, T as TransactionOutcomeUnknown, c as StatementEncodeError, a as StatementDecodeError, L as LiveQueryClosed, W as WatchQueryClosed, D as CheckedInput } from './expr-BWAdahCf.js';
import { i as LiveStatement } from './live-BGP4QBLm.js';
import { CallOptions } from 'surrealdb/promise';

/** The abort signal a request takes, as the SDK names it. */
type Signal = NonNullable<CallOptions['signal']>;
interface LiveHandle {
    readonly messages: AsyncIterable<{
        readonly action: 'CREATE' | 'UPDATE' | 'DELETE' | 'KILLED';
        readonly id?: unknown;
        readonly value?: unknown;
    }>;
    readonly kill: () => PromiseLike<void>;
}

interface TransactionOptions {
    /** Retry the whole body only for a conflict reported by this attempt’s statements or commit. */
    readonly retry?: Schedule.Schedule<unknown, StatementConflict>;
}
type TransactionRunOptions = Omit<RunOptions, 'retry'>;
interface TransactionClient {
    readonly run: <P extends Params, R extends Codec, T extends string, U extends string = never, I = Input<P>>(statement: Statement<P, R, T, U>, ...args: RunArgsWithOptions<P, I, TransactionRunOptions>) => Effect.Effect<R['Type'], StatementError<T, U>>;
    readonly transaction: <const S extends ReadonlyArray<unknown>>(statements: BoundStatements<S>, options?: TransactionRunOptions) => Effect.Effect<Results<S>, StatementError<ThrownByAny<S>, UniqueIndexesOfAny<S>>>;
    readonly bulk: <P extends Params, R extends Codec, T extends string, K extends ListBindingsOf<P>, E = never, C = never, U extends string = never>(statement: Statement<P, R, T, U>, input: BulkInput<P, K, E, C>, options: Omit<BulkOptions<K, ElementOf<P[K]['Type']>, E, C>, 'retry' | 'atomic'>) => Effect.Effect<BulkSummary<R['Type']>, StatementError<T, U> | BulkWriteError<T, U> | StatementUnsupported | E, C>;
}
type TransactionError = StatementConflict | StatementRequestError | StatementScopeError | StatementUnsupported | TransactionOutcomeUnknown;
type RegionBound = TransactionBody<never, never, never> extends (handle: TransactionHandle<infer R>) => unknown ? R : never;
interface ScopedExecute<in out Region> extends Execute<Transaction<Region>> {
}
/** The protocol-v1 executor of one transaction. No session or finalization authority. */
interface ScopedTransaction<in out Region> {
    readonly execute: ScopedExecute<Region>;
}
/** Execute a typed statement on the caller's SDK transaction, preserving its exact channels.
 * Cancellation, deadlines and conflict scheduling belong to the opener. */
declare const runOnTransaction: <Region, Args extends ReadonlyArray<unknown>, B extends Work<Bindings>, O extends Work<unknown>, F extends Classifier>(tx: TransactionHandle<Region>, statement: Statement$1<Args, B, O, F>, ...args: NoInfer<Args>) => Effect.Effect<surrealdb.ValueOf<O>, StatementScopeError | surrealdb.ExecuteFailure<B, O, F>, Transaction<Region> | surrealdb.NeedsOf<B> | surrealdb.NeedsOf<O>>;
/** Open an SDK transaction in this Effect context and lend only its executor.
 * Foreign producers retain their argument list, errors and required services. */
declare const withScopedTransaction: <A, E, R>(body: <Region extends RegionBound>(tx: ScopedTransaction<Region>) => Effect.Effect<A, E, R | Transaction<Region>>, options?: TransactionOptions$1) => Effect.Effect<A, E | StatementScopeError | StatementUnsupported | TransactionFailure, Exclude<R, Transaction<RegionBound>> | Surreal | Capability.Transactions>;

interface LiveEvent<Row, Id> {
    readonly action: 'CREATE' | 'UPDATE' | 'DELETE';
    readonly id: Id;
    /** The record after the change, or the deleted record for DELETE. */
    readonly value: Row;
}
type LiveError = StatementEncodeError | StatementRequestError | StatementScopeError | StatementDecodeError | StatementUnsupported | LiveQueryClosed;

interface PipelineOptions {
    /** Wrap each statement in its own transaction, or run its text as it is (default). */
    readonly each?: 'statement' | 'transaction';
    readonly unsafeSkipValueCheck?: boolean;
}
/** One result for each bound statement, in request order. */
type PipelineResults<S extends ReadonlyArray<unknown>> = {
    readonly [I in keyof S]: S[I] extends Bound<infer R, infer T, infer U> ? Result.Result<R['Type'], StatementError<T, U>> : never;
};

declare const BoundLiveTypeId: unique symbol;
/** A typed live statement and its bindings, paired by {@link bindLive}. */
interface BoundLive {
    readonly [BoundLiveTypeId]: 'made by bindLive';
    readonly statement: LiveStatement;
    readonly input: Readonly<Record<string, unknown>>;
}
/** Pair a live statement with the values of its bindings. */
declare const bindLive: <P extends Params, Row extends Codec, Id extends Codec, I = Input<P>>(statement: LiveStatement<P, Row, Id>, ...input: InputOf<P, I>) => BoundLive;
interface WatchQueryOptions {
    /** Explicit notification sources covering changes to the query's result. */
    readonly sources: readonly [BoundLive, ...BoundLive[]];
    /** Re-read even without a notification. Positive and finite, default 30 seconds. */
    readonly reconcileEvery?: Duration.Input;
}
type WatchQueryState<A> = {
    readonly _tag: 'Loading';
} | {
    readonly _tag: 'Stale';
} | {
    readonly _tag: 'Current';
    readonly value: A;
};
type WatchQueryError<T extends string = never, U extends string = never> = StatementError<T, U> | LiveError | WatchQueryClosed;
type WatchQuery = <P extends Params, R extends Codec, T extends string, U extends string = never, I = Input<P>>(statement: Statement<P, R, T, U>, options: WatchQueryOptions, ...input: InputOf<P, I>) => Stream.Stream<WatchQueryState<R['Type']>, WatchQueryError<T, U>>;

/**
 * Runs statements against SurrealDB through the JavaScript SDK.
 *
 * One request per statement: bindings are encoded through their codecs
 * first, and each encoded value is checked to be one the SDK sends without
 * loss, so a refused value is never sent; the answer must have the
 * declared number of results, NONE in all but the last, and a last result
 * the statement's codec accepts. Interrupting the effect aborts the request.
 */

/**
 * What a client needs from a Promise client or session of
 * `surrealdb/promise`: `runEffect`, which runs an Effect of the SDK on that
 * client's connection and session. Interactive transactions and live queries
 * also need the connection's layer to provide them.
 */
interface Queryable {
    readonly runEffect: <A, E>(program: Effect.Effect<A, E, Surreal>, options?: {
        readonly signal?: Signal | undefined;
    }) => PromiseLike<A>;
}
/** Kept for the 0.x signature; nothing is read from it. */
type ClientOptions = Record<never, never>;
interface RunOptions {
    /**
     * Sends the same, already encoded request again while the engine
     * reports a transaction conflict ({@link StatementConflict}), as the
     * schedule allows; any other failure is never retried. Safe for one
     * statement and for `transaction`, which are single atomic requests.
     * SurrealDB 4 already retries a single conflicting statement on the
     * server. Off by default.
     *
     * @example
     * client.run(bump, {}, { retry: Schedule.recurs(3) })
     */
    readonly retry?: Schedule.Schedule<unknown, StatementConflict>;
    /**
     * Skips the check that every encoded binding is a value the SDK sends
     * without loss (a `SurrealValue`, or `undefined` for NONE, with
     * well-formed strings). Codecs still run. Default false.
     */
    readonly unsafeSkipValueCheck?: boolean;
}
/**
 * The input argument: optional when no binding needs a value. `I` is the
 * input as the caller wrote it, checked by {@link CheckedInput}.
 */
type InputOf<P extends Params, I = Input<P>> = Record<never, never> extends Input<P> ? readonly [input?: CheckedInput<P, I>] : readonly [input: CheckedInput<P, I>];
/** The arguments after the statement: its input, then the options. */
type RunArgs<P extends Params, I = Input<P>> = RunArgsWithOptions<P, I, RunOptions>;
type RunArgsWithOptions<P extends Params, I, Options> = Record<never, never> extends Input<P> ? readonly [input?: CheckedInput<P, I>, options?: Options] : readonly [input: CheckedInput<P, I>, options?: Options];
/** Only {@link bind} makes a {@link Bound}: no other code can name this. */
declare const BoundTypeId: unique symbol;
/**
 * A statement together with the values of its bindings, made by
 * {@link bind}, which checks the input against the statement's bindings.
 */
interface Bound<R extends Codec = Codec, Throws extends string = string, Unique extends string = string> {
    readonly [BoundTypeId]: 'made by bind';
    readonly statement: Statement<Params, R, Throws, Unique>;
    readonly input: Readonly<Record<string, unknown>>;
}
/** Pairs a statement with its input, to run it inside {@link Client.transaction}. */
declare const bind: <P extends Params, R extends Codec, Throws extends string, Unique extends string = never, I = Input<P>>(statement: Statement<P, R, Throws, Unique>, ...input: InputOf<P, I>) => Bound<R, Throws, Unique>;
/**
 * The statements sent together as the caller wrote them, `S`: each one
 * not made by {@link bind} is typed as a message saying so.
 */
type BoundStatements<S extends ReadonlyArray<unknown>> = {
    readonly [I in keyof S]: S[I] extends {
        readonly [BoundTypeId]: 'made by bind';
    } ? S[I] : 'statements that run together are paired with their input by `bind`';
};
/** The decoded results of the statements of a transaction, in order. */
type Results<S extends ReadonlyArray<unknown>> = {
    readonly [I in keyof S]: S[I] extends Bound<infer R, string, string> ? R['Type'] : never;
};
/** The messages any statement of a transaction can `THROW`. */
type ThrownByAny<S extends ReadonlyArray<unknown>> = S[number] extends Bound<Codec, infer T, string> ? T : never;
/** The unique indexes any statement of a transaction can duplicate a value of. */
type UniqueIndexesOfAny<S extends ReadonlyArray<unknown>> = S[number] extends Bound<Codec, string, infer U> ? U : never;
interface Client {
    /**
     * Runs one statement and decodes its result.
     *
     * The statement is one request. Unless its own text says otherwise
     * (`BEGIN … COMMIT`), each of its SurrealQL statements commits on its
     * own; use {@link Client.transaction} for all-or-nothing.
     */
    readonly run: <P extends Params, R extends Codec, Throws extends string, Unique extends string = never, I = Input<P>>(statement: Statement<P, R, Throws, Unique>, ...args: RunArgs<P, I>) => Effect.Effect<R['Type'], StatementError<Throws, Unique>>;
    /**
     * Runs several statements as one atomic request and decodes each result:
     * all of them take effect, or none does.
     *
     * Shared binding names and top-level locals are renamed per statement.
     * A statement with its own transaction control cannot be nested and
     * fails with a `StatementScopeError` before sending. The SDK refuses a top-level
     * `RETURN` followed by another statement, because some engines end the
     * transaction there. A declared `THROW` names the statement that
     * declares it.
     */
    readonly transaction: <const S extends ReadonlyArray<unknown>>(statements: BoundStatements<S>, options?: RunOptions) => Effect.Effect<Results<S>, StatementError<ThrownByAny<S>, UniqueIndexesOfAny<S>>>;
    /** Sends a list together and returns one outcome per statement. */
    readonly pipeline: <const S extends ReadonlyArray<unknown>>(statements: BoundStatements<S>, options?: PipelineOptions) => Effect.Effect<PipelineResults<S>, StatementEncodeError | StatementScopeError | StatementRequestError>;
    /** Opens a transaction for the body and commits when the body succeeds. */
    readonly withTransaction: <A, E, R>(body: (tx: TransactionClient) => Effect.Effect<A, E, R>, options?: TransactionOptions) => Effect.Effect<A, E | TransactionError, R>;
    /** Runs a statement over chunks of one list binding. */
    readonly bulk: <P extends Params, R extends Codec, T extends string, K extends ListBindingsOf<P>, E = never, C = never, U extends string = never>(statement: Statement<P, R, T, U>, input: BulkInput<P, K, E, C>, options: BulkOptions<K, ElementOf<P[K]['Type']>, E, C>) => Effect.Effect<BulkSummary<R['Type']>, StatementError<T, U> | BulkWriteError<T, U> | StatementUnsupported | TransactionOutcomeUnknown | E, C>;
    /** Decodes an array result one row at a time. */
    readonly stream: <P extends Params, Row extends Codec, T extends string, U extends string = never, I = Input<P>>(statement: Statement<P, Schema.$Array<Row>, T, U>, ...input: InputOf<P, I>) => Stream.Stream<Row['Type'], StatementError<T, U> | StatementUnsupported>;
    /** Acquires a live query in the current scope. */
    readonly liveScoped: <P extends Params, Row extends Codec, Id extends Codec, I = Input<P>>(statement: LiveStatement<P, Row, Id>, ...input: InputOf<P, I>) => Effect.Effect<Stream.Stream<LiveEvent<Row['Type'], Id['Type']>, LiveError>, LiveError, Scope.Scope>;
    /** Streams changes for the lifetime of the subscription. */
    readonly live: <P extends Params, Row extends Codec, Id extends Codec, I = Input<P>>(statement: LiveStatement<P, Row, Id>, ...input: InputOf<P, I>) => Stream.Stream<LiveEvent<Row['Type'], Id['Type']>, LiveError>;
    /** Watch the complete result of a read, refreshed by live sources and a timer. */
    readonly watchQuery: WatchQuery;
}
declare const SurrealClient_base: Context.ServiceClass<SurrealClient, "effect-surrealkit/SurrealClient", Client>;
/** The client statements run through, as a service. */
declare class SurrealClient extends SurrealClient_base {
}
/**
 * A client over a Promise client or session of `surrealdb/promise`.
 *
 * @example
 * const db = await SurrealClient.connect(url, { namespace, database });
 * const client = make(db);
 */
declare const make: (db: Queryable, _options?: ClientOptions) => Client;
/**
 * A client over the SDK's Effect API: the `Surreal` service in context, with
 * the capabilities its layer provides (interactive transactions, live
 * queries) where it provides them.
 */
declare const fromSurreal: Effect.Effect<Client, never, Surreal>;
/** Provides {@link SurrealClient} from the SDK's `Surreal` service. */
declare const layerSurreal: Layer.Layer<SurrealClient, never, Surreal>;
/** Provides {@link SurrealClient} from a Promise client or session. */
declare const layer: (db: Queryable, options?: ClientOptions) => Layer.Layer<SurrealClient>;
/** Runs a statement through the {@link SurrealClient} in context. */
declare const run: <P extends Params, R extends Codec, Throws extends string, Unique extends string = never, I = Input<P>>(statement: Statement<P, R, Throws, Unique>, ...args: RunArgs<P, I>) => Effect.Effect<R["Type"], StatementError<Throws, Unique>, SurrealClient>;
/** Runs statements atomically through the {@link SurrealClient} in context. */
declare const transaction: <const S extends ReadonlyArray<unknown>>(statements: BoundStatements<S>, options?: RunOptions) => Effect.Effect<Results<S>, StatementError<ThrownByAny<S>, UniqueIndexesOfAny<S>>, SurrealClient>;
/** Sends a pipeline through the client in context. */
declare const pipeline: <const S extends ReadonlyArray<unknown>>(statements: BoundStatements<S>, options?: PipelineOptions) => Effect.Effect<PipelineResults<S>, StatementEncodeError | StatementScopeError | StatementRequestError, SurrealClient>;
/** Runs an effect with a transaction-bound client in context. */
declare const withTransaction: <A, E, R>(effect: Effect.Effect<A, E, R>, options?: TransactionOptions) => Effect.Effect<A, E | TransactionError, R | SurrealClient>;
/** Streams rows through the client in context. */
declare const stream: <P extends Params, Row extends Codec, T extends string, U extends string = never, I = Input<P>>(statement: Statement<P, Schema.$Array<Row>, T, U>, ...input: InputOf<P, I>) => Stream.Stream<Row["Type"], StatementError<T, U> | StatementUnsupported, SurrealClient>;
/** Observes a finite read through the {@link SurrealClient} in context. */
declare const watchQuery: <P extends Params, R extends Codec, T extends string, U extends string = never, I = Input<P>>(statement: Statement<P, R, T, U>, options: WatchQueryOptions, ...input: InputOf<P, I>) => Stream.Stream<WatchQueryState<R["Type"]>, WatchQueryError<T, U>, SurrealClient>;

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
interface BulkOptions<K extends string, Row, E = never, R = never> {
    /** The list binding that holds the rows. */
    readonly over: K;
    /** Rows per request. A positive integer; defaults to 500. */
    readonly chunk?: number;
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

export { run as A, type Bound as B, type Client as C, runOnTransaction as D, stream as E, transaction as F, watchQuery as G, withScopedTransaction as H, type InputOf as I, withTransaction as J, type LiveHandle as K, type ListBindingsOf as L, type PipelineOptions as P, type Queryable as Q, type Results as R, type ScopedExecute as S, type ThrownByAny as T, type UniqueIndexesOfAny as U, type WatchQuery as W, type BoundLive as a, type BoundStatements as b, type BulkOptions as c, type BulkProgress as d, type BulkSummary as e, type ClientOptions as f, type LiveError as g, type LiveEvent as h, type PipelineResults as i, type RunArgs as j, type RunOptions as k, type ScopedTransaction as l, SurrealClient as m, type TransactionClient as n, type TransactionError as o, type TransactionOptions as p, type WatchQueryError as q, type WatchQueryOptions as r, type WatchQueryState as s, bind as t, bindLive as u, fromSurreal as v, layer as w, layerSurreal as x, make as y, pipeline as z };
