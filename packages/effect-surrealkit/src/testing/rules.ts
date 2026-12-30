/**
 * Asks the engine and the generated codecs the same rules about the same
 * values. A codec that repeats an ASSERT is only worth something while both
 * give the same answer, so a project runs this on its own schema, and again
 * for a new SurrealDB version.
 *
 * Each rule stands on a scratch table of its own, at the path it has in the
 * schema, and the engine runs it as the ASSERT it is. The values lie at the
 * limits the rule is written with: one below, at and above every number, the
 * lengths around it, strings that match each pattern and strings bent out of
 * it, the spaces and digits that JavaScript and the engine see differently.
 */
import { Arbitrary, Effect, Schema, type SchemaAST } from 'effect';
import {
	BoundQuery,
	DateTime,
	Decimal,
	Duration,
	PlainDate,
	RecordId,
	Uuid,
} from 'surrealdb';

import { profileFor } from '../emitter/context.js';
import {
	type DocumentError,
	decodeDocument,
	type Kind,
	kindText,
	type SchemaDocument,
	type SurrealFunction,
	type Table,
	typesOf,
} from '../emitter/document.js';
import {
	decodeOptions,
	type EmitterOptions,
	type OptionsError,
} from '../emitter/options.js';
import { limitsOf, type RuleLimits } from '../emitter/rule.js';
import {
	type PlannedRule,
	planDocument,
	TYPE_TABLE,
} from '../emitter/rules.js';
import { isDateText } from '../internal/date-text.js';
import { distinct, type RuleNote, RuleNoteId } from '../rule.js';
import { TestDatabase } from './database.js';
import { TestingError } from './errors.js';

/** One value the engine and the codec do not agree about. */
export interface Disagreement {
	readonly value: unknown;
	readonly row: Readonly<Record<string, unknown>>;
	/** Whether each takes the value. */
	readonly engine: boolean;
	readonly codec: boolean;
}

/** What both said about the rule, or the rules, of one field. */
export interface RuleComparison {
	readonly table: string;
	readonly field: string;
	/** The ASSERT, or the parts of it that the codec asks. */
	readonly rule: string;
	readonly cases: number;
	/** How many values the engine took, and how many it refused. */
	readonly accepted: number;
	readonly refused: number;
	readonly disagreements: ReadonlyArray<Disagreement>;
	/** Why the engine gave no answer: it is not able to run the rule. */
	readonly unanswered?: string;
}

export interface CompareRulesInput {
	/** The schema document (parsed JSON) and the options the store was generated with. */
	readonly document: unknown;
	readonly options: unknown;
	/** The generated `store`. */
	readonly store: {
		readonly tables: Readonly<
			Record<string, { readonly select?: Schema.Top }>
		>;
	};
	/** The generated `types`, when the schema has named types: their rules are compared too. */
	readonly types?: Readonly<Record<string, Schema.Top>>;
	/** Rows to ask about besides, by table: such as the rows of the project's tests. */
	readonly rows?: Readonly<
		Record<string, ReadonlyArray<Readonly<Record<string, unknown>>>>
	>;
	/** How many values each rule over several fields is asked about. Default 150. */
	readonly cases?: number;
}

/** The scratch table; it must not be one of the schema. */
const SCRATCH = 'effect_surrealkit_rule_check';

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

/** Strings the two languages are known to treat differently, and days. */
const ODD: ReadonlyArray<string> = [
	'',
	' ',
	'\t',
	'\u0085',
	'\ufeff',
	'\u00a0',
	'\u200b',
	'\u2028',
	'a',
	'A',
	'0',
	'\u0663',
	'é',
	'😀',
	'\uffff',
	'a\n',
	'a\rb',
	'2026-02-28',
	'2026-02-29',
	'2024-02-29',
	'2026-02-31',
	'2026-13-01',
	'0000-01-01',
	'1900-02-29',
	'9999-12-31',
	'2026-12-28',
];

const bend = (text: string): ReadonlyArray<string> => [
	text,
	`${text}\n`,
	` ${text}`,
	`${text}${text.slice(-1)}`,
	text.slice(1),
	text.slice(0, -1),
	text.toUpperCase(),
	text.toLowerCase(),
	text.replace(/[0-9]/, '\u0663'),
	text.replace(/[a-z]/, 'é'),
	text.replace(/[^\w]/, ''),
	// Where a pattern has a dot: line ends the two languages do not share.
	...[...text]
		.slice(0, 8)
		.flatMap((_, i, all) =>
			['\r', '\u2028'].map((end) =>
				[...all.slice(0, i), end, ...[...text].slice(i + 1)].join(''),
			),
		),
];

