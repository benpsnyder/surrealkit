/**
 * Where the emitter puts a rule and a field type: into the codec, into
 * `EngineOnly`, or into an error that says what to write instead. What the
 * codecs answer is compared with the engine in rule-engine.test.ts.
 */
import { Effect, Schema } from 'effect';
import * as SurrealSchema from 'effect-surrealkit';
import { RecordId } from 'surrealdb';
import { describe, expect, it } from 'vitest';
import type { SurrealFunction } from '../src/emitter/document.js';
import { formatReport, generate, report } from '../src/emitter/index.js';
import { limitsOf, parseRule } from '../src/emitter/rule.js';
import { readJson, rulesPath } from './documents.js';
import {
	EngineOnly,
	LoanContent,
	LoanCreate,
	LoanFields,
	LoanMerge,
	LoanTable,
	Shelf,
	ShelfCreate,
} from './golden/rules/index.js';

interface FieldInput {
	readonly path: string;
	readonly kind?: unknown;
	readonly optional?: boolean;
	readonly flexible?: boolean;
	readonly assert?: string;
	readonly default?: string;
}

/** The rules document with one table `t` of these fields. */
const documentOf = (...fields: ReadonlyArray<FieldInput>) => {
	const document = readJson(rulesPath) as {
		tables: Array<Record<string, unknown>>;
	};
	const [table] = document.tables;
	document.tables = [
		{
			...table,
			name: 't',
			fields: fields.map(
				({ path, assert, default: value, ...field }) => ({
					path: path.split('.'),
					optional: false,
					flexible: false,
					readonly: false,
					inline: false,
					...(assert !== undefined && { assert: { expr: assert } }),
					...(value !== undefined && {
						default: { expr: value, always: false },
					}),
					permissions: { select: true, create: true, update: true },
					...field,
				}),
			),
		},
	];
	return document;
};

const string = { kind: 'string' };
const int = { kind: 'int' };

const generated = (
	document: unknown,
	options: Record<string, unknown> = {},
): Promise<string> =>
	Effect.runPromise(
		generate(document, { store: 'x', ...options }).pipe(
			Effect.map(({ files }) => files.map((f) => f.content).join('\n')),
			Effect.catchCause((cause) => Effect.succeed(`failed: ${cause}`)),
		),
	);
const refusal = async (
	document: unknown,
	options: Record<string, unknown> = {},
): Promise<string> => {
	const text = await generated(document, options);
	expect(text).toMatch(/^failed: /);
	return text;
};

describe('exact types', () => {
	it.each<[FieldInput, string, string]>([
		[
			{ path: 'a', kind: { kind: 'any' } },
			'any',
			'write the kind it holds',
		],
		[
			{ path: 'a', kind: { kind: 'object' } },
			'object',
			'declare its fields',
		],
		[
			{ path: 'a', kind: { kind: 'object' }, optional: true },
			'option<object>',
			'declare its fields',
		],
		[
			{ path: 'a', kind: { kind: 'object' }, flexible: true },
			'object FLEXIBLE',
			'leave FLEXIBLE out',
		],
		[
			{ path: 'a', kind: { kind: 'array', item: { kind: 'any' } } },
			'array<any>',
			'`array<string>`',
		],
		[
			{ path: 'a', kind: { kind: 'unknown', source: 'colour' } },
			'colour',
			'does not know this kind',
		],
		[{ path: 'a' }, 'no TYPE', 'write the TYPE it has'],
		[
			{
				path: 'a',
				kind: {
					kind: 'objectLiteral',
					fields: [
						{
							name: 'b',
							kind: { kind: 'object' },
							optional: false,
						},
					],
				},
			},
			'{ b: object }',
			'declare its fields',
		],
	])('refuses %j', async (field, type, advice) => {
		const text = await refusal(documentOf(field));
		expect(text).toContain(`t.a: \`${type}\` is not an exact type`);
		expect(text).toContain(advice);
		// The exception the message names lets it through, and nothing else does.
		const named = { exceptions: [{ field: 't.a', type, reason: 'known' }] };
		expect(await generated(documentOf(field), named)).not.toMatch(
			/^failed/,
		);
		const other = {
			exceptions: [{ field: 't.a', type: 'other', reason: 'known' }],
		};
		expect(await refusal(documentOf(field), other)).toContain(
			'names nothing that needs one; remove it',
		);
	});

	it('takes an object and a list whose parts are declared', async () => {
		const document = documentOf(
			{ path: 'a', kind: { kind: 'object' }, optional: true },
			{ path: 'a.b', kind: string },
			{ path: 'c', kind: { kind: 'array', item: { kind: 'object' } } },
			{ path: 'c.*', kind: { kind: 'object' } },
			{ path: 'c.*.d', kind: int },
		);
		expect(await generated(document)).not.toMatch(/^failed/);
	});

	it('names every problem at once, and refuses an exception without a reason', async () => {
		const document = documentOf(
			{ path: 'a', kind: { kind: 'any' } },
			{ path: 'b', kind: { kind: 'object' } },
		);
		const text = await refusal(document);
		expect(text).toContain('t.a');
		expect(text).toContain('t.b');
		await refusal(document, {
			exceptions: [{ field: 't.a', type: 'any', reason: '' }],
		});
	});

	it('refuses an exception that is stale', async () => {
		expect(
			await refusal(documentOf({ path: 'a', kind: string }), {
				exceptions: [{ field: 't.a', type: 'any', reason: 'was any' }],
			}),
		).toContain('t.a: the exception for the type "any" names nothing');
	});
});

