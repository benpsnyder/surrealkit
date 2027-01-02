/**
 * What generated rule checks are made of: the few operations of SurrealQL an
 * ASSERT may use that a codec can repeat with the engine's own answer, and
 * the two filters that hang such a rule on a schema.
 *
 * Every operation is written to the behaviour of SurrealDB 4.0.2. One that
 * the engine answers with an error (`string::len(NONE)`) throws here; an
 * ASSERT that errors refuses the write, so a filter whose rule throws refuses
 * the value.
 */
import { Schema } from 'effect';
import {
	Decimal,
	RecordId,
	DateTime as SdkDateTime,
	Duration as SdkDuration,
	PlainDate as SdkPlainDate,
	Uuid,
} from 'surrealdb';

import { INT64_MAX, INT64_MIN } from './int.js';

/** The annotation a rule's filter carries, read by the comparing test. */
export const RuleNoteId = 'effect-surrealkit/rule';

/** Which rule a filter asks. */
export interface RuleNote {
	/** The field the ASSERT stands at: `closing.balance`, `lines.*.units`. */
	readonly field: string;
	/** The rule, as SurrealQL. */
	readonly text: string;
	/** Whether it reads only the value, or other fields of the row too. */
	readonly scope: 'field' | 'row';
}

/** One entry of a generated `EngineOnly` list. */
export interface EngineOnlyRule {
	readonly table: string;
	readonly field: string;
	/** The rule, as SurrealQL. */
	readonly rule: string;
	readonly reason: string;
	/** The writes whose codec does not ask it; but for `every write`, that of a stored row does. */
	readonly on: 'every write' | 'create' | 'content' | 'create and content';
}

/** Outside the operations the engine defines: the engine errors here. */
class RuleError extends Error {}

const wrong = (what: string): never => {
	throw new RuleError(what);
};

type Holds = (value: unknown, row: unknown) => boolean;

const asks = (holds: Holds, value: unknown, row: unknown): boolean => {
	try {
		return holds(value, row);
	} catch (error) {
		if (error instanceof RuleError) return false;
		throw error;
	}
};

const annotated = (note: RuleNote) =>
	({ [RuleNoteId]: note }) as unknown as Schema.Annotations.Filter;

/** A rule over one value, as a check of that value's schema. */
export const field = (
	path: string,
	text: string,
	holds: (value: unknown) => boolean,
) =>
	Schema.makeFilter<unknown>(
		(value) => asks(holds, value, undefined) || `must conform to: ${text}`,
		annotated({ field: path, text, scope: 'field' }),
	);

interface Found {
	readonly at: ReadonlyArray<PropertyKey>;
	readonly value: unknown;
}

/** The values a field path reaches in a row, `*` being every element. */
const reach = (row: unknown, path: ReadonlyArray<string>): Found[] => {
	let found: Found[] = [{ at: [], value: row }];
	for (const key of path) {
		found = found.flatMap(({ at, value }): Found[] => {
			if (key === '*') {
				// As a field without a value, a missing element is not asked.
				return Array.isArray(value) || value instanceof Set
					? [...value].flatMap((item, i) =>
							item === undefined
								? []
								: [{ at: [...at, i], value: item }],
						)
					: [];
			}
			const next = get(value, key);
			return next === undefined || Array.isArray(value)
				? []
				: [{ at: [...at, key], value: next }];
		});
	}
	return found;
};

/** Whether what holds a field is there, and the field is not. */
const isLeftOut = (row: unknown, path: ReadonlyArray<string>): boolean =>
	reach(row, path.slice(0, -1)).some(
		({ value }) =>
			get(value, path[path.length - 1] as string) === undefined,
	);

/**
 * A rule that reads more than its own field, as a check of the whole row. It
 * is asked for every value its field has in the row; a field without a value
 * is not asked, as in the engine. `supplied` names the fields the engine
 * gives a value when a write leaves them out: a write without one of them
 * cannot be judged before the engine has filled it in, so it is not.
 */