const UUIDS = [
	'01900000-0000-7000-8000-000000000001',
	'01900000-0000-4000-8000-000000000002',
	'01900000-0000-7000-c000-000000000003',
	'01900000-0000-7000-8000-000000000004',
];

/** A lone surrogate is no text the wire format can carry. */
const wellFormed = (text: string): boolean => !/\p{Surrogate}/u.test(text);

/** The longest string made to reach a length a rule names. */
const LONGEST = 5000;

interface Pools {
	readonly of: (kind: Kind, bigint: boolean) => ReadonlyArray<unknown>;
}

const poolsOf = (
	limits: RuleLimits,
	keyOf: (table: string) => Kind | undefined,
	next: (below: number) => number,
): Effect.Effect<Pools> =>
	Effect.gen(function* () {
		const strings = new Set(ODD);
		const whole = new Set([-1n, 0n, 1n, 2n]);
		const floats = new Set([
			-0,
			0,
			0.5,
			1,
			Number.NaN,
			Infinity,
			-Infinity,
		]);
		const decimals = new Set(['0', '1', '-0.1']);
		const durations = new Set([0n, 1n]);
		const times = new Set([0n, 1_700_000_000_000_000_001n]);
		const uuids = new Set(UUIDS);
		for (const { type, value } of limits.literals) {
			switch (type) {
				case 'string':
					for (const text of bend(value)) strings.add(text);
					break;
				case 'int': {
					for (const by of [-1n, 0n, 1n]) {
						const limit = BigInt(value) + by;
						whole.add(limit);
						floats.add(Number(limit));
						const length = Number(limit);
						if (length < 0 || length > LONGEST) continue;
						strings.add('x'.repeat(length));
						strings.add('😀'.repeat(length));
						strings.add(' '.repeat(length));
						if (length > 0)
							strings.add(`${'é'.repeat(length - 1)} `);
					}
					break;
				}
				case 'float': {
					const limit = Number(value);
					const step = Math.max(Math.abs(limit), 1) * Number.EPSILON;
					for (const by of [-step, 0, step]) floats.add(limit + by);
					break;
				}
				case 'decimal':
					for (const by of ['-0.0001', '0', '0.0001'])
						decimals.add(
							new Decimal(value).add(new Decimal(by)).toString(),
						);
					break;
				case 'duration':
					for (const by of [-1n, 0n, 1n])
						durations.add(new Duration(value).nanoseconds + by);
					break;
				case 'datetime':
					for (const by of [-1n, 0n, 1n])
						times.add(new DateTime(value).nanoseconds + by);
					break;
				case 'uuid':
					uuids.add(value);
					break;
				default:
					break;
			}
		}
		for (const pattern of limits.patterns) {
			const samples = yield* Arbitrary.sampleEffect(
				Arbitrary.schema(
					Schema.String.check(
						Schema.isPattern(new RegExp(pattern, 'u')),
					),
				),
				{ count: 8, seed: next(2 ** 31) },
			).pipe(
				// A pattern no value can be made for: the bent literals remain.
				Effect.catchCause(() =>
					Effect.succeed<ReadonlyArray<string>>([]),
				),
			);
			for (const sample of samples)
				if (wellFormed(sample))
					for (const text of bend(sample)) strings.add(text);
		}
		const texts = [...strings].filter(wellFormed);
		const lengths = [
			...new Set([
				0,
				1,
				2,
				3,
				...[...whole].map(Number).filter((n) => n > 0 && n <= 100),
			]),
		];
		const from = <T>(pool: ReadonlyArray<T>): T =>
			pool[next(pool.length)] as T;

		const of = (kind: Kind, bigint: boolean): ReadonlyArray<unknown> => {
			switch (kind.kind) {
				case 'none':
					return [undefined];
				case 'null':
					return [null];
				case 'bool':
					return [true, false];
				case 'string':
					return texts;
				case 'int':
					return bigint
						? [...whole]
						: [...whole].map(Number).filter(Number.isSafeInteger);
				case 'i8':
				case 'i16':
				case 'i32':
				case 'u8':
				case 'u16':
				case 'u32':
				case 'u64': {
					const bits = BigInt(kind.kind.slice(1));
					const signed = kind.kind.startsWith('i');
					const lowest = signed ? -(2n ** (bits - 1n)) : 0n;
					const highest = signed
						? 2n ** (bits - 1n) - 1n
						: // A u64 past an int has no plain form on the wire.
							2n ** (bits === 64n ? 63n : bits) - 1n;
					const values = [
						...new Set([lowest, ...whole, highest]),
					].filter((n) => n >= lowest && n <= highest);
					return bits === 64n ? values : values.map(Number);
				}
				case 'f32':
					return [...new Set([...floats].map(Math.fround))];
				case 'date':
					return [
						...texts.filter(isDateText).flatMap((text) => {
							const { days } = new PlainDate(text);
							return [days - 1, days, days + 1].map(
								(day) => new PlainDate(day),
							);
						}),
						new PlainDate('infinity'),
						new PlainDate('-infinity'),
					];
				case 'float':
					return [...floats];
				case 'decimal':
					return [...decimals].map((text) => new Decimal(text));
				case 'duration':
					return [...durations]
						.filter((nanos) => nanos >= 0n)
						.map((nanos) => new Duration([0n, nanos]));
				case 'datetime':
					return [...times].map(
						(nanos) =>
							new DateTime([
								nanos / 1_000_000_000n,
								nanos % 1_000_000_000n,
							]),
					);
				case 'uuid':
					return [...uuids].map((text) => new Uuid(text));
				case 'literal':
					switch (kind.type) {
						case 'int':
							return [
								bigint
									? BigInt(kind.value)
									: Number(kind.value),
							];
						case 'float':
							return [Number(kind.value)];
						case 'decimal':
							return [new Decimal(String(kind.value))];
						case 'duration':
							return [new Duration(String(kind.value))];
						default:
							return [kind.value];
					}
				case 'option':
					return [undefined, ...of(kind.item, bigint)];
				case 'union':
					return kind.variants.flatMap((variant) =>
						of(variant, bigint),
					);
				case 'record': {
					const table = kind.tables[0] ?? SCRATCH;
					const keys = of(
						keyOf(table) ?? { kind: 'string' },
						bigint,
					).filter((key) => key !== '');
					return keys.map(
						(key) => new RecordId(table, key as never),
					);
				}
				case 'array': {
					const items = of(kind.item, bigint);
					if (items.length === 0) return [[]];
					if (kind.length !== undefined)
						return Array.from({ length: 12 }, () =>
							Array.from({ length: kind.length as number }, () =>
								from(items),
							),
						);
					return lengths.flatMap((length) => [
						Array.from({ length }, () => from(items)),
						Array.from({ length }, () => from(items)),
						Array(length).fill(items[length % items.length]),
					]);
				}
				case 'set':
					return of({ ...kind, kind: 'array' }, bigint)
						.map((items) => distinct(items))
						.filter(
							({ length }) =>
								kind.length === undefined ||
								length === kind.length,
						)
						.map((items) => new Set(items));
				case 'tuple': {
					const items = kind.items.map((item) => of(item, bigint));
					return Array.from({ length: 24 }, () => items.map(from));
				}
				case 'objectLiteral': {
					const fields = kind.fields.map(
						(field) =>
							[
								field.name,
								of(
									field.optional
										? { kind: 'option', item: field.kind }
										: field.kind,
									bigint,
								),
							] as const,
					);
					return Array.from({ length: 48 }, () =>
						Object.fromEntries(
							fields.flatMap(([name, pool]) => {
								const value = from(pool);
								return value === undefined
									? []
									: [[name, value]];
							}),
						),
					);
				}
				default:
					return [];
			}
		};
		return { of };
	});

