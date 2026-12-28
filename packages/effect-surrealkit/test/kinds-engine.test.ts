/**
 * The kinds SurrealDB 4.0 adds, against the engine: every rule of the store
 * of fixtures/kinds, and whole rows written and read with its codecs.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { Effect, Schema } from 'effect';
import { PlainDate, RecordId } from 'surrealdb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { compareRules, layerFrom, ruleProblems } from '../src/testing/index.js';
import { kindsPath, kindsSchemaPath, readJson } from './documents.js';
import { type Engine, engineConfigured, startEngine } from './engine.js';
import { store, types, VisitCreate, VisitRow } from './golden/kinds/index.js';

const visit = {
	title: 'one',
	day: new PlainDate('2024-02-29'),
	until: new PlainDate('infinity'),
	label: { text: 'two', mood: 'calm' },
	weights: [{ grams: 60, side: 'left' }],
	open: [8, 9],
	first: 8,
	tiny: -128,
	small: -32_768,
	byte: 255,
	port: 65_535,
	count: 4_294_967_295,
	total: 2n ** 64n - 1n,
	ratio: Math.fround(0.1),
};

describe.skipIf(!engineConfigured)('kinds of 4.0, engine and codec', () => {
	let engine: Engine;
	let known = false;
	beforeAll(async () => {
		engine = await startEngine();
		known = !/^surrealdb-3/.test(engine.version);
		if (known) await engine.db.query(readFileSync(kindsSchemaPath, 'utf8'));
	}, 60_000);
	afterAll(() => engine?.stop());
	// SurrealDB 3.3 has none of these kinds.
	beforeEach((context) => context.skip(!known));

	it('agree on every rule, those of the named types too', async () => {
		const compared = await Effect.runPromise(
			compareRules({
				document: readJson(kindsPath),
				options: { store: 'kinds' },
				store,
				types,
			}).pipe(
				Effect.provide(
					layerFrom(engine.db.sdk, {
						namespace: engine.namespace,
						database: engine.namespace,
					}),
				),
			),
		);
		expect(ruleProblems(compared)).toEqual([]);
		expect(compared.map((one) => `${one.table}.${one.field}`)).toEqual([
			'DEFINE TYPE.hour',
			'DEFINE TYPE.hours',
			'DEFINE TYPE.line_text',
			'DEFINE TYPE.seal',
			'DEFINE TYPE.weight',
			'visit.byte',
			'visit.count',
			'visit.day',
			'visit.note',
			'visit.ratio',
			'visit.until',
			'visit.weights',
		]);
	}, 120_000);

	const create = async (row: unknown, key: number) => {
		const [answer] = await engine.db
			.query('CREATE ONLY $id CONTENT $row', {
				id: new RecordId('visit', ['a', key]),
				row,
			})
			.responses();
		return answer;
	};

	it('writes and reads a row at the limits of every kind', async () => {
		const row = Schema.encodeUnknownSync(
			VisitCreate as unknown as Schema.Codec<unknown>,
		)(visit);
		const answer = await create(row, 1);
		expect(answer?.success === false ? answer.error : undefined).toBe(
			undefined,
		);
		const [stored] = await engine.db.query<[unknown]>(
			"SELECT * FROM ONLY visit:['a', 1]",
		);
		const read = Schema.decodeUnknownSync(
			VisitRow as unknown as Schema.Codec<Record<string, unknown>>,
		)(stored);
		const { id: _, ...fields } = read;
		expect(fields).toEqual({ ...visit, place: 'a', number: 1 });
	});

	it('refuse the same rows', async () => {
		const seal = createHash('sha256').update('x').digest('hex');
		const changes: ReadonlyArray<Record<string, unknown>> = [
			{ title: '\u3000' },
			{ title: 'thirteen long' },
			{ note: 'none' },
			{ note: ' ' },
			{ day: new PlainDate('2019-12-31') },
			{ day: '2024-02-29' },
			{ until: new PlainDate('2024-02-28') },
			{ label: { text: 'two', mood: 'odd' } },
			{ weights: [{ grams: 0, side: 'left' }] },
			{ weights: [visit.weights[0], visit.weights[0]] },
			{ open: [24] },
			{ open: [1, 1] },
			{ first: 24 },
			{ first: 'odd' },
			{ seal: `${seal}0` },
			{ tiny: 128 },
			{ byte: 7 },
			{ byte: -1 },
			{ port: 65_536 },
			{ count: 0 },
			{ ratio: 1.5 },
		];
		for (const [i, change] of changes.entries()) {
			const name = JSON.stringify(change);
			const row = { ...visit, total: 1n, ...change };
			expect(
				Schema.is(VisitCreate as unknown as Schema.Codec<unknown>)(row),
				`codec ${name}`,
			).toBe(false);
			const answer = await create(row, 100 + i);
			expect(answer?.success, `engine ${name}`).toBe(false);
		}
	});
});
