/**
 * The kinds SurrealDB 4.0 adds, without an engine: the codecs of dates and
 * sized numbers, and what the emitter makes of a named type (`DEFINE TYPE`).
 * kinds-engine.test.ts asks the engine about the same store.
 */
import { Effect, Schema } from 'effect';
import * as SurrealSchema from 'effect-surrealkit';
import { DateTime, F32, I8, PlainDate, U8, U64 } from 'surrealdb';
import { describe, expect, it } from 'vitest';

import { formatReport, generate, report } from '../src/emitter/index.js';
import { isDateText } from '../src/internal/date-text.js';
import { kindsPath, readJson } from './documents.js';
import { EngineOnly, LineText, types } from './golden/kinds/index.js';

type AnyCodec = Schema.Codec<unknown, unknown>;
const takes = (schema: Schema.Top, value: unknown): boolean =>
	Schema.is(schema as AnyCodec)(value);
const decode = (schema: Schema.Top, value: unknown): unknown =>
	Schema.decodeUnknownSync(schema as AnyCodec)(value);
const encode = (schema: Schema.Top, value: unknown): unknown =>
	Schema.encodeUnknownSync(schema as AnyCodec)(value);

describe('sized numbers', () => {
	it.each([
		['I8', SurrealSchema.I8, -128, 127],
		['I16', SurrealSchema.I16, -32_768, 32_767],
		['I32', SurrealSchema.I32, -2_147_483_648, 2_147_483_647],
		['U8', SurrealSchema.U8, 0, 255],
		['U16', SurrealSchema.U16, 0, 65_535],
		['U32', SurrealSchema.U32, 0, 4_294_967_295],
	] as const)('%s holds its range', (_, schema, lowest, highest) => {
		for (const value of [lowest, 0, highest])
			expect(takes(schema, value), String(value)).toBe(true);
		for (const value of [lowest - 1, highest + 1, 0.5, Number.NaN, 1n, '1'])
			expect(takes(schema, value), String(value)).toBe(false);
	});

	it('reads the classes of the SDK, and writes what the engine takes', () => {
		expect(decode(SurrealSchema.I8, new I8(-5))).toBe(-5);
		expect(decode(SurrealSchema.U8, new U8(5))).toBe(5);
		expect(encode(SurrealSchema.U8, 5)).toBe(5);
		expect(decode(SurrealSchema.F32, new F32(0.5))).toBe(0.5);
		const largest = 2n ** 64n - 1n;
		expect(decode(SurrealSchema.U64, new U64(largest))).toBe(largest);
		expect(decode(SurrealSchema.U64, 7)).toBe(7n);
		expect(encode(SurrealSchema.U64, largest)).toEqual(new U64(largest));
		expect(takes(SurrealSchema.U64, largest + 1n)).toBe(false);
		expect(takes(SurrealSchema.U64, -1n)).toBe(false);
	});

	it('keeps every digit of a u64 in JSON', () => {
		const { U64FromJson } = SurrealSchema;
		expect(decode(U64FromJson, 7)).toBe(7n);
		expect(encode(U64FromJson, 7n)).toBe(7);
		const largest = 2n ** 64n - 1n;
		expect(encode(U64FromJson, largest)).toBe(String(largest));
		expect(decode(U64FromJson, String(largest))).toBe(largest);
		expect(() => decode(U64FromJson, '18446744073709551616')).toThrow();
		expect(() => decode(U64FromJson, 2 ** 60)).toThrow();
	});

	it('refuses a number that an f32 would round', () => {
		expect(takes(SurrealSchema.F32, 0.1)).toBe(false);
		expect(takes(SurrealSchema.F32, Math.fround(0.1))).toBe(true);
		expect(takes(SurrealSchema.F32, 16_777_217)).toBe(false);
		expect(decode(SurrealSchema.F32FromJson, 0.1)).toBe(Math.fround(0.1));
	});
});

