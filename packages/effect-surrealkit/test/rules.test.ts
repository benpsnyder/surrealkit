/**
 * Where the emitter puts a rule and a field type: into the codec, into
 * `EngineOnly`, or into an error that says what to write instead. What the
 * codecs answer is compared with the engine in rule-engine.test.ts.
 */
import { Effect, Schema } from 'effect';
import * as SurrealSchema from 'effect-surrealkit';
import { Decimal, RecordId } from 'surrealdb';
import { describe, expect, it } from 'vitest';
import { IdRegistry, ModuleScope } from '../src/emitter/context.js';
import {
	decodeDocument,
	type SurrealFunction,
} from '../src/emitter/document.js';
import { formatReport, generate, report } from '../src/emitter/index.js';
import {
	decisionCount,
	limitsOf,
	parseRule,
	portablePattern,
	splitRule,
} from '../src/emitter/rule.js';
import { planDocument } from '../src/emitter/rules.js';
import { printTable } from '../src/emitter/tables.js';
import { readJson, rulesPath } from './documents.js';
import {
	EngineOnly,
	LoanContent,
	LoanCreate,
	LoanFields,
	LoanMerge,
	LoanTable,
	ParcelFields,
	ParcelJsonFields,
	Shelf,
	ShelfCreate,
} from './golden/rules/index.js';

interface FieldInput {
	readonly path: string;
	readonly kind?: unknown;
	readonly optional?: boolean;
	readonly flexible?: boolean;
	readonly assert?: string;
	readonly recognized?: ReadonlyArray<unknown>;
	readonly default?: string;
}