/** The kind at a path of a row, elements by `*`. */
const kindAt = (kind: Kind, path: ReadonlyArray<string>): Kind | undefined => {
	const [key, ...rest] = path;
	if (key === undefined) return kind;
	switch (kind.kind) {
		case 'option':
			return kindAt(kind.item, path);
		case 'union':
			for (const variant of kind.variants) {
				const found = kindAt(variant, path);
				if (found !== undefined) return found;
			}
			return undefined;
		case 'array':
		case 'set':
			return key === '*' ? kindAt(kind.item, rest) : undefined;
		case 'objectLiteral': {
			const field = kind.fields.find(({ name }) => name === key);
			if (field === undefined) return undefined;
			const item: Kind =
				field.optional && rest.length === 0
					? { kind: 'option', item: field.kind }
					: field.kind;
			return kindAt(item, rest);
		}
		default:
			return undefined;
	}
};

/** Whether a kind is a set, also one that may be missing. */
const isSet = (kind: Kind | undefined): boolean =>
	kind?.kind === 'set' ||
	(kind?.kind === 'option' && isSet(kind.item)) ||
	(kind?.kind === 'union' && kind.variants.some(isSet));

/** The items of a list or a set. */
const itemsIn = (value: unknown): ReadonlyArray<unknown> | undefined =>
	Array.isArray(value)
		? value
		: value instanceof Set
			? [...value]
			: undefined;