describe('date', () => {
	it('is the PlainDate of the SDK', () => {
		expect(
			takes(SurrealSchema.PlainDate, new PlainDate('2024-02-29')),
		).toBe(true);
		expect(takes(SurrealSchema.PlainDate, '2024-02-29')).toBe(false);
		expect(
			takes(
				SurrealSchema.PlainDate,
				new DateTime('2024-02-29T01:00:00Z'),
			),
		).toBe(false);
	});

	it('is read from the midnight the embedded engine sends', () => {
		const read = (text: string) =>
			String(decode(SurrealSchema.PlainDate, new DateTime(text)));
		expect(read('2024-02-29T00:00:00Z')).toBe('2024-02-29');
		expect(read('1969-12-31T00:00:00Z')).toBe('1969-12-31');
		expect(read('+262142-12-31T23:59:59.999999999Z')).toBe('infinity');
		expect(read('-262143-01-01T00:00:00Z')).toBe('-infinity');
	});

	it.each([
		'2024-02-29',
		'infinity',
		'-0044-03-15',
		'+12020-01-01',
	])('reads %s from JSON and writes it back', (text) => {
		const date = decode(SurrealSchema.PlainDateFromJson, text);
		expect(date).toBeInstanceOf(PlainDate);
		expect(encode(SurrealSchema.PlainDateFromJson, date)).toBe(text);
	});
	it('knows a day as the SDK does', () => {
		const sdk = (text: string) => {
			try {
				return new PlainDate(text).toString() === text;
			} catch {
				return false;
			}
		};
		const years = ['0000', '-0000', '-0001', '-0004', '+2024', '1900'];
		years.push('2000', '2023', '2024', '12024', '+12024', '-12024');
		years.push('+02024', '+262141', '-262141', '+999999', '024');
		const rest = ['02-28', '02-29', '02-30', '04-31', '12-31', '13-01'];
		rest.push('00-10', '01-00', '1-01', '01-32');
		for (const text of years.flatMap((y) => rest.map((r) => `${y}-${r}`)))
			expect(isDateText(text), text).toBe(sdk(text));
	});
	it.each([
		'2023-02-29',
		'2024-2-29',
		'2024-02-29T00:00:00Z',
		'',
	])('refuses "%s" as JSON', (text) => {
		expect(() => decode(SurrealSchema.PlainDateFromJson, text)).toThrow();
	});
});

interface Type {
	name: string;
	kind: unknown;
	optional: boolean;
	default?: string;
	asserts: string[];
}
const edited = (change: (types: Type[]) => void, fields?: string[]) => {
	const document = readJson(kindsPath) as {
		types: Type[];
		tables: Array<{ fields: Array<{ path: string[] }> }>;
	};
	change(document.types);
	if (fields !== undefined)
		for (const table of document.tables)
			table.fields = table.fields.filter(({ path }) =>
				fields.includes(path[0] as string),
			);
	return document;
};
const type = (types: Type[], name: string) =>
	types.find((one) => one.name === name) as Type;
const failure = (document: unknown, options = {}): Promise<string> =>
	Effect.runPromise(
		generate(document, { store: 'kinds', ...options }).pipe(
			Effect.map(() => 'generated'),
			Effect.catch((error) => Effect.succeed(error.message)),
		),
	);

