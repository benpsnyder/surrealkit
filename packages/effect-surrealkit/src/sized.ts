/**
 * The kinds SurrealDB 4.0 adds: the sized numbers and `date`.
 *
 * The SDK reads a sized number as an instance of its class (`I8`, `U64`), and
 * the engine turns a plain number that fits into the field's kind. So rows
 * hold plain numbers of the range of the kind, and a write sends them plain.
 * Only a `u64` needs its class on the way out, for it can be past the range
 * of an `int`.
 */
import { Schema, SchemaGetter, SchemaTransformation } from 'effect';
import {
	DateTime as SdkDateTime,
	Decimal as SdkDecimal,
	PlainDate as SdkPlainDate,
	U64 as SdkU64,
	SizedNumber,
} from 'surrealdb';

import { runtimeCode } from './internal/code.js';
import {
	constrained,
	invalid,
	leaf,
	ok,
	type Parsed,
	wrap,
	wrongType,
} from './internal/declare.js';

const sizedInt = (name: string, minimum: number, maximum: number) =>
	leaf<number, number | SizedNumber>({
		id: `effect-surrealkit/${name}`,
		expected: `an integer from ${minimum} to ${maximum} (SurrealDB ${name.toLowerCase()})`,
		code: runtimeCode(name, 'number'),
		parse: (input): Parsed<number> => {
			const value = input instanceof SizedNumber ? input.value : input;
			if (typeof value !== 'number') return wrongType;
			return Number.isInteger(value) &&
				value >= minimum &&
				value <= maximum
				? ok(value)
				: invalid(
						`${value} is not an integer from ${minimum} to ${maximum} (SurrealDB ${name.toLowerCase()})`,
					);
		},
		arbitrary: (constraint) =>
			Schema.link<number>()(
				constrained(
					Schema.Number.check(
						Schema.isInt(),
						Schema.isBetween({ minimum, maximum }),
					),
					constraint,
				),
				{
					decode: SchemaGetter.transform((n) => n),
					encode: SchemaGetter.transform((n) => n),
				},
			),
	});

/** `i8`: an integer from -128 to 127. */
export const I8 = sizedInt('I8', -128, 127);
/** `i16`: an integer from -32768 to 32767. */
export const I16 = sizedInt('I16', -32_768, 32_767);
/** `i32`: a signed 32-bit integer. */
export const I32 = sizedInt('I32', -2_147_483_648, 2_147_483_647);
/** `u8`: an integer from 0 to 255. */
export const U8 = sizedInt('U8', 0, 255);
/** `u16`: an integer from 0 to 65535. */
export const U16 = sizedInt('U16', 0, 65_535);
/** `u32`: an unsigned 32-bit integer. */
export const U32 = sizedInt('U32', 0, 4_294_967_295);

const UINT64_MAX = 2n ** 64n - 1n;

const u64Range = Schema.BigInt.check(
	Schema.isBetweenBigInt({ minimum: 0n, maximum: UINT64_MAX }),
);

const u64Of = (input: unknown): bigint | undefined => {
	if (typeof input === 'bigint') return input;
	if (typeof input === 'number' && Number.isSafeInteger(input))
		return BigInt(input);
	// Plain CBOR carries one past the range of an int as a decimal.
	if (input instanceof SdkDecimal && /^\d+$/.test(input.toString()))
		return BigInt(input.toString());
	return undefined;
};

const u64Wire = leaf<SdkU64, SdkU64 | number | bigint | SdkDecimal>({
	id: 'effect-surrealkit/U64Wire',
	expected: 'an integer from 0 to 2^64 - 1 (SurrealDB u64)',
	code: runtimeCode('U64', 'bigint'),
	parse: (input) => {
		if (input instanceof SdkU64) return ok(input);
		const value = u64Of(input);
		if (value === undefined) return wrongType;
		return value >= 0n && value <= UINT64_MAX
			? ok(new SdkU64(value))
			: invalid(`${value} is outside the range of a SurrealDB u64`);
	},
});

/** `u64`: a `bigint` from 0 to 2^64 - 1, under either integer profile. */
export const U64 = wrap(
	u64Wire.pipe(
		Schema.decodeTo(
			u64Range,
			SchemaTransformation.transform({
				decode: (wire: SdkU64 | number | bigint | SdkDecimal): bigint =>
					(wire as SdkU64).value,
				encode: (
					value: bigint,
				): SdkU64 | number | bigint | SdkDecimal => new SdkU64(value),
			}) as never,
		),
	) as unknown as Schema.Codec<bigint, SdkU64 | number | bigint | SdkDecimal>,
	{
		id: 'effect-surrealkit/U64',
		expected: 'an integer from 0 to 2^64 - 1 (SurrealDB u64)',
		code: () => runtimeCode('U64', 'bigint'),
	},
);