/** `holder` of a kind with `value` at `path`, its parents made where they are missing. */
const put = (
	holder: unknown,
	kind: Kind | undefined,
	path: ReadonlyArray<string>,
	value: unknown,
): unknown => {
	const [key, ...rest] = path;
	if (key === undefined) return value;
	const inner = kind === undefined ? undefined : kindAt(kind, [key]);
	if (key === '*') {
		const held = itemsIn(holder);
		const list = (
			held !== undefined && held.length > 0 ? held : [undefined]
		).map((item) => put(item, inner, rest, value));
		return isSet(kind) ? new Set(distinct(list)) : list;
	}
	const object =
		typeof holder === 'object' &&
		holder !== null &&
		itemsIn(holder) === undefined
			? (holder as Record<string, unknown>)
			: {};
	const { [key]: before, ...others } = object;
	const after = put(before, inner, rest, value);
	return after === undefined ? others : { ...others, [key]: after };
};

/** The first value at a path. */
const pick = (holder: unknown, path: ReadonlyArray<string>): unknown =>
	path.reduce<unknown>(
		(value, key) =>
			key === '*'
				? itemsIn(value)?.[0]
				: (value as Record<string, unknown> | null | undefined)?.[key],
		holder,
	);

// ---------------------------------------------------------------------------
// The codec's answer
// ---------------------------------------------------------------------------

/** The schemas a value at `path` is checked by, through unions and lists. */
const nodesAt = (
	ast: SchemaAST.AST,
	path: ReadonlyArray<string>,
): ReadonlyArray<SchemaAST.AST> => {
	const [key, ...rest] = path;
	if (key === undefined) return [ast];
	switch (ast._tag) {
		case 'Union':
			return ast.types.flatMap((type) => nodesAt(type, path));
		case 'Arrays':
			return key === '*'
				? ast.rest.flatMap((item) => nodesAt(item, rest))
				: [];
		case 'Declaration':
			// `SetOf(item)`.
			return key === '*'
				? ast.typeParameters.flatMap((item) => nodesAt(item, rest))
				: [];
		case 'Objects':
			return ast.propertySignatures.flatMap((property) =>
				property.name === key ? nodesAt(property.type, rest) : [],
			);
		default:
			return [];
	}
};

const holds = (schema: SchemaAST.AST, value: unknown): boolean =>
	Schema.is(Schema.make(schema) as Schema.Codec<unknown>)(value);

/** The checks of a node itself, not those inside it. */
const passes = (ast: SchemaAST.AST, value: unknown): boolean => {
	const bare = Schema.Unknown as unknown as Schema.Codec<unknown>;
	const checks = ast.checks;
	const own =
		checks === undefined ||
		Schema.is(
			bare.check(...(checks as never as [SchemaAST.Check<unknown>])),
		)(value);
	if (!own || ast._tag !== 'Union' || value === undefined || value === null)
		return own;
	const tag = Array.isArray(value)
		? 'Arrays'
		: value instanceof Set
			? 'Declaration'
			: 'Objects';
	const members = ast.types.filter((type) => type._tag === tag);
	return members.length === 0 || members.some((type) => passes(type, value));
};

const isContainer = (value: unknown): boolean =>
	itemsIn(value) !== undefined ||
	(typeof value === 'object' &&
		value !== null &&
		Object.getPrototypeOf(value) === Object.prototype);

const noteOf = (check: SchemaAST.Check<never>): RuleNote | undefined =>
	(check.annotations as Record<string, unknown> | undefined)?.[RuleNoteId] as
		| RuleNote
		| undefined;