export const row = (
	path: ReadonlyArray<string>,
	text: string,
	holds: Holds,
	supplied: ReadonlyArray<ReadonlyArray<string>> = [],
) =>
	Schema.makeFilter<unknown>(
		(input) => {
			if (supplied.some((read) => isLeftOut(input, read))) return true;
			for (const { at, value } of reach(input, path)) {
				if (!asks(holds, value, input))
					return { path: at, issue: `must conform to: ${text}` };
			}
			return true;
		},
		annotated({ field: path.join('.'), text, scope: 'row' }),
	);

const isNumber = (value: unknown): value is number | bigint | Decimal =>
	typeof value === 'number' ||
	typeof value === 'bigint' ||
	value instanceof Decimal;

/** The order of the kinds: NONE < NULL < bool < number < string < … */
const rank = (value: unknown): number => {
	if (value === undefined) return 0;
	if (value === null) return 1;
	if (typeof value === 'boolean') return 2;
	if (isNumber(value)) return 3;
	if (typeof value === 'string') return 4;
	if (value instanceof SdkDuration) return 5;
	if (value instanceof SdkDateTime) return 6;
	if (value instanceof Uuid) return 7;
	if (Array.isArray(value)) return 8;
	if (value instanceof RecordId) return 10;
	return isPlain(value) ? 9 : 11;
};

const isPlain = (
	value: unknown,
): value is Readonly<Record<string, unknown>> => {
	if (typeof value !== 'object' || value === null) return false;
	const prototype = Object.getPrototypeOf(value);
	return prototype === null || prototype === Object.prototype;
};

/** By code point, as the engine compares UTF-8; `<` compares UTF-16 units. */
const compareText = (a: string, b: string): number => {
	let i = 0;
	while (i < a.length && i < b.length) {
		const [x, y] = [a.codePointAt(i) ?? 0, b.codePointAt(i) ?? 0];
		if (x !== y) return x - y;
		i += x > 0xffff ? 2 : 1;
	}
	return a.length - b.length;
};

const toDecimal = (value: number | bigint | Decimal): Decimal =>
	value instanceof Decimal ? value : new Decimal(String(value));

const compareNumber = (
	a: number | bigint | Decimal,
	b: number | bigint | Decimal,
): number => {
	// NaN equals itself and is the greatest number; infinities order outside every finite Decimal.
	const [x, y] = [
		typeof a === 'number' && Number.isNaN(a),
		typeof b === 'number' && Number.isNaN(b),
	];
	if (x || y) return Number(x) - Number(y);
	if (typeof a === 'number' && !Number.isFinite(a))
		return typeof b === 'number' && a === b ? 0 : a > 0 ? 1 : -1;
	if (typeof b === 'number' && !Number.isFinite(b)) return b > 0 ? -1 : 1;
	if (a instanceof Decimal || b instanceof Decimal)
		return toDecimal(a).compare(toDecimal(b));
	return a < b ? -1 : a > b ? 1 : 0;
};

const definedKeys = (value: Readonly<Record<string, unknown>>): string[] =>
	Object.keys(value)
		.filter((key) => value[key] !== undefined)
		.sort(compareText);

const compareList = (
	a: ReadonlyArray<unknown>,
	b: ReadonlyArray<unknown>,
): number => {
	for (let i = 0; i < a.length && i < b.length; i++) {
		const order = compare(a[i], b[i]);
		if (order !== 0) return order;
	}
	return a.length - b.length;
};

const compare = (a: unknown, b: unknown): number => {
	const order = rank(a) - rank(b);
	if (order !== 0) return order;
	if (isNumber(a) && isNumber(b)) return compareNumber(a, b);
	if (typeof a === 'string' && typeof b === 'string')
		return compareText(a, b);
	if (typeof a === 'boolean') return Number(a) - Number(b);
	if (a instanceof SdkDuration) return a.compare(b as SdkDuration);
	if (a instanceof SdkDateTime) return a.compare(b as SdkDateTime);
	if (a instanceof SdkPlainDate && b instanceof SdkPlainDate)
		return a.days - b.days;
	if (a instanceof Uuid) return compareText(String(a), String(b));
	if (Array.isArray(a)) return compareList(a, b as unknown[]);
	if (a instanceof RecordId) {
		const other = b as RecordId;
		const tables = compareText(String(a.table), String(other.table));
		return tables === 0 ? compare(a.id, other.id) : tables;
	}
	if (isPlain(a) && isPlain(b)) {
		const [x, y] = [definedKeys(a), definedKeys(b)];
		for (let i = 0; i < x.length && i < y.length; i++) {
			const [left, right] = [x[i] as string, y[i] as string];
			const keys = compareText(left, right);
			if (keys !== 0) return keys;
			const values = compare(a[left], b[right]);
			if (values !== 0) return values;
		}
		return x.length - y.length;
	}
	// NONE and NULL are equal to themselves. The generator prints no
	// comparison of any other kind.
	return a === b ? 0 : wrong('a value without an order');
};