describe('named types', () => {
	it('are schemas with their rules, wherever they stand', () => {
		expect(takes(types.line_text, 'one')).toBe(true);
		expect(takes(types.line_text, '\u3000')).toBe(false);
		expect(takes(types.line_text, 'thirteen long')).toBe(false);
		expect(takes(types.label, { text: 'one', mood: 'calm' })).toBe(true);
		expect(takes(types.label, { text: ' ' })).toBe(false);
		expect(takes(types.hours, [1, 23])).toBe(true);
		expect(takes(types.hours, [1, 24])).toBe(false);
		expect(takes(types.hours, [1, 1])).toBe(false);
	});

	it('have a type of their own, which plain text is not', () => {
		const text: LineText = Schema.decodeUnknownSync(LineText)('one');
		// @ts-expect-error a string that was not checked
		const plain: LineText = 'one';
		expect([text, plain]).toEqual(['one', 'one']);
	});

	it('leave a rule only the engine can ask in EngineOnly', () => {
		expect(EngineOnly).toEqual([
			{
				table: 'DEFINE TYPE',
				field: 'seal',
				rule: '$value = crypto::sha256($value)',
				reason: 'it calls crypto::sha256, which only the engine has',
				on: 'every write',
			},
		]);
	});

	it('are counted in the report', async () => {
		const made = await Effect.runPromise(
			report(readJson(kindsPath), { store: 'kinds' }),
		);
		expect(made.problems).toEqual([]);
		expect(formatReport(made)).toMatch(/named types\s+7/);
	});

	it.each<[string, (types: Type[]) => void, RegExp]>([
		[
			'a DEFAULT',
			(all) => {
				type(all, 'mood').default = "'calm'";
			},
			/DEFINE TYPE mood: the type has a DEFAULT\. Write it at the fields/,
		],
		[
			'NONE',
			(all) => {
				type(all, 'mood').optional = true;
			},
			/DEFINE TYPE mood: the type admits NONE\. Write it without `option/,
		],
		[
			'an inexact kind',
			(all) => {
				type(all, 'mood').kind = { kind: 'any' };
			},
			/DEFINE TYPE mood: `any` is not an exact type/,
		],
		[
			'a rule outside the grammar',
			(all) => {
				type(all, 'mood').asserts = [
					'string::len(<string> $value) / 2 = 1',
				];
			},
			/DEFINE TYPE mood: the rule .* is outside the grammar/,
		],
		[
			'no definition',
			(all) => {
				all.splice(all.indexOf(type(all, 'mood')), 1);
			},
			/type `mood` is used and not defined/,
		],
	])('with %s end the generation', async (_, change, message) => {
		expect(await failure(edited(change))).toMatch(message);
	});

	it('take an exception by the name DEFINE TYPE', async () => {
		const loose = edited((all) => {
			type(all, 'mood').kind = { kind: 'any' };
		});
		const excepted = {
			field: 'DEFINE TYPE mood',
			type: 'any',
			reason: 'not ready',
		};
		expect(await failure(loose, { exceptions: [excepted] })).toBe(
			'generated',
		);
		// And one that names nothing any more is an error.
		expect(
			await failure(readJson(kindsPath), { exceptions: [excepted] }),
		).toMatch(/exception/);
	});

	it('refuse a profile at one field: a type has one schema', async () => {
		expect(
			await failure(readJson(kindsPath), {
				fields: { 'visit.title': { int: 'bigint' } },
			}),
		).toMatch(/field of a named type.*visit\.title/);
	});
});

describe('rules over the new kinds', () => {
	const rule = async (field: string, assert: string) => {
		const document = readJson(kindsPath) as {
			tables: Array<{
				fields: Array<{ path: string[]; assert?: { expr: string } }>;
			}>;
		};
		for (const one of document.tables[0]?.fields ?? [])
			if (one.path.join('.') === field) one.assert = { expr: assert };
		return failure(document);
	};
	it.each([
		['byte', "<string> $value != '7u8'", /the text of a value/],
		['byte', '$value + $this.port < 9', /two sized numbers/],
		['day', "$value > '2020-01-01'", /a date and a value of another kind/],
	])('refuse %s: %s', async (field, assert, message) => {
		expect(await rule(field, assert)).toMatch(message);
	});
	it.each([
		['byte', '$value + 1 < 9'],
		['byte', '$value < $this.count'],
		['day', "$value != <date> '2020-01-01'"],
	])('take %s: %s', async (field, assert) => {
		expect(await rule(field, assert)).toBe('generated');
	});
});
