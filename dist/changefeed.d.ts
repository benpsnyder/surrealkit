import * as effect_Cause from 'effect/Cause';
import * as effect_Types from 'effect/Types';
import { Schema, Effect } from 'effect';
import { CallFailure, Surreal } from 'surrealdb';

/**
 * Descriptors that generated modules build their tables, edges and functions
 * with, and the refinement hooks applied to them.
 *
 * A table descriptor carries one schema per operation (`select`, `create`,
 * `merge`, `content`), derived from schema document v2's field-presence
 * matrix, together with the shared field schemas and each field's presence
 * per operation, so refinements can rebuild every variant consistently.
 */

/** A field whose defining expression mirrors the record key or one tuple item. */
type IdAlias = {
    readonly kind: 'key';
} | {
    readonly kind: 'component';
    readonly position: number;
    readonly name?: string;
};

declare const PrimitiveKindName: Schema.Literals<readonly ["any", "none", "null", "bool", "int", "float", "decimal", "number", "string", "datetime", "duration", "uuid", "bytes", "regex", "range", "function", "object"]>;
type PrimitiveKindName = typeof PrimitiveKindName.Type;
declare const GeometryType: Schema.Literals<readonly ["collection", "line", "multiline", "multipoint", "multipolygon", "point", "polygon"]>;
declare const LiteralType: Schema.Literals<readonly ["string", "int", "float", "decimal", "bool", "duration"]>;
interface LiteralKind {
    readonly kind: 'literal';
    readonly type: typeof LiteralType.Type;
    readonly value: string | boolean;
}
type Kind = {
    readonly kind: PrimitiveKindName;
} | {
    readonly kind: 'record';
    readonly tables: ReadonlyArray<string>;
} | {
    readonly kind: 'table';
    readonly tables: ReadonlyArray<string>;
} | {
    readonly kind: 'file';
    readonly buckets: ReadonlyArray<string>;
} | {
    readonly kind: 'geometry';
    readonly types: ReadonlyArray<typeof GeometryType.Type>;
} | {
    readonly kind: 'array';
    readonly item: Kind;
    readonly length?: number;
} | {
    readonly kind: 'set';
    readonly item: Kind;
    readonly length?: number;
} | {
    readonly kind: 'tuple';
    readonly items: ReadonlyArray<Kind>;
} | {
    readonly kind: 'objectLiteral';
    readonly fields: ReadonlyArray<{
        readonly name: string;
        readonly kind: Kind;
        readonly optional: boolean;
    }>;
} | LiteralKind | {
    readonly kind: 'option';
    readonly item: Kind;
} | {
    readonly kind: 'union';
    readonly variants: ReadonlyArray<Kind>;
} | {
    readonly kind: 'unknown';
    readonly source: string;
};
declare const Table: Schema.Struct<{
    readonly name: Schema.String;
    readonly type: Schema.Union<readonly [Schema.Struct<{
        readonly kind: Schema.Literals<readonly ["normal", "any"]>;
    }>, Schema.Struct<{
        readonly kind: Schema.Literal<"relation">;
        readonly in: Schema.$Array<Schema.String>;
        readonly out: Schema.$Array<Schema.String>;
        readonly enforced: Schema.Boolean;
        readonly lightweight: Schema.Boolean;
    }>]>;
    readonly schemafull: Schema.Boolean;
    readonly drop: Schema.Boolean;
    readonly view: Schema.optionalKey<Schema.Struct<{
        readonly select: Schema.String;
    }>>;
    readonly changefeed: Schema.optionalKey<Schema.Struct<{
        readonly expiry: Schema.String;
        readonly includeOriginal: Schema.Boolean;
    }>>;
    readonly permissions: Schema.Struct<{
        readonly select: Schema.Union<readonly [Schema.Boolean, Schema.String]>;
        readonly create: Schema.Union<readonly [Schema.Boolean, Schema.String]>;
        readonly update: Schema.Union<readonly [Schema.Boolean, Schema.String]>;
        readonly delete: Schema.Union<readonly [Schema.Boolean, Schema.String]>;
    }>;
    readonly idKey: Schema.optionalKey<Schema.Codec<Kind, Kind, never, never>>;
    /**
     * The names of the parts of the record id, in position order, when
     * `DEFINE FIELD id` names them (`TYPE [city: string, at: datetime]`,
     * SurrealDB 4.0): `idKey` is then a tuple with one item for each name.
     */
    readonly idKeyNames: Schema.optionalKey<Schema.$Array<Schema.String>>;
    readonly comment: Schema.optionalKey<Schema.String>;
    readonly fields: Schema.$Array<Schema.Struct<{
        readonly path: Schema.$Array<Schema.String>;
        readonly kind: Schema.optionalKey<Schema.Codec<Kind, Kind, never, never>>;
        readonly optional: Schema.Boolean;
        readonly flexible: Schema.Boolean;
        readonly readonly: Schema.Boolean;
        readonly inline: Schema.Boolean;
        readonly default: Schema.optionalKey<Schema.Struct<{
            readonly mode: Schema.Literals<readonly ["create", "always"]>;
            readonly expr: Schema.String;
        }>>;
        readonly value: Schema.optionalKey<Schema.Struct<{
            readonly expr: Schema.String;
            readonly readsInput: Schema.Boolean;
        }>>;
        readonly computed: Schema.optionalKey<Schema.Struct<{
            readonly expr: Schema.String;
        }>>;
        readonly assert: Schema.optionalKey<Schema.Struct<{
            readonly expr: Schema.String;
            readonly recognized: Schema.optionalKey<Schema.$Array<Schema.Union<readonly [Schema.Struct<{
                readonly type: Schema.Literal<"literals">;
                readonly values: Schema.$Array<Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly type: Schema.Literals<readonly ["string", "int", "float", "decimal", "bool", "duration"]>;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Boolean]>;
                }>>;
            }>, Schema.Struct<{
                readonly type: Schema.Literal<"range">;
                readonly valueKind: Schema.Literals<readonly ["int", "float", "decimal", "duration"]>;
                readonly min: Schema.optionalKey<Schema.Struct<{
                    readonly value: Schema.String;
                    readonly inclusive: Schema.Boolean;
                }>>;
                readonly max: Schema.optionalKey<Schema.Struct<{
                    readonly value: Schema.String;
                    readonly inclusive: Schema.Boolean;
                }>>;
            }>, Schema.Struct<{
                readonly type: Schema.Literal<"length">;
                readonly target: Schema.Literals<readonly ["string", "array"]>;
                readonly min: Schema.optionalKey<Schema.Number>;
                readonly max: Schema.optionalKey<Schema.Number>;
            }>, Schema.Struct<{
                readonly type: Schema.Literal<"email">;
            }>]>>>;
        }>>;
        readonly reference: Schema.optionalKey<Schema.Union<readonly [Schema.Struct<{
            readonly onDelete: Schema.Literals<readonly ["reject", "ignore", "cascade", "unset"]>;
        }>, Schema.Struct<{
            readonly onDelete: Schema.Literal<"then">;
            readonly expr: Schema.String;
        }>]>>;
        readonly permissions: Schema.Struct<{
            readonly select: Schema.Union<readonly [Schema.Boolean, Schema.String]>;
            readonly create: Schema.Union<readonly [Schema.Boolean, Schema.String]>;
            readonly update: Schema.Union<readonly [Schema.Boolean, Schema.String]>;
        }>;
        readonly comment: Schema.optionalKey<Schema.String>;
        readonly define: Schema.optionalKey<Schema.String>;
    }>>;
    readonly indexes: Schema.$Array<Schema.Struct<{
        readonly name: Schema.String;
        readonly columns: Schema.$Array<Schema.$Array<Schema.String>>;
        readonly type: Schema.Literals<readonly ["standard", "unique", "fulltext", "hnsw", "diskann", "count"]>;
        readonly clause: Schema.String;
        readonly fulltext: Schema.optionalKey<Schema.Struct<{
            readonly analyzer: Schema.String;
            readonly highlights: Schema.Boolean;
        }>>;
        readonly vector: Schema.optionalKey<Schema.Struct<{
            readonly dimension: Schema.Number;
            readonly distance: Schema.String;
            readonly elementType: Schema.String;
        }>>;
        readonly where: Schema.optionalKey<Schema.String>;
        readonly comment: Schema.optionalKey<Schema.String>;
    }>>;
    readonly events: Schema.$Array<Schema.Struct<{
        readonly name: Schema.String;
        readonly when: Schema.String;
        readonly then: Schema.$Array<Schema.String>;
        readonly async: Schema.Boolean;
        readonly retry: Schema.optionalKey<Schema.Number>;
        readonly maxDepth: Schema.optionalKey<Schema.Number>;
        readonly comment: Schema.optionalKey<Schema.String>;
    }>>;
    readonly define: Schema.optionalKey<Schema.String>;
}>;
type Table = typeof Table.Type;