/** Whether the codec of a stored row takes the value a row has at `path`. */
const codecTakes = (
	select: Schema.Top,
	path: ReadonlyArray<string>,
	row: unknown,
): boolean => {
	const value = pick(row, path);
	// A field that is left out is asked nothing. An element is there, and its
	// codec has to take that it is missing.
	if (value === undefined && path[path.length - 1] !== '*') return true;
	const nodes = nodesAt(select.ast, path);
	const field =
		nodes.length > 0 &&
		nodes.some((node) =>
			isContainer(value) ? passes(node, value) : holds(node, value),
		);
	const name = path.join('.');
	const rules = (select.ast.checks ?? []).filter(
		(check) => noteOf(check as never)?.field === name,
	);
	const bare = Schema.Unknown as unknown as Schema.Codec<unknown>;
	return (
		field &&
		(rules.length === 0 ||
			Schema.is(
				bare.check(...(rules as never as [SchemaAST.Check<unknown>])),
			)(row))
	);
};

// ---------------------------------------------------------------------------
// The engine's answer
// ---------------------------------------------------------------------------

type Answer =
	| { readonly ok: true; readonly value: unknown }
	| { readonly ok: false; readonly error: unknown };

/** A connection that answers for every statement on its own. */
interface Answering {
	readonly queryAnswers?: (
		query: BoundQuery,
	) => PromiseLike<ReadonlyArray<Answer>>;
}

const messageOf = (error: unknown): string =>
	error instanceof Error ? error.message : String(error);

/** Refused before the ASSERT: the value is not of the field's type. */
const NOT_ASKED =
	/Couldn't coerce value|already exists|Found field|not a valid id/;

const engineTakes = (
	connection: Answering,
	rows: ReadonlyArray<{ readonly id: unknown; readonly content: unknown }>,
): Effect.Effect<ReadonlyArray<boolean | string | undefined>, TestingError> =>
	Effect.tryPromise({
		try: async () => {
			if (connection.queryAnswers === undefined)
				throw new Error(
					'compareRules needs a client of surrealdb/promise (queryAnswers)',
				);
			const taken: Array<boolean | string | undefined> = [];
			// In parts, for the engine reads each request whole.
			for (let start = 0; start < rows.length; start += 100) {
				const part = rows.slice(start, start + 100);
				const bindings: Record<string, unknown> = {};
				const text = part.map(({ id, content }, i) => {
					bindings[`id${i}`] = id;
					bindings[`row${i}`] = content;
					return `CREATE type::record('${SCRATCH}', $id${i}) CONTENT $row${i} RETURN NONE; DELETE ${SCRATCH};`;
				});
				const answers = await connection.queryAnswers(
					new BoundQuery(text.join('\n'), bindings),
				);
				for (let i = 0; i < part.length; i++) {
					const answer = answers[i * 2] as Answer;
					if (answer.ok) {
						taken.push(true);
						continue;
					}
					const message = messageOf(answer.error);
					taken.push(
						NOT_ABLE.test(message)
							? message
							: NOT_ASKED.test(message)
								? undefined
								: false,
					);
				}
			}
			return taken;
		},
		catch: (cause) =>
			new TestingError({
				message: `asking the engine failed: ${messageOf(cause)}`,
				cause,
			}),
	});

/** The embedded engine lacks parts of the server: this is no refusal. */
const NOT_ABLE = /cannot run this statement|not implemented/i;

const quoted = (key: string): string => (key === '*' ? '*' : `\`${key}\``);

/** A kind as the TYPE of a field, in SurrealQL. */
const typeOf = (kind: Kind): string => {
	switch (kind.kind) {
		case 'array':
		case 'set':
			return `${kind.kind}<${typeOf(kind.item)}${kind.length === undefined ? '' : `, ${kind.length}`}>`;
		case 'tuple':
			return `[${kind.items.map(typeOf).join(', ')}]`;
		case 'option':
			return `option<${typeOf(kind.item)}>`;
		case 'union':
			return kind.variants.map(typeOf).join(' | ');
		case 'objectLiteral':
			return `{ ${kind.fields
				.map((field) => {
					const type = typeOf(field.kind);
					return `${JSON.stringify(field.name)}: ${field.optional ? `option<${type}>` : type}`;
				})
				.join(', ')} }`;
		default:
			return kindText(kind);
	}
};