export const eq = (a: unknown, b: unknown): boolean =>
	rank(a) === rank(b) && compare(a, b) === 0;
export const ne = (a: unknown, b: unknown): boolean => !eq(a, b);
export const lt = (a: unknown, b: unknown): boolean => compare(a, b) < 0;
export const le = (a: unknown, b: unknown): boolean => compare(a, b) <= 0;
export const gt = (a: unknown, b: unknown): boolean => compare(a, b) > 0;
export const ge = (a: unknown, b: unknown): boolean => compare(a, b) >= 0;

/** `a INSIDE b`: an element of an array, or a part of a string. */
export const inside = (a: unknown, b: unknown): boolean => {
	if (Array.isArray(b)) return b.some((item) => eq(a, item));
	return typeof a === 'string' && typeof b === 'string' && b.includes(a);
};
export const outside = (a: unknown, b: unknown): boolean => !inside(a, b);

/** Whether SurrealQL takes a value as true. */
export const truthy = (value: unknown): boolean => {
	if (value === undefined || value === null || value === false) return false;
	if (isNumber(value)) return compareNumber(value, 0) !== 0;
	if (value instanceof SdkDuration)
		return value.compare(new SdkDuration('0ns')) !== 0;
	if (typeof value === 'string' || Array.isArray(value))
		return value.length > 0;
	return !isPlain(value) || definedKeys(value).length > 0;
};

/** `a AND b`, `a OR b` and `a ?? b` give an operand, not a boolean. */
export const and = (a: unknown, b: () => unknown): unknown =>
	truthy(a) ? b() : a;
export const or = (a: unknown, b: () => unknown): unknown =>
	truthy(a) ? a : b();

/** `x.key`: of an array, the key of every element. */
export const get = (value: unknown, key: string): unknown => {
	if (Array.isArray(value)) return value.map((item) => get(item, key));
	return isPlain(value) && Object.hasOwn(value, key) ? value[key] : undefined;
};

/** `x[n]`. */
export const at = (value: unknown, index: number): unknown =>
	Array.isArray(value) ? value[index] : undefined;

/** `x[WHERE condition]`. */
export const where = (
	value: unknown,
	keep: (item: unknown) => boolean,
): unknown => (Array.isArray(value) ? value.filter(keep) : undefined);

const string = (value: unknown): string =>
	typeof value === 'string' ? value : wrong('not a string');
const array = (value: unknown): ReadonlyArray<unknown> =>
	Array.isArray(value) ? value : wrong('not an array');

/** `string::len`: code points, not UTF-16 units. */
export const len = (value: unknown): number => {
	let count = 0;
	for (const _ of string(value)) count++;
	return count;
};

/** Unicode White_Space. `trim` of JavaScript also takes U+FEFF, and leaves U+0085. */
const SPACE =
	'[\\t-\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const LEADING = new RegExp(`^${SPACE}+`, 'u');
const IS_SPACE = new RegExp(SPACE, 'u');

/** `string::trim`. */
export const trim = (value: unknown): string => {
	const text = string(value).replace(LEADING, '');
	// From the end by hand: a trailing pattern is retried at every space.
	let end = text.length;
	while (end > 0 && IS_SPACE.test(text[end - 1] as string)) end--;
	return text.slice(0, end);
};

/** `string::matches`, with a pattern the generator found portable. */
export const matches = (value: unknown, pattern: RegExp): boolean =>
	pattern.test(string(value));
/** `x = /pattern/`: false for anything but a string. */
export const like = (value: unknown, pattern: RegExp): boolean =>
	typeof value === 'string' && pattern.test(value);
export const contains = (value: unknown, part: unknown): boolean =>
	string(value).includes(string(part));
export const startsWith = (value: unknown, part: unknown): boolean =>
	string(value).startsWith(string(part));