/**
 * Rows as expressions, and the codecs rows come back through.
 *
 * A row object has one expression per field of a generated row schema, built
 * once from the schema's own fields. A nested object field carries its
 * children as properties (`row.address.city`); an optional field, and every
 * field below one, yields a value that may be NONE.
 */

/** A row schema's own fields: codecs, possibly optional keys. */
type Fields = {
    readonly [field: string]: Codec;
};
/** A closed row schema. */
type StructCodec = Codec & {
    readonly fields: Fields;
};
/** An open row schema (a schemaless table, a `FLEXIBLE` object). */
type OpenStructCodec = Codec & {
    readonly schema: StructCodec;
    readonly records: unknown;
};
/** A row schema as generated modules declare it. */
type RowCodecIn = StructCodec | OpenStructCodec;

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

/** A generated table descriptor, as far as the builders read it. */
interface PureTable {
    readonly name: string;
    readonly schemafull?: boolean;
    readonly id: Codec;
    /** The names of the parts of the record id, in order, when it names them. */
    readonly idParts?: ReadonlyArray<string>;
    /** Read-only mirrors by field name. Absent when none is proven. */
    readonly idAliases?: Readonly<Record<string, IdAlias>>;
    readonly select: RowCodecIn;
    /** The row as a session reads it when field permissions may hide fields. */
    readonly visible?: RowCodecIn;
    readonly create?: RowCodecIn;
    readonly merge?: RowCodecIn;
    readonly content?: RowCodecIn;
    readonly edge?: {
        readonly table: string;
        readonly in: ReadonlyArray<Codec>;
        readonly out: ReadonlyArray<Codec>;
    };
    /** Every `DEFINE INDEX` of the table, by name. */
    readonly indexes?: {
        readonly [name: string]: {
            readonly type: string;
            readonly columns: ReadonlyArray<ReadonlyArray<string>>;
        };
    };
}

