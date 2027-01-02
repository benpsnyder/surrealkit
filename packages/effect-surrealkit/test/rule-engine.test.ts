/**
 * The rules of the codecs against the engine's own answers
 * (`compareRules` of effect-surrealkit/testing): the store of
 * fixtures/rules, and codecs with a fault planted in each.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { Effect, Schema } from 'effect';
import * as SurrealSchema from 'effect-surrealkit';
import { DateTime, Decimal, Duration, RecordId } from 'surrealdb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
	type CompareRulesInput,
	compareRules,
	layerFrom,
	type RuleComparison,
	ruleProblems,
} from '../src/testing/index.js';
import { readJson, rulesPath, rulesSchemaPath } from './documents.js';
import {
	type Engine,
	engineConfigured,
	engineMode,
	startEngine,
} from './engine.js';
import {
	EngineOnly,
	LoanCreate,
	ParcelContent,
	ParcelCreate,
	ParcelRow,
	store,
} from './golden/rules/index.js';

const { Rule } = SurrealSchema;
const document = readJson(rulesPath);
/**
 * What the random values do not reach: a label that follows from two numbers,
 * and the key of a record in a table of another schema.
 */
const lender = new RecordId('reader', ['2026-03', 1]);
const rows = { loan: [{ year: 2026, number: 3, label: '2026-03', lender }] };

const sha256 = (text: string) =>
	createHash('sha256').update(text, 'utf8').digest('hex');

/** A row the schema takes. */
const loan = {
	title: 'Atlas',
	mark: 'x-y'.replace('-', '+'),
	weight: 0.5,
	price: new Decimal('100.4999'),
	term: new Duration('1h'),
	copies: 12,
	note: null,
	day_from: '2024-02-29',
	day_to: '2024-02-29',
	year: 2026,
	number: 3,
	label: '2026-03',
	state: 'closed',
	opened: new DateTime('2026-01-01T00:00:00Z'),
	closed: new DateTime('2026-01-01T00:00:00.000000001Z'),
	closing: { by: 'A', fee: 5, limit: 5 },
	plan: { kind: 'monthly', day: 28, months: [1, 2] },
	parts: [
		{ side: 'left', units: 3 },
		{ side: 'right', units: 1 },
		{ side: 'right', units: 2 },
	],
	kinds: [
		{ kind: 'a', count: 1 },
		{ kind: 'b', count: 2 },
	],
	tags: ['ab'],
	lines: [{ sku: 'AB', amount: 12 }],
	slug: 'atlas',
	lender,
	revision: 1,
	shelf_code: 'a1',
	owner: 'NONE',
	digest: sha256('Atlas'),
} as const;