export const endsWith = (value: unknown, part: unknown): boolean =>
	string(value).endsWith(string(part));

/** `<string> x`, for the kinds whose text the generator admits. */
export const text = (value: unknown): string => {
	if (value === undefined) return 'NONE';
	if (value === null) return 'NULL';
	return typeof value === 'object' && !(value instanceof Uuid)
		? wrong('no text')
		: String(value);
};
/** `string::concat`. */
export const concat = (...parts: ReadonlyArray<unknown>): string =>
	parts.map(text).join('');

/** `array::len`. */
export const count = (value: unknown): number => array(value).length;
/** `array::distinct`. */
export const distinct = (value: unknown): ReadonlyArray<unknown> => {
	const kept: unknown[] = [];
	for (const item of array(value))
		if (!kept.some((other) => eq(item, other))) kept.push(item);
	return kept;
};
/** `array::all` and `array::any`. */
export const all = (
	value: unknown,
	holds: (item: unknown) => boolean,
): boolean => array(value).every((item) => holds(item));
export const any = (
	value: unknown,
	holds: (item: unknown) => boolean,
): boolean => array(value).some((item) => holds(item));

type FieldPredicate = (value: unknown) => boolean;
type RowPredicate = (value: unknown, row: unknown) => boolean;

/** Evaluates every predicate in order with short-circuit AND semantics. */
export function allOf(
	...predicates: ReadonlyArray<FieldPredicate>
): FieldPredicate;
export function allOf(...predicates: ReadonlyArray<RowPredicate>): RowPredicate;
export function allOf(
	...predicates: ReadonlyArray<RowPredicate>
): RowPredicate {
	return (value, row) => {
		for (const predicate of predicates) {
			if (!predicate(value, row)) return false;
		}
		return true;
	};
}

/** Evaluates predicates in order with short-circuit OR semantics. */
export function anyOf(
	...predicates: ReadonlyArray<FieldPredicate>
): FieldPredicate;
export function anyOf(...predicates: ReadonlyArray<RowPredicate>): RowPredicate;
export function anyOf(
	...predicates: ReadonlyArray<RowPredicate>
): RowPredicate {
	return (value, row) => {
		for (const predicate of predicates) {
			if (predicate(value, row)) return true;
		}
		return false;
	};
}

const integer = (value: unknown): bigint =>
	typeof value === 'bigint'
		? value
		: typeof value === 'number' && Number.isInteger(value)
			? BigInt(value)
			: wrong('not an int');
/** A 64-bit int: the engine errors where a result leaves the range. */
const int = (value: bigint): bigint =>
	value < INT64_MIN || value > INT64_MAX ? wrong('int overflow') : value;

/** `+`, `-` and `*` of ints, exact in both integer profiles. */
export const add = (a: unknown, b: unknown): bigint =>
	int(integer(a) + integer(b));
export const sub = (a: unknown, b: unknown): bigint =>
	int(integer(a) - integer(b));
export const mul = (a: unknown, b: unknown): bigint =>
	int(integer(a) * integer(b));
/** `math::sum` of ints. */
export const sum = (value: unknown): bigint =>
	array(value).reduce<bigint>((total, item) => add(total, item), 0n);

/** `record::id`: the key of a record id. */
export const key = (value: unknown): unknown =>
	value instanceof RecordId ? value.id : wrong('not a record id');

const DAY = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** `YYYY-MM-DD` of a day that exists: a pattern AND `string::is_datetime`. */
export const isDay = (value: unknown): boolean => {
	const found = DAY.exec(string(value));
	if (found === null) return false;
	const [year, month, day] = [
		Number(found[1]),
		Number(found[2]),
		Number(found[3]),
	];
	const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
	const days = month === 2 && leap ? 29 : (DAYS[month - 1] ?? 0);
	return day >= 1 && day <= days;
};

/** Literals of the kinds JavaScript has none for. */
export const decimal = (value: string): Decimal => new Decimal(value);
export const duration = (value: string): SdkDuration => new SdkDuration(value);
export const date = (value: string): SdkPlainDate => new SdkPlainDate(value);
export const datetime = (value: string): SdkDateTime => new SdkDateTime(value);
export const uuid = (value: string): Uuid => new Uuid(value);