/** The scratch table with one ASSERT at the path it has in the schema. */
const scratchSchema = (
	path: ReadonlyArray<string>,
	type: string,
	rule: string,
	dates: ReadonlyArray<ReadonlyArray<string>>,
	row: Kind,
): string => {
	const parents = path.slice(0, -1).map((_, i) => {
		const at = path.slice(0, i + 1);
		const kind =
			path[i + 1] !== '*'
				? 'object'
				: isSet(kindAt(row, at))
					? 'set'
					: 'array';
		return `DEFINE FIELD ${at.map(quoted).join('.')} ON ${SCRATCH} TYPE option<${kind}>;`;
	});
	// A list declares its element with it.
	return [
		`REMOVE TABLE IF EXISTS ${SCRATCH};`,
		`DEFINE TABLE ${SCRATCH} SCHEMALESS;`,
		// The embedded engine is sent a date as a datetime, and a typed field
		// makes it the date it is in the schema.
		...dates.map(
			(read) =>
				`DEFINE FIELD ${read.map(quoted).join('.')} ON ${SCRATCH} TYPE option<date>;`,
		),
		...parents.map((text) =>
			text.replace('DEFINE FIELD', 'DEFINE FIELD OVERWRITE'),
		),
		`DEFINE FIELD OVERWRITE ${path.map(quoted).join('.')} ON ${SCRATCH} TYPE ${type} ASSERT ${rule};`,
	].join('\n');
};

// ---------------------------------------------------------------------------
// Comparing
// ---------------------------------------------------------------------------

/** The same sequence of numbers in every run. */
const sequence = (): ((below: number) => number) => {
	let state = 20261228;
	return (below) => {
		state = (state * 1103515245 + 12345) % 2147483648;
		return Math.floor((state / 2147483648) * below);
	};
};

/**
 * Compares every rule the codecs of a store ask with the engine's own
 * answers. The database holds the store's schema, for its functions. A rule
 * that no value passed, or none failed, was not really compared: give a row
 * of each kind in `rows`, and see {@link ruleProblems}.
 */
export const compareRules = (
	input: CompareRulesInput,
): Effect.Effect<
	ReadonlyArray<RuleComparison>,
	TestingError | DocumentError | OptionsError,
	TestDatabase
> =>
	Effect.gen(function* () {
		const database = yield* TestDatabase;
		const document = yield* decodeDocument(input.document);
		const options = yield* decodeOptions(input.options);
		if (document.tables.some((table) => table.name === SCRATCH))
			return yield* Effect.fail(
				new TestingError({
					message: `the schema has a table \`${SCRATCH}\`, which compareRules uses`,
				}),
			);
		const plan = planDocument(document, options);
		const functions = new Map(
			document.functions.map((fn) => [fn.name, fn]),
		);
		const compared: RuleComparison[] = [];
		const limits = [...plan.types.values()].flatMap(({ rules }) =>
			rules.flatMap(({ ast }) =>
				ast === undefined ? [] : [limitsOf(ast, functions)],
			),
		);
		for (const [name, { rules, value }] of plan.types) {
			const schema = input.types?.[name];
			const type = typesOf(document).get(name);
			if (
				type === undefined ||
				rules.every((rule) => rule.place === 'engine')
			)
				continue;
			if (schema === undefined)
				return yield* Effect.fail(
					new TestingError({
						message: `the type \`${name}\` has rules: give compareRules the generated \`types\``,
					}),
				);
			// Its rules as those of a field, for a value a type refuses is not
			// told from one of another kind.
			const field = {
				path: ['value'],
				kind: type.kind,
				optional: false,
				assert: {
					expr: type.asserts.map((expr) => `(${expr})`).join(' AND '),
				},
			};
			const answer = yield* compareField({
				database,
				document,
				options,
				functions,
				table: { name: TYPE_TABLE, fields: [field] },
				row: {
					kind: 'objectLiteral',
					fields: [{ name: 'value', kind: value, optional: false }],
				},
				select: Schema.Struct({ value: schema }),
				rules: rules.map((rule) => ({ ...rule, path: ['value'] })),
				limits,
				given: [],
				cases: input.cases ?? 150,
			});
			compared.push({ ...answer, field: name });
		}
		for (const table of document.tables) {
			const select = input.store.tables[table.name]?.select;
			const planned = plan.tables.get(table.name);
			if (select === undefined || planned?.row === undefined) continue;
			const byField = new Map<string, PlannedRule[]>();
			for (const rule of planned.rules) {
				const key = rule.path.join('\0');
				byField.set(key, [...(byField.get(key) ?? []), rule]);
			}
			for (const rules of byField.values()) {
				if (rules.every((rule) => rule.place === 'engine')) continue;
				compared.push(
					yield* compareField({
						database,
						document,
						options,
						functions,
						table,
						row: planned.row,
						select,
						rules,
						limits,
						given: input.rows?.[table.name] ?? [],
						cases: input.cases ?? 150,
					}),
				);
			}
		}
		yield* database.load(`REMOVE TABLE IF EXISTS ${SCRATCH};`);
		return compared;
	});

