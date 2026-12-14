export { B as Bound, a as BoundLive, b as BoundStatements, c as BulkOptions, d as BulkProgress, e as BulkSummary, C as Client, f as ClientOptions, I as InputOf, L as ListBindingsOf, g as LiveError, h as LiveEvent, P as PipelineOptions, i as PipelineResults, Q as Queryable, R as Results, j as RunArgs, k as RunOptions, S as ScopedExecute, l as ScopedTransaction, m as SurrealClient, T as ThrownByAny, n as TransactionClient, o as TransactionError, p as TransactionOptions, U as UniqueIndexesOfAny, W as WatchQuery, q as WatchQueryError, r as WatchQueryOptions, s as WatchQueryState, t as bind, u as bindLive, v as fromSurreal, w as layer, x as layerSurreal, y as make, z as pipeline, A as run, D as runOnTransaction, E as stream, F as transaction, G as watchQuery, H as withScopedTransaction, J as withTransaction } from './bulk-BeJ91cQo.js';
export { B as BulkWriteError, L as LiveQueryClosed, S as StatementConflict, a as StatementDecodeError, b as StatementEmptyResult, c as StatementEncodeError, d as StatementError, e as StatementIndexConflict, f as StatementRecordExists, g as StatementRequestError, h as StatementScopeError, i as StatementThrown, j as StatementUnexpectedThrow, k as StatementUnsupported, l as StatementWriteOutcomeError, T as TransactionOutcomeUnknown, W as WatchQueryClosed } from './expr-BWAdahCf.js';
import { Metric, Duration, Effect } from 'effect';
import * as effect_Cause from 'effect/Cause';
import * as effect_Types from 'effect/Types';
import { Surreal } from 'surrealdb';
import { S as StoreDescriptor } from './table-Dzo4_suT.js';
import './live-BGP4QBLm.js';
import 'surrealdb/promise';
import './uses-D--Wj5lt.js';

/** Only the runtime contract. Do not embed the database coordinates or schema text in a Layer. */
interface StoreManifest {
    readonly store: string;
    readonly semanticDigest: string;
    readonly profile: {
        readonly int: string;
        readonly datetime: string;
        readonly fieldsDigest?: string;
    };
    readonly peers: {
        readonly effect: string;
        readonly surrealdb: string;
    };
    readonly emitter: {
        readonly name: string;
        readonly version: string;
    };
    readonly source: {
        readonly engine: string;
        readonly adapter: string;
    };
}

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

declare const StoreSchemaChanged_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StoreSchemaChanged";
} & Readonly<A>;
/** The source is readable and disagrees with the generated contract. */
declare class StoreSchemaChanged extends StoreSchemaChanged_base<{
    readonly reason: 'pin' | 'scope' | 'engine' | 'digest' | 'catalog';
}> {
}
declare const StoreMetadataUnavailable_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "StoreMetadataUnavailable";
} & Readonly<A>;
/** The supplied observation or the current session cannot establish compatibility. */
declare class StoreMetadataUnavailable extends StoreMetadataUnavailable_base<{
    readonly reason: 'snapshot' | 'scope' | 'engine' | 'digest' | 'catalog';
}> {
}
/** The observation must come from a trusted independent reader of the selected
 * database. A generated manifest, a compile document or a bare digest does not
 * establish what is deployed. A failed reader exposes no SQL or credentials. */
declare const checkStore: <S extends StoreDescriptor, E, R>(store: S, manifest: StoreManifest, pin: string, observation: Effect.Effect<unknown, E, R>) => Effect.Effect<S, StoreSchemaChanged | StoreMetadataUnavailable, R | Surreal>;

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

export { type RequestTiming, type StatementTiming, type StoreManifest, StoreMetadataUnavailable, StoreSchemaChanged, checkStore, metrics, timed };