describe('rules', () => {
	const sleepingField = (assert: string, optional = true) =>
		documentOf(
			{ path: 'a', kind: string, optional, assert },
			{ path: 'b', kind: string, optional: true },
		);

	it.each([
		['$value != NONE OR b = NONE', 'says something about a missing value'],
		[
			'($value = NONE) = (b = NONE)',
			'says something about a missing value',
		],
		['$before = NONE OR $value = $before', 'READONLY'],
	])('refuses the sleeping rule %s', async (assert, advice) => {
		const text = await refusal(sleepingField(assert));
		expect(text).toContain('t.a');
		expect(text).toContain(advice);
		// At a field that is always there the engine asks it.
		expect(await generated(sleepingField(assert, false))).not.toMatch(
			/^failed/,
		);
	});

	it('takes the usual guard of an optional field', async () => {
		expect(
			await generated(
				sleepingField('$value = NONE OR string::len($value) > 2'),
			),
		).not.toMatch(/^failed/);
	});

	it.each([
		["string::matches($value, '\\\\d+')", 'pattern'],
		['$value > 1 > 0', 'grammar'],
		['$value = [', 'grammar'],
	])('refuses %s, which the codec could ask if written otherwise', async (assert) => {
		const document = documentOf({ path: 'a', kind: string, assert });
		const text = await refusal(document);
		expect(text).toContain('outside the grammar');
		const rule = /rule: ("(?:[^"\\]|\\.)*")/.exec(text)?.[1] as string;
		const files = await generated(document, {
			exceptions: [
				{ field: 't.a', rule: JSON.parse(rule), reason: 'an old rule' },
			],
		});
		expect(files).toContain('named as an exception: an old rule');
	});

	it('leaves to the engine what only it can ask, part by part', () => {
		expect(
			EngineOnly.map(({ table, field, on }) => `${table}.${field} ${on}`),
		).toEqual([
			'loan.digest every write',
			'loan.owner every write',
			'loan.revision every write',
			'loan.shelf_code every write',
			'loan.slug create',
			'shelf.code create',
			'shelf.row create',
		]);
		// The other part of the same ASSERT stays in the codec.
		const is = Schema.is(LoanFields.revision);
		expect([is(0), is(1)]).toEqual([false, true]);
	});

	it('loses no recognised rule of a kind Effect has no check for', () => {
		// A decimal range was recognised, and printed nowhere.
		expect(LoanFields.price.ast.checks?.length).toBe(2);
	});
});

describe('generated rules over several fields', () => {
	const id = new RecordId('shelf', ['a1', 1]);

	it('are asked of a stored row, with the path of the field', () => {
		const decode = Schema.decodeUnknownExit(
			Shelf as unknown as Schema.Codec<unknown>,
		);
		expect(decode({ id, code: 'a1', row: 1 })._tag).toBe('Success');
		const exit = decode({ id, code: 'a1', row: 2 });
		expect(String(exit)).toContain(
			'must conform to: $value = record::id($this.id)[1]',
		);
		expect(String(exit)).toContain('["row"]');
	});

	it('are not asked of a write that lacks what the engine supplies', () => {
		const is = Schema.is(ShelfCreate as unknown as Schema.Codec<unknown>);
		expect(is({ code: 'a1', row: 2 })).toBe(true);
	});

	it('are on Create and Content, and never on Merge', () => {
		const rowRules = (schema: Schema.Top) =>
			(schema.ast.checks ?? []).length;
		expect(rowRules(LoanCreate)).toBeGreaterThan(0);
		expect(rowRules(LoanContent)).toBeGreaterThan(0);
		expect(rowRules(LoanMerge)).toBe(0);
	});

	it('survive a changed field of the table', () => {
		const changed = SurrealSchema.replaceField(
			LoanTable,
			'title',
			SurrealSchema.String,
		);
		expect(changed.select.ast.checks?.length).toBe(
			LoanTable.select.ast.checks?.length,
		);
	});
});

describe('limits of a rule', () => {
	it('pass over a function whose body only the engine can run', () => {
		// The kit asks for them also where one part of a rule is the engine's.
		const { functions } = readJson(rulesPath) as {
			functions: SurrealFunction[];
		};
		expect(
			limitsOf(
				parseRule('string::len($value) <= 7 AND fn::known($value)'),
				new Map(functions.map((fn) => [fn.name, fn])),
			).literals,
		).toEqual([{ type: 'int', value: '7' }]);
	});
});

describe('report', () => {
	it('counts fields, rules and who asks them', async () => {
		const result = await Effect.runPromise(
			report(readJson(rulesPath), { store: 'rules' }),
		);
		expect(result.problems).toEqual([]);
		expect(result.inexact).toEqual([]);
		expect(result.exact).toBe(result.fields);
		const { rules } = result;
		expect(rules.whole + rules.partly + rules.engineOnly).toBe(
			rules.asserts,
		);
		expect(formatReport(result)).toContain(
			'loan.shelf_code: fn::known($value): it calls fn::known, which reads other rows',
		);
	});

	it('measures a schema that does not generate yet', async () => {
		const result = await Effect.runPromise(
			report(documentOf({ path: 'a', kind: { kind: 'any' } }), {
				store: 'x',
			}),
		);
		expect(result.problems.map((p) => p.exception)).toEqual([
			{ field: 't.a', type: 'any' },
		]);
	});
});