const compareField = (input: {
	readonly database: TestDatabase['Service'];
	readonly document: SchemaDocument;
	readonly options: EmitterOptions;
	readonly functions: ReadonlyMap<string, SurrealFunction>;
	readonly table: Pick<Table, 'name' | 'idKey' | 'idAssert'> & {
		readonly fields: ReadonlyArray<
			Pick<
				Table['fields'][number],
				'path' | 'kind' | 'optional' | 'assert'
			>
		>;
	};
	readonly row: Kind;
	readonly select: Schema.Top;
	readonly rules: ReadonlyArray<PlannedRule>;
	/** Those of the named types, for values their rules take. */
	readonly limits: ReadonlyArray<RuleLimits>;
	readonly given: ReadonlyArray<Readonly<Record<string, unknown>>>;
	readonly cases: number;
}): Effect.Effect<RuleComparison, TestingError> =>
	Effect.gen(function* () {
		const { database, document, options, functions, table, rules } = input;
		const path = (rules[0] as PlannedRule).path;
		const field = path.join('.');
		// The rule of an id is asked of the keys of the rows.
		const ofId = field === 'id' && table.idAssert !== undefined;
		const declared = ofId
			? {
					kind: table.idKey ?? { kind: 'any' as const },
					optional: false,
					assert: table.idAssert,
				}
			: table.fields.find(
					(other) => other.path.join('\0') === path.join('\0'),
				);
		const kind = kindAt(input.row, path);
		if (declared?.assert === undefined || kind === undefined)
			return yield* Effect.fail(
				new TestingError({
					message: `defect: ${table.name}.${field} has no rule or no kind`,
				}),
			);
		const asked = rules.filter((rule) => rule.place !== 'engine');
		// The text of the schema itself, unless the engine keeps a part of it.
		const rule =
			asked.length === rules.length
				? declared.assert.expr
				: asked.map(({ text }) => `(${text})`).join(' AND ');
		const type = (() => {
			const text = typeOf(declared.kind ?? { kind: 'object' });
			return declared.optional ? `option<${text}>` : text;
		})();

		const limits = [
			...input.limits,
			...rules.flatMap(({ ast }) =>
				ast === undefined ? [] : [limitsOf(ast, functions)],
			),
		];
		const next = sequence();
		const keyOf = (name: string) =>
			document.tables.find((other) => other.name === name)?.idKey;
		const pools = yield* poolsOf(
			{
				literals: limits.flatMap(({ literals }) => literals),
				patterns: limits.flatMap(({ patterns }) => patterns),
			},
			keyOf,
			next,
		);
		const bigint = (at: ReadonlyArray<string>) =>
			profileFor(options, `${table.name}.${at.join('.')}`).int ===
			'bigint';
		const from = (pool: ReadonlyArray<unknown>): unknown =>
			pool[next(pool.length)];

		const own = path.join('\0');
		const reads = new Map(
			asked
				.flatMap((r) => r.reads ?? [])
				.filter((read) => {
					const key = read.path.join('\0');
					return key !== own && !key.startsWith(`${own}\0`);
				})
				.map((read) => [read.path.join('\0'), read.path]),
		);
		const dates = [...reads.values()].filter((read) => {
			const at = read.length === 1 ? kindAt(input.row, read) : undefined;
			return (at?.kind === 'option' ? at.item : at)?.kind === 'date';
		});
		yield* database.load(scratchSchema(path, type, rule, dates, input.row));
		const values = ofId ? [undefined] : pools.of(kind, bigint(path));
		const others = [...reads.values()]
			.filter((read) => read[0] !== 'id')
			.map((read) => {
				const readKind = kindAt(input.row, read);
				return {
					path: read,
					pool:
						readKind === undefined
							? [undefined]
							: pools.of(readKind, bigint(read)),
				};
			});
		const readsId = [...reads.values()].some((read) => read[0] === 'id');
		const keys =
			table.idKey === undefined
				? undefined
				: // The pool of a key of several parts is a sample of them.
					Array.from({ length: ofId ? 8 : 1 }, () =>
						pools.of(table.idKey as Kind, bigint(['id'])),
					)
						.flat()
						.filter((key) => key !== '');
		const same = (pool: ReadonlyArray<unknown>, value: unknown): boolean =>
			pool.some((other) => typeof other === typeof value);

		const count =
			!ofId && others.length === 0 && !readsId
				? values.length
				: Math.max(
						input.cases,
						values.length,
						ofId ? (keys?.length ?? 0) : 0,
					);
		const rows = Array.from({ length: count }, (_, i) => {
			const value = values[i % values.length];
			let row: unknown = {};
			// A third has the value itself, for the rules that compare the two.
			for (const { path: read, pool } of others)
				row = put(
					row,
					input.row,
					read,
					next(3) === 0 && same(pool, value) ? value : from(pool),
				);
			if (!ofId) row = put(row, input.row, path, value);
			const key =
				keys === undefined
					? `case${i}`
					: ofId
						? keys[i % keys.length]
						: from(keys);
			const near =
				Array.isArray(key) && next(3) > 0
					? key.map((part) =>
							typeof part === typeof value &&
							(typeof part !== 'object' ||
								part?.constructor === value?.constructor)
								? value
								: part,
						)
					: key;
			return { id: near, content: row as Record<string, unknown> };
		});
		for (const { id, ...content } of input.given) {
			rows.push({
				id: id instanceof RecordId ? id.id : `given${rows.length}`,
				content,
			});
		}

		const engine = yield* engineTakes(
			database.connection as unknown as Answering,
			rows,
		);
		const disagreements: Disagreement[] = [];
		let [accepted, refused] = [0, 0];
		const unanswered = engine.find((takes) => typeof takes === 'string');
		engine.forEach((takes, i) => {
			if (typeof takes !== 'boolean') return;
			const { id, content } = rows[i] as (typeof rows)[number];
			const row = {
				id: new RecordId(table.name, id as never),
				...content,
			};
			if (takes) accepted++;
			else refused++;
			const codec = codecTakes(input.select, path, row);
			if (codec !== takes)
				disagreements.push({
					value: pick(row, path),
					row,
					engine: takes,
					codec,
				});
		});
		return {
			table: table.name,
			field,
			rule,
			cases: accepted + refused,
			accepted,
			refused,
			disagreements,
			...(typeof unanswered === 'string' && { unanswered }),
		};
	});