/** The rules document with one table `t` of these fields. */
const documentOf = (...fields: ReadonlyArray<FieldInput>) => {
	const document = readJson(rulesPath) as {
		tables: Array<Record<string, unknown>>;
		functions: Array<Record<string, unknown>>;
		types?: Array<Record<string, unknown>>;
	};
	const [table] = document.tables;
	document.tables = [
		{
			...table,
			name: 't',
			fields: fields.map(
				({ path, assert, recognized, default: value, ...field }) => ({
					path: path.split('.'),
					optional: false,
					flexible: false,
					readonly: false,
					inline: false,
					...(assert !== undefined && {
						assert: {
							expr: assert,
							...(recognized !== undefined && { recognized }),
						},
					}),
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

const fn = (name: string, body: string, kind = 'string') => ({
	name,
	args: [
		{
			name: 'x',
			kind: kind === 'array' ? { kind, item: string } : { kind },
			optional: true,
			omittable: false,
		},
	],
	block: `{ RETURN ${body} }`,
	permissions: true,
});
const type = (name: string, kind: unknown, ...asserts: string[]) => ({
	name,
	kind,
	optional: false,
	asserts,
	permissions: true,
});

describe('ALLINSIDE', () => {
	it('checks every element of native and JSON string arrays', () => {
		for (const labels of [ParcelFields.labels, ParcelJsonFields.labels]) {
			const accepts = Schema.is(labels);
			expect(accepts([])).toBe(true);
			expect(accepts(['fragile', 'express', 'fragile'])).toBe(true);
			expect(accepts(['express', 'other'])).toBe(false);
			expect(accepts(['Express'])).toBe(false);
		}
	});

	it.each([
		[string, '$value ALLINSIDE ["x"]'],
		[{ kind: 'array', item: int }, '$value ALLINSIDE [1, 2]'],
		[{ kind: 'array', item: string }, '$value ALLINSIDE ["x", 1]'],
		[{ kind: 'array', item: string }, '$value ALLINSIDE [b]'],
		[{ kind: 'array', item: string }, '$value ALLINSIDE $value'],
	])('refuses an unproven membership test on %j in %s', async (kind, assert) => {
		const document = documentOf(
			{ path: 'a', kind, assert },
			{ path: 'b', kind: string },
		);
		expect(await refusal(document)).toContain('ALLINSIDE');
	});
});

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
	it('only escapes slash delimiters outside a character class', async () => {
		const text = await generated(
			documentOf({
				path: 'path',
				kind: string,
				assert: "string::matches($value, '^[/]a/[^/]+$')",
			}),
		);
		expect(text).toContain('Schema.isPattern(/^[/]a\\/[^/]+$/u)');
	});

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

	// The engine runs none of these on a row without `a`, and takes it.
	it.each([
		['$this.a != NONE'],
		['a != NONE'],
		['($this.a = NONE) = ($this.b = NONE)'],
		['fn::has($value)'],
		['!fn::lacks(fn::same($this.a))'],
		['$value OR b'],
		['IF $value { true } ELSE { b != NONE }'],
		['$value NOT IN [NONE]'],
		['type::is_none($value) = false'],
		['$value != NONE AND $value = (SELECT VALUE b FROM ONLY t LIMIT 1)'],
		['$value != NONE OR b = (SELECT VALUE b FROM ONLY t LIMIT 1)'],
		['$value != NONE AND count(->likes->t) > 0'],
	])('refuses %s, which says the same in another way', async (assert) => {
		const document = sleepingField(assert);
		document.functions = [
			fn('fn::has', '$x != NONE'),
			fn('fn::lacks', '$x = NONE'),
			fn('fn::same', '$x'),
		];
		const text = await refusal(document);
		expect(text).toContain('t.a');
		expect(text).toContain('says something about a missing value');
	});

	it.each([
		['$value = NONE OR b != NONE'],
		['fn::lacks($value) OR b != NONE'],
		['b != NONE'],
		['array::len($value[WHERE $this != NONE]) = 1'],
		['array::all($value, |$value| $value != NONE)'],
		['$value = (SELECT VALUE b FROM ONLY t WHERE b != NONE LIMIT 1)'],
	])('takes %s, which does its work whenever a value is there', async (assert) => {
		const document = documentOf(
			{
				path: 'a',
				kind: { kind: 'array', item: string },
				optional: true,
				assert,
			},
			{ path: 'b', kind: string, optional: true },
		);
		document.functions = [fn('fn::lacks', '$x = NONE', 'array')];
		expect(await generated(document)).not.toMatch(/^failed/);
	});

	it('refuses a sleeping rule below a parent that may be missing', async () => {
		const below = (assert: string, optional = true) =>
			documentOf(
				{ path: 'o', kind: { kind: 'object' }, optional },
				{ path: 'o.a', kind: string, assert },
				{ path: 'o.b', kind: string, optional: true },
			);
		for (const [rule, advice] of [
			['$this.o != NONE', 'says something about a missing value'],
			['$before = NONE OR $value = $before', 'compares with `$before`'],
		] as const) {
			expect(await refusal(below(rule))).toContain(advice);
			expect(await generated(below(rule, false))).not.toMatch(/^failed/);
		}
		// Of another field in the same parent.
		expect(await generated(below('$this.o.b != NONE'))).not.toMatch(
			/^failed/,
		);
	});

	it('refuses a rule about a missing value in a named type', async () => {
		const document = documentOf({
			path: 'a',
			kind: { kind: 'named', name: 'm' },
			optional: true,
		});
		document.types = [type('m', string, '$value != NONE')];
		expect(await refusal(document)).toContain(
			'DEFINE TYPE m: the rule `$value != NONE` says something about a missing value',
		);
	});

	it('names each problem of one rule, and an exception excuses one', async () => {
		const document = documentOf({
			path: 'a',
			kind: { kind: 'float' },
			optional: true,
			assert: '$value != NONE OR $value = 1dec',
		});
		const rule = '$value != NONE OR $value = 1dec';
		const named = (...problems: ReadonlyArray<string>) => ({
			exceptions: problems.map((problem) => ({
				field: 't.a',
				rule,
				problem,
				reason: `known ${problem}`,
			})),
		});
		const both = await refusal(document);
		expect(both).toContain('problem: "absence"');
		expect(both).toContain('problem: "grammar"');
		expect(await refusal(document, named('absence'))).toContain(
			'compares a float with a decimal',
		);
		expect(await refusal(document, named('grammar'))).toContain(
			'says something about a missing value',
		);
		const files = await generated(document, named('absence', 'grammar'));
		// The reason of the grammar stays beside the one that was given.
		expect(files).toMatch(
			/reason: "[^"]*compares a float with a decimal[^"]*known grammar/,
		);
		expect(
			await refusal(document, named('absence', 'grammar', 'change')),
		).toContain('names nothing that needs one');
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
				{
					field: 't.a',
					rule: JSON.parse(rule),
					problem: 'grammar',
					reason: 'an old rule',
				},
			],
		});
		expect(files).toContain('named as an exception: an old rule');
	});

	it('leaves to the engine what only it can ask, part by part', () => {
		expect(
			EngineOnly.map(({ table, field, on }) => `${table}.${field} ${on}`),
		).toEqual([
			'loan.closed content',
			'loan.closing.fee create',
			'loan.digest every write',
			'loan.owner every write',
			'loan.revision every write',
			'loan.shelf_code every write',
			'loan.slug create and content',
			'parcel.buyer content',
			// Asked of both writes, once each one holds what the rule reads.
			'parcel.filled create',
			'parcel.grade create and content',
			'parcel.id create',
			'parcel.id every write',
			'parcel.name create and content',
			'parcel.wrap.text create and content',
			'sent.in create and content',
			'sent.note create and content',
			'sent.out create and content',
			'shelf.code create and content',
			'shelf.row create and content',
		]);
		// The other part of the same ASSERT stays in the codec.
		const is = Schema.is(LoanFields.revision);
		expect([is(0), is(1)]).toEqual([false, true]);
	});

	it('splits a rule at its ANDs also when a part reads other rows', async () => {
		const text = await generated(
			documentOf({
				path: 'a',
				kind: string,
				assert: "$value != 'x' AND $value = (SELECT VALUE a FROM ONLY t LIMIT 1) AND count(->likes[WHERE n > 1]->t.a) = 0",
			}),
		);
		expect(text).toContain('Rule.field("a", "$value != \'x\'"');
		expect(text).toContain(
			'rule: "$value = (SELECT VALUE a FROM ONLY t LIMIT 1)", reason: "it runs SELECT, so it reads other rows"',
		);
		expect(text).toContain(
			'rule: "count(->likes[WHERE n > 1]->t.a) = 0", reason: "it follows a relation',
		);
	});

	// `{ … }` prints itself, so a check of its child has no place in it.
	const literal = {
		kind: 'objectLiteral',
		fields: [{ name: 'k', kind: string, optional: false }],
	};
	const short = {
		assert: 'string::len($value) <= 3',
		recognized: [{ type: 'length', target: 'string', max: 3 }],
	};
	it.each<[string, FieldInput, string]>([
		['an object', { path: 'p', kind: literal }, 'p.k'],
		[
			'an optional one',
			{ path: 'p', kind: literal, optional: true },
			'p.k',
		],
		[
			'a list of them',
			{ path: 'p', kind: { kind: 'array', item: literal } },
			'p.*.k',
		],
		[
			'one or NULL',
			{
				path: 'p',
				kind: { kind: 'union', variants: [literal, { kind: 'null' }] },
			},
			'p.k',
		],
	])('keeps the rule of a child of %s', async (_, parent, path) => {
		for (const rule of [short, { assert: "$value != 'abcd'" }]) {
			// The engine lists the elements of a list as a field of their own.
			const elements = path.includes('*')
				? [{ path: 'p.*', kind: literal }]
				: [];
			const text = await generated(
				documentOf(parent, ...elements, {
					path,
					kind: string,
					...rule,
				}),
			);
			const at = JSON.stringify(path.split('.')).replaceAll(',', ', ');
			expect(text).toContain(`SurrealSchema.Rule.row(${at}, `);
		}
	});

	it('does not print a module that lacks a rule of its plan', async () => {
		const document = await Effect.runPromise(
			decodeDocument(
				documentOf(
					{ path: 'p', kind: literal },
					{ path: 'p.k', kind: string, assert: "$value != 'abcd'" },
				),
			),
		);
		const options = { store: 'x' };
		const plan = planDocument(document, options).tables.get('t');
		const [table] = document.tables;
		if (plan === undefined || table === undefined) throw new Error('no t');
		const print = (rules: typeof plan.rules) =>
			printTable({
				table,
				scope: new ModuleScope(new IdRegistry(document, {}), []),
				options,
				plan: { ...plan, rules },
				relations: { in: [], out: [] },
			});
		expect(print(plan.rules)).toContain('Rule.row(["p", "k"]');
		// A plan that gives the rule to a field that is printed by its parent.
		expect(() =>
			print(plan.rules.map((rule) => ({ ...rule, place: 'field' }))),
		).toThrow("t.p.k: $value != 'abcd' is in no codec");
	});

	it('asks of a function what the engine asks of its arguments and result', async () => {
		const called = (
			assert: string,
			functions: ReadonlyArray<ReturnType<typeof fn>>,
			kind: unknown = int,
		) => {
			const document = documentOf({ path: 'a', kind, assert });
			document.functions = [...functions];
			document.types = [type('m', int, '$value > 1')];
			return document;
		};
		const named = { kind: 'named', name: 'm' };
		const small = {
			...fn('fn::small', '$x < 10', 'int'),
			args: [
				{ name: 'x', kind: named, optional: false, omittable: false },
			],
		};
		expect(await refusal(called('fn::small($value)', [small]))).toContain(
			'fn::small takes m as $x, and the type `m` has rules',
		);
		// A value of the very type has passed its rules.
		expect(
			await generated(called('fn::small($value)', [small], named)),
		).not.toMatch(/^failed/);
		const returns = (kind: unknown) => ({
			...fn('fn::it', '$x', 'int'),
			returns: kind,
		});
		expect(
			await refusal(
				called('fn::it($value)', [returns({ kind: 'bool' })]),
			),
		).toContain('fn::it returns bool, and its body gives int');
		expect(
			await refusal(called('fn::it($value) > 0', [returns(named)])),
		).toContain('the type `m` has rules');
		expect(
			await generated(called('fn::it($value) > 0', [returns(int)])),
		).not.toMatch(/^failed/);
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

describe('predicate combinators for complex ASSERT rules', () => {
	it('evaluates Rule.allOf and Rule.anyOf with short-circuit semantics', () => {
		const calls: string[] = [];
		const record = (name: string, out: boolean) => (_value: unknown) => {
			calls.push(name);
			return out;
		};
		expect(
			SurrealSchema.Rule.allOf(
				record('a', true),
				record('b', false),
				record('c', true),
			)({}),
		).toBe(false);
		expect(calls).toEqual(['a', 'b']);
		calls.length = 0;
		expect(
			SurrealSchema.Rule.anyOf(
				record('x', false),
				record('y', true),
				record('z', false),
			)({}),
		).toBe(true);
		expect(calls).toEqual(['x', 'y']);
	});

	it('keeps a compound XOR ASSERT as one check using Rule.anyOf/Rule.allOf', async () => {
		const names = Array.from({ length: 5 }, (_, i) => `a${i}`);
		const others = Array.from({ length: 5 }, (_, i) => `b${i}`);
		const branchA = [
			'$value.kind = NONE',
			...names.map((k) => `$value.${k} != NONE`),
			...others.map((k) => `$value.${k} = NONE`),
		].join(' AND ');
		const branchB = [
			"$value.kind = 'alt'",
			...names.map((k) => `$value.${k} = NONE`),
			...others.map((k) => `$value.${k} != NONE`),
		].join(' AND ');
		const expr = `((${branchA}) OR (${branchB}))`;
		const ast = parseRule(expr);
		expect(decisionCount(ast)).toBeGreaterThan(8);
		expect(splitRule(ast)).toHaveLength(1);

		const fields = [
			{
				path: 'p',
				kind: { kind: 'object' },
				assert: expr,
			},
			{
				path: 'p.kind',
				optional: true,
				kind: { kind: 'string' },
			},
			...names.map((k) => ({
				path: `p.${k}`,
				optional: true,
				kind: { kind: 'string' },
			})),
			...others.map((k) => ({
				path: `p.${k}`,
				optional: true,
				kind: { kind: 'string' },
			})),
		];
		const out = await Effect.runPromise(
			generate(documentOf(...fields), { store: 'comb' }),
		);
		const file = out.files.find((f) => f.path === 't.ts')?.content ?? '';
		expect(file).toContain('SurrealSchema.Rule.anyOf(');
		expect(file).toContain('SurrealSchema.Rule.allOf(');
		expect(file.match(/SurrealSchema\.Rule\.field\("p",/g)).toHaveLength(
			// Once each on T, TCreate, TContent, and TJsonFields.
			4,
		);
		// Every generated arrow predicate stays well under cyclomatic complexity 10.
		for (const match of file.matchAll(/=>\s*([^\n]+)/g)) {
			const body = match[1] ?? '';
			const ops = body.match(/&&|\|\|/g) ?? [];
			expect(ops.length).toBeLessThanOrEqual(8);
		}
	});

	it('orders number fields against ints, floats, Decimals, and non-finite values', async () => {
		const out = await Effect.runPromise(
			generate(
				documentOf({
					path: 'duration',
					kind: { kind: 'number' },
					assert: '$value >= 0 AND $value <= 86400',
				}),
				{ store: 'num' },
			),
		);
		const file = out.files.find((f) => f.path === 't.ts')?.content ?? '';
		expect(file).toContain('SurrealSchema.Rule.ge(value, 0)');
		expect(file).toContain('SurrealSchema.Rule.le(value, 86400)');
		expect(SurrealSchema.Rule.ge(new Decimal('1.5'), 0)).toBe(true);
		expect(SurrealSchema.Rule.ge(new Decimal('-0.1'), 0)).toBe(false);
		expect(SurrealSchema.Rule.le(new Decimal('86400.0'), 86400)).toBe(true);
		expect(SurrealSchema.Rule.le(Number.NaN, 86400)).toBe(false);
		expect(SurrealSchema.Rule.le(Number.POSITIVE_INFINITY, 86400)).toBe(
			false,
		);
		expect(SurrealSchema.Rule.ge(Number.NEGATIVE_INFINITY, 0)).toBe(false);
		expect(SurrealSchema.Rule.gt(Number.NaN, new Decimal('1e100'))).toBe(
			true,
		);
		expect(SurrealSchema.Rule.eq(Number.NaN, Number.NaN)).toBe(true);
		expect(
			SurrealSchema.Rule.gt(
				Number.POSITIVE_INFINITY,
				new Decimal('1e100'),
			),
		).toBe(true);
		expect(
			SurrealSchema.Rule.lt(
				Number.NEGATIVE_INFINITY,
				new Decimal('-1e100'),
			),
		).toBe(true);
	});

	it('translates Unicode \\x{...} and ASCII \\xHH regex escapes while refusing non-ASCII bytes and surrogates', async () => {
		const ws =
			'^[\\x{0009}-\\x{000D}\\x{0020}\\x{00A0}\\x{1680}\\x{2000}-\\x{200A}\\x{2028}\\x{2029}\\x{202F}\\x{205F}\\x{3000}\\x{FEFF}]|[\\x{0009}-\\x{000D}\\x{0020}\\x{00A0}\\x{1680}\\x{2000}-\\x{200A}\\x{2028}\\x{2029}\\x{202F}\\x{205F}\\x{3000}\\x{FEFF}]$';
		const out = await Effect.runPromise(
			generate(
				documentOf({
					path: 'label',
					kind: { kind: 'string' },
					assert: `!string::matches($value, '${ws.replaceAll('\\', '\\\\')}')`,
				}),
				{ store: 'rx' },
			),
		);
		const file = out.files.find((f) => f.path === 't.ts')?.content ?? '';
		expect(file).toContain('\\u{0009}-\\u{000D}');
		expect(file).toContain('\\u{FEFF}');
		expect(portablePattern('\\x20')).toBe('\\x20');
		expect(() => portablePattern('\\xFF')).toThrow(/\\xFF/);
		expect(() => portablePattern('\\x{D800}')).toThrow(/\\x\{D800\}/);
	});
});