/** `u64` as JSON: a number, or text past the safe range of one. */
export const U64FromJson = wrap(
	Schema.Union([
		Schema.Number.check(
			Schema.isInt(),
			Schema.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
		),
		Schema.String.check(Schema.isPattern(/^[0-9]+$/)),
	]).pipe(
		Schema.decodeTo(
			u64Range,
			SchemaTransformation.transform({
				decode: (input: number | string) => BigInt(input),
				encode: (value: bigint): number | string =>
					value <= BigInt(Number.MAX_SAFE_INTEGER)
						? Number(value)
						: String(value),
			}),
		),
	),
	{
		id: 'effect-surrealkit/U64FromJson',
		expected: 'an integer from 0 to 2^64 - 1 (JSON number or text)',
		code: () => runtimeCode('U64FromJson', 'bigint'),
	},
);

/**
 * `f32`: a number a 32-bit float holds exactly. The engine rounds any other,
 * and the row would not hold what was written: round it with `Math.fround`.
 */
export const F32 = leaf<number, number | SizedNumber>({
	id: 'effect-surrealkit/F32',
	expected: 'a 32-bit float (SurrealDB f32)',
	code: runtimeCode('F32', 'number'),
	parse: (input) => {
		const value = input instanceof SizedNumber ? input.value : input;
		if (typeof value !== 'number') return wrongType;
		return Object.is(Math.fround(value), value)
			? ok(value)
			: invalid(
					`${value} is not a 32-bit float; round it with Math.fround`,
				);
	},
	equivalence: Object.is,
	arbitrary: () =>
		Schema.link<number>()(Schema.Number, {
			decode: SchemaGetter.transform((n) => Math.fround(n)),
			encode: SchemaGetter.transform((n) => n),
		}),
});

/** `f32` as JSON: the number SurrealDB prints, read as the float it names. */
export const F32FromJson = wrap(
	Schema.Finite.pipe(
		Schema.decodeTo(
			Schema.Number,
			SchemaTransformation.transform({
				decode: (value: number) => Math.fround(value),
				encode: (value: number) => value,
			}),
		),
	),
	{
		id: 'effect-surrealkit/F32FromJson',
		expected: 'a 32-bit float (JSON number)',
		code: () => runtimeCode('F32FromJson', 'number'),
	},
);

/** What an engine without the CBOR of 4.0 sends for the two infinities. */
const LAST = new SdkDateTime('+262142-12-31T23:59:59.999999999Z').nanoseconds;
const FIRST = new SdkDateTime('-262143-01-01T00:00:00Z').nanoseconds;
const DAY = 86_400_000_000_000n;

/** The day a datetime stands for: the embedded engine sends a date as one. */
const dayOf = (input: SdkDateTime): SdkPlainDate | undefined => {
	const { nanoseconds } = input;
	if (nanoseconds === LAST) return new SdkPlainDate('infinity');
	if (nanoseconds === FIRST) return new SdkPlainDate('-infinity');
	return nanoseconds % DAY === 0n
		? new SdkPlainDate(Number(nanoseconds / DAY))
		: undefined;
};

/**
 * `date`: the SDK `PlainDate`, a day of the calendar without a time or a
 * zone. `infinity` and `-infinity` are dates too. The embedded engine
 * (`@surrealdb/node`) sends a date as the datetime of its midnight, which is
 * read as the day it is.
 */
export const PlainDate = leaf<SdkPlainDate, SdkPlainDate | SdkDateTime>({
	id: 'effect-surrealkit/PlainDate',
	expected: 'a SurrealDB PlainDate',
	code: runtimeCode('PlainDate', 'Surreal.PlainDate'),
	parse: (input) => {
		if (input instanceof SdkPlainDate) return ok(input);
		const day = input instanceof SdkDateTime ? dayOf(input) : undefined;
		return day === undefined ? wrongType : ok(day);
	},
	equivalence: (self, that) => self.equals(that),
	arbitrary: () =>
		Schema.link<SdkPlainDate>()(
			Schema.Number.check(
				Schema.isInt(),
				Schema.isBetween({ minimum: -719_162, maximum: 2_932_896 }),
			),
			{
				decode: SchemaGetter.transform(
					(days) => new SdkPlainDate(days),
				),
				encode: SchemaGetter.transform((date) => date.days),
			},
		),
});

const DATE_TEXT =
	/^(?:[+-][0-9]{5,}|-?[0-9]{4})-[0-9]{2}-[0-9]{2}$|^-?infinity$/;

/** Whether a text is a day as the engine prints it, and one the calendar has. */
export const isDateText = (text: string): boolean => {
	if (!DATE_TEXT.test(text)) return false;
	try {
		return new SdkPlainDate(text).toString() === text;
	} catch {
		return false;
	}
};

/** `date` as its text, `YYYY-MM-DD`. */
export const PlainDateFromJson = wrap(
	Schema.String.check(
		Schema.makeFilter<string>(
			(text) => isDateText(text) || 'not a day, as YYYY-MM-DD',
		),
	).pipe(
		Schema.decodeTo(
			Schema.toType(PlainDate),
			SchemaTransformation.transform({
				decode: (text: string) => new SdkPlainDate(text),
				encode: (date: SdkPlainDate) => date.toString(),
			}),
		),
	),
	{
		id: 'effect-surrealkit/PlainDateFromJson',
		expected: 'a day, as YYYY-MM-DD',
		code: () => runtimeCode('PlainDateFromJson', 'Surreal.PlainDate'),
	},
);