/**
 * What is wrong with a comparison, a line for each field: values the two do
 * not agree about, and rules that were not really asked because the engine
 * took every value, or none.
 */
export const ruleProblems = (
	compared: ReadonlyArray<RuleComparison>,
): ReadonlyArray<string> =>
	compared.flatMap((one) => {
		const name = `${one.table}.${one.field}: ${one.rule}`;
		const first = one.disagreements[0];
		if (first !== undefined)
			return [
				`${name}: ${one.disagreements.length} of ${one.cases} values: the engine ${first.engine ? 'takes' : 'refuses'} ${show(first.value)}, and the codec ${first.codec ? 'takes' : 'refuses'} it, in ${show(first.row)}`,
			];
		if (one.unanswered !== undefined)
			return [`${name}: not compared: ${one.unanswered}`];
		return one.accepted > 0 && one.refused > 0
			? []
			: [
					`${name}: not compared: the engine ${one.accepted > 0 ? 'took' : 'refused'} every one of ${one.cases} values; give a row it ${one.accepted > 0 ? 'refuses' : 'takes'}`,
				];
	});

const show = (value: unknown): string => {
	const text = JSON.stringify(value, (_, inner) =>
		typeof inner === 'bigint' ? `${inner}n` : inner,
	);
	return text === undefined
		? 'NONE'
		: text.length > 300
			? `${text.slice(0, 300)}…`
			: text;
};