describe.skipIf(!engineConfigured)('rules, engine and codec', () => {
	let engine: Engine;
	const compare = (input: Partial<CompareRulesInput> = {}) =>
		Effect.runPromise(
			compareRules({
				document,
				options: { store: 'rules' },
				store,
				rows,
				...input,
			}).pipe(
				Effect.provide(
					layerFrom(engine.db.sdk, {
						namespace: engine.namespace,
						database: engine.namespace,
					}),
				),
			),
		);

	beforeAll(async () => {
		engine = await startEngine();
		await engine.db.query(readFileSync(rulesSchemaPath, 'utf8'));
	}, 60_000);
	afterAll(() => engine?.stop());

	it('agree on every rule of the store, each taken and refused', async () => {
		const compared = await compare();
		// The embedded engine cannot run a closure in a definition.
		const unable = engineMode === 'embedded' ? ['tags'] : [];
		expect(
			compared
				.filter((one) => one.unanswered !== undefined)
				.map((one) => one.field),
		).toEqual(unable);
		expect(
			ruleProblems(
				compared.filter((one) => one.unanswered === undefined),
			),
		).toEqual([]);
		// Every rule that a codec asks at all.
		expect(compared.map((one) => `${one.table}.${one.field}`)).toEqual([
			...[
				'closed',
				'closing.by',
				'closing.fee',
				'copies',
				'day_from',
				'day_to',
				'digest',
				'kinds',
				'lender',
				'lines.*.amount',
				'lines.*.sku',
				'mark',
				'note',
				'number',
				'parts',
				'plan',
				'price',
				'revision',
				'slug',
				'state',
				'tags',
				'term',
				'title',
				'weight',
			].map((field) => `loan.${field}`),
			...[
				'boxes.*.kind',
				'buyer',
				'colours.*',
				'counts.*',
				'filled',
				'grade',
				'hint.kind',
				'id',
				'labels',
				'marks.held.*',
				'name',
				'share',
				'size.kind',
				'size.unit',
				'steps.*',
				'wrap.text',
			].map((field) => `parcel.${field}`),
			'sent.in',
			'sent.note',
			'sent.out',
			'shelf.code',
			'shelf.row',
		]);
	}, 120_000);

	// The codec of one field with a check that looks right and is not.
	const text = (holds: (value: string) => boolean) =>
		SurrealSchema.String.check(
			Rule.field('', 'planted', (value) => holds(value as string)),
		);
	const faults: ReadonlyArray<
		readonly [name: string, field: string, schema: Schema.Top]
	> = [
		[
			'trims as JavaScript does',
			'title',
			text((v) => v.trim() !== '' && [...v].length <= 20),
		],
		[
			'counts UTF-16 units',
			'title',
			text((v) => /\P{White_Space}/u.test(v) && v.length <= 20),
		],
		[
			'has a limit one too high',
			'title',
			text((v) => /\P{White_Space}/u.test(v) && [...v].length <= 21),
		],
		[
			'has a pattern whose dot refuses a carriage return',
			'mark',
			Schema.Union([
				Schema.Undefined,
				text((v) => /^x.y$/u.test(v) && v !== 'x-y'),
			]),
		],
		[
			'has a pattern without its end',
			'lines',
			Schema.Array(
				Schema.Struct({ sku: text((v) => /^[A-Z]{2}/u.test(v)) }),
			),
		],
		[
			'takes a day that no calendar has',
			'day_from',
			text((v) => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(v)),
		],
		['refuses NULL', 'note', text((v) => [...v].length >= 2)],
		['asks nothing', 'price', SurrealSchema.Decimal],
	];
	it.each(faults)(
		'find a codec that %s',
		async (_, field, schema) => {
			const compared = await compare({
				store: {
					tables: {
						loan: { select: Schema.Struct({ [field]: schema }) },
					},
				},
			});
			const planted = compared.find(
				(one) =>
					one.field.split('.')[0] === field &&
					!one.field.endsWith('amount'),
			) as RuleComparison;
			expect(planted.disagreements.length).toBeGreaterThan(0);
			expect(ruleProblems([planted])[0]).toMatch(/of \d+ values/);
		},
		60_000,
	);

	it('find a codec that refuses a missing element, or asks nothing of a set', async () => {
		const held = (schema: Schema.Top) =>
			compare({
				store: { tables: { parcel: { select: schema } } },
			});
		const counts = (
			await held(
				Schema.Struct({
					counts: Schema.Array(
						SurrealSchema.Int.check(Schema.isGreaterThan(1)),
					),
					colours: SurrealSchema.SetOf(SurrealSchema.String),
				}),
			)
		).filter(({ field }) => ['counts.*', 'colours.*'].includes(field));
		expect(ruleProblems(counts)).toEqual([
			expect.stringMatching(
				/^parcel\.colours\.\*: .* the engine refuses .* and the codec takes/,
			),
			expect.stringMatching(
				/^parcel\.counts\.\*: .* the engine takes NONE, and the codec refuses/,
			),
		]);
	}, 60_000);

	it('says that a rule was not compared when every value got one answer', async () => {
		const compared = await compare({ rows: {} });
		expect(ruleProblems(compared)).toContainEqual(
			expect.stringMatching(
				/^loan\.number: .* not compared: the engine refused every one/,
			),
		);
	}, 60_000);

	// A whole CREATE: the codec of the write and the engine's schema.
	const changes: ReadonlyArray<
		readonly [change: Record<string, unknown>, taken: boolean]
	> = [
		[{}, true],
		[{ title: '\u3000' }, false],
		[{ day_to: '2024-02-28' }, false],
		[{ day_to: undefined }, true],
		[{ label: '2026-3' }, false],
		[{ state: 'open' }, false],
		[{ state: 'open', closing: undefined }, true],
		[{ closed: loan.opened }, false],
		[{ closing: { by: 'A', fee: 6, limit: 5 } }, false],
		[{ closing: { by: ' ', fee: 5, limit: 5 } }, false],
		[{ plan: { kind: 'monthly', day: 29 } }, false],
		[{ plan: { kind: 'daily', times: 40 } }, true],
		[{ parts: [{ side: 'left', units: 1 }] }, false],
		[{ kinds: [loan.kinds[0], loan.kinds[0]] }, false],
		[{ lines: [{ sku: 'AB', amount: 13 }] }, false],
		[{ copies: 11, lines: [] }, false],
		[{ lender: new RecordId('reader', ['2026-04', 1]) }, false],
		[{ lender: new RecordId('reader', '2026-03') }, false],
	];
	it.skipIf(engineMode === 'embedded')(
		'agree on a whole CREATE',
		async () => {
			await engine.db.query(
				"CREATE shelf:['a1', 1] SET code = 'a1', row = 1",
			);
			for (const [change, taken] of changes) {
				const row = Object.fromEntries(
					Object.entries({ ...loan, ...change }).filter(
						([, value]) => value !== undefined,
					),
				);
				const [answer] = await engine.db
					.query('CREATE ONLY $id CONTENT $row RETURN NONE', {
						id: new RecordId(
							'loan',
							`case${changes.findIndex((c) => c[0] === change)}`,
						),
						row,
					})
					.responses();
				const name = JSON.stringify(change);
				expect(
					answer?.success,
					`engine ${name} ${answer?.success === false ? answer.error : ''}`,
				).toBe(taken);
				expect(
					Schema.is(LoanCreate as unknown as Schema.Codec<unknown>)(
						row,
					),
					`codec ${name}`,
				).toBe(taken);
			}
		},
		60_000,
	);

	const parcel = {
		code: 'box',
		size: { kind: 'small', unit: 'cm' },
		hint: { kind: 'abc' },
		boxes: [{ kind: 'abc' }],
		colours: new Set(['red']),
		marks: { held: new Set(['a']) },
		counts: [undefined, 2],
		least: 1,
		steps: [undefined, 2],
		share: 0.5,
		name: ' abc ',
		grade: 'A',
		wrap: { text: ' abc ' },
		filled: 4,
		maker: 'x',
		buyer: 'y',
	};
	const parcels: ReadonlyArray<
		readonly [change: Record<string, unknown>, taken: boolean]
	> = [
		[{}, true],
		[{ size: { kind: 'huge', unit: 'cm' } }, false],
		[{ size: { kind: 'small', unit: 'cmm' } }, false],
		[{ size: { kind: 'small', unit: 'xx' } }, false],
		[{ hint: undefined }, true],
		[{ hint: { kind: 'abcd' } }, false],
		[{ boxes: [{ kind: 'abc' }, { kind: 'abcd' }] }, false],
		[{ labels: [] }, true],
		[{ labels: ['express', 'fragile', 'express'] }, true],
		[{ labels: ['fragile', 'other'] }, false],
		[{ labels: ['Express'] }, false],
		[{ colours: new Set(['red', 'turquoise']) }, false],
		[{ marks: { held: new Set(['a', 'box']) } }, false],
		[{ counts: [undefined, 1] }, false],
		[{ steps: [undefined, 1] }, false],
		[{ share: Number.NaN }, false],
		[{ share: 0.6 }, false],
		[{ filled: 9, weight: 10 }, true],
		[{ filled: 9, weight: 9 }, false],
		[{ buyer: 'x' }, false],
	];
	it.skipIf(engineMode === 'embedded')(
		'agree on a CREATE and its row where a rule stands in an unusual place',
		async () => {
			const is = (schema: unknown) =>
				Schema.is(schema as Schema.Codec<unknown>);
			const answer = async (sql: string, row: unknown, key: string) => {
				const [found] = await engine.db
					.query(sql, { id: new RecordId('parcel', key), row })
					.responses();
				return found;
			};
			for (const [i, [change, taken]] of parcels.entries()) {
				const row = Object.fromEntries(
					Object.entries({ ...parcel, ...change }).filter(
						([, value]) => value !== undefined,
					),
				);
				const name = JSON.stringify(change);
				const found = await answer(
					'CREATE ONLY $id CONTENT $row',
					row,
					`p${i}`,
				);
				expect(found?.success, `engine ${name}`).toBe(taken);
				expect(is(ParcelCreate)(row), `codec ${name}`).toBe(taken);
				if (found?.success)
					expect(
						Schema.decodeUnknownExit(
							ParcelRow as unknown as Schema.Codec<unknown>,
						)(found.result)._tag,
						`row ${name}`,
					).toBe('Success');
			}

			// What a write cannot be asked, the engine refuses and the list names.
			const listed = (field: string, on: string) =>
				EngineOnly.some(
					(rule) =>
						rule.table === 'parcel' &&
						rule.field === field &&
						(rule.on as string).includes(on),
				);
			const without = { ...parcel, filled: 9 };
			expect(is(ParcelCreate)(without)).toBe(true);
			expect(
				(await answer('CREATE ONLY $id CONTENT $row', without, 'q'))
					?.success,
			).toBe(false);
			expect(listed('filled', 'create')).toBe(true);

			const { maker: _, ...content } = {
				...parcel,
				labels: [],
				weight: 5,
				buyer: 'x',
			};
			expect(is(ParcelContent)(content)).toBe(true);
			expect(
				(await answer('UPDATE ONLY $id CONTENT $row', content, 'p0'))
					?.success,
			).toBe(false);
			expect(listed('buyer', 'content')).toBe(true);

			expect(
				(
					await answer(
						'CREATE ONLY $id CONTENT $row',
						parcel,
						'too long a key',
					)
				)?.success,
			).toBe(false);
			expect(listed('id', 'create')).toBe(true);
			// The rule of an id is not asked again, so the row stays readable.
			const [renamed] = await engine.db.query<[unknown[]]>(
				"UPDATE parcel:p0 SET code = 'p0'",
			);
			expect(is(ParcelRow)(renamed[0])).toBe(true);
		},
		60_000,
	);
});