interface FeedScope {
    readonly endpoint: string;
    readonly namespace: string;
    readonly database: string;
    readonly principal: string;
    readonly policy: string;
    readonly schemaDigest: string;
    /** Rotate after restoration, feed alteration or table recreation. */
    readonly generation: string;
    readonly consumer: string;
}
interface Feed<T extends PureTable> {
    readonly table: T;
    /** From the decoded schema document paired with the generated table. */
    readonly definition: Pick<Table, 'name' | 'changefeed'>;
    readonly scope: FeedScope;
    /** The host owns authorization, identity, retention and generation checks. */
    readonly current: () => FeedScope | undefined;
}
interface Checkpoint {
    readonly format: 1;
    readonly partition: string;
    /** Canonical positive decimal. Never persist a JavaScript number. */
    readonly stamp: string;
}
type Change<T extends PureTable> = {
    readonly _tag: 'Upsert';
    readonly row: T['select']['Type'];
} | {
    readonly _tag: 'Delete';
    readonly id: T['id']['Type'];
    readonly original?: T['select']['Type'];
};
interface Commit<T extends PureTable> {
    readonly previous: Checkpoint;
    readonly next: Checkpoint;
    /** All changes for this table at this stamp, in wire order. */
    readonly changes: readonly Change<T>[];
}
interface CheckpointStore<T extends PureTable, E = never, R = never> {
    readonly load: (partition: string) => Effect.Effect<unknown, E, R>;
    /** Fence authority and atomically apply all changes plus compare-and-swap the checkpoint. */
    readonly commit: (batch: Commit<T>) => Effect.Effect<'committed' | 'conflict', E, R>;
}
declare const ChangefeedError_base: new <A extends Record<string, any> = {}>(args: effect_Types.VoidIfEmpty<{ readonly [P in keyof A as P extends "_tag" ? never : P]: A[P]; }>) => effect_Cause.YieldableError & {
    readonly _tag: "ChangefeedError";
} & Readonly<A>;
declare class ChangefeedError extends ChangefeedError_base<{
    readonly reason: 'unsupported' | 'scope' | 'uninitialized' | 'checkpoint' | 'continuity' | 'schema' | 'malformed' | 'conflict';
}> {
}
/** Seed only at an independently verified, still retained commit boundary. */
declare const checkpoint: (scope: FeedScope, table: Pick<PureTable, "name">, stamp: bigint) => Effect.Effect<Checkpoint, ChangefeedError>;
interface Progress {
    readonly state: 'advanced' | 'idle';
    readonly checkpoint: Checkpoint;
}
/** Re-read the last committed stamp inclusively. Never guess past a missing anchor. */
declare const poll: <T extends PureTable, E, R>(feed: Feed<T>, store: CheckpointStore<NoInfer<T>, E, R>) => Effect.Effect<Progress, ChangefeedError | CallFailure | E, Surreal | R>;

export { ChangefeedError, checkpoint, poll };
export type { Change, Checkpoint, CheckpointStore, Commit, Feed, FeedScope, Progress };
