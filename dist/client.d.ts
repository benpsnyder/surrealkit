export { B as Bound, a as BoundLive, b as BoundStatements, c as BulkOptions, d as BulkProgress, e as BulkSummary, C as Client, f as ClientOptions, I as InputOf, L as ListBindingsOf, g as LiveError, h as LiveEvent, P as PipelineOptions, i as PipelineResults, Q as Queryable, R as Results, j as RunArgs, k as RunOptions, S as SurrealClient, T as ThrownByAny, l as TransactionClient, m as TransactionError, n as TransactionOptions, U as UniqueIndexesOfAny, W as WatchQuery, o as WatchQueryError, p as WatchQueryOptions, q as WatchQueryState, r as bind, s as bindLive, t as fromSurreal, u as layer, v as layerSurreal, w as make, x as pipeline, y as run, z as stream, A as transaction, D as watchQuery, E as withTransaction } from './bulk-CdcCctif.js';
export { B as BulkWriteError, L as LiveQueryClosed, S as StatementConflict, a as StatementDecodeError, b as StatementEmptyResult, c as StatementEncodeError, d as StatementError, e as StatementIndexConflict, f as StatementRecordExists, g as StatementRequestError, h as StatementScopeError, i as StatementThrown, j as StatementUnexpectedThrow, k as StatementUnsupported, l as StatementWriteOutcomeError, T as TransactionOutcomeUnknown, W as WatchQueryClosed } from './expr-Bd6nYDME.js';
import { Metric, Duration, Effect } from 'effect';
import 'surrealdb';
import './live-CG0moXJp.js';
import './row-CLBe1uWx.js';
import 'surrealdb/promise';
import './table-iF6L7xrW.js';
import './uses-D--Wj5lt.js';
import 'effect/Cause';
import 'effect/Types';

/**
 * The metrics every run updates, through Effect's `Metric`:
 *
 * - `runs`: a counter of runs, by `statement` (its name) and `outcome`
 *   (`success`, the error's tag, or `interrupted`);
 * - `duration`: a timer of each run, from encoding to decoding, by
 *   `statement`;
 * - `retries`: a counter of requests sent again after a transaction
 *   conflict, by `statement`.
 */
declare const metrics: {
    readonly runs: Metric.Counter<number>;
    readonly duration: Metric.Histogram<Duration.Duration>;
    readonly retries: Metric.Counter<number>;
};
type RequestKind = 'run' | 'transaction' | 'pipeline' | 'stream' | 'bulk' | 'interactive';

interface StatementTiming {
    readonly statement: string;
    /** The engine's duration summed across the statement's slots, when available. */
    readonly server?: Duration.Duration;
    /** Number of rows in a list result. */
    readonly rows?: number;
}
interface RequestTiming {
    readonly kind: RequestKind;
    /** The span name of the request. */
    readonly name: string;
    /** Transport attempts by the client, including its own conflict retries. */
    readonly sends: number;
    readonly encode: Duration.Duration;
    /** Elapsed time of the last transport attempt, including any retries inside the SDK. */
    readonly wait: Duration.Duration;
    /** Sum of the statement durations, when available. */
    readonly server?: Duration.Duration;
    readonly decode: Duration.Duration;
    readonly total: Duration.Duration;
    readonly statements: ReadonlyArray<StatementTiming>;
}
/** Runs an effect and collects its request timings in completion order. */
declare const timed: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<readonly [A, ReadonlyArray<RequestTiming>], E, R>;

export { type RequestTiming, type StatementTiming, metrics, timed };
