/**
 * How exact the codecs of a schema document are: its fields and their types,
 * who asks each rule, and the exceptions. It reports what stops a generation
 * too, so a schema that is not ready can be measured.
 */
import { Effect } from 'effect';

import { type DocumentError, decodeDocument } from './document.js';
import {
	decodeOptions,
	type EmitterOptions,
	type OptionsError,
} from './options.js';
import {
	type InexactField,
	type PlannedRule,
	type Problem,
	planDocument,
	type UsedException,
	unaskedOf,
} from './rules.js';

export interface RuleCounts {
	/** ASSERT clauses. */
	readonly asserts: number;
	/** Every part of the ASSERT is in the codec of a stored row. */
	readonly whole: number;
	/** Some of its parts are, and the engine alone asks the others. */
	readonly partly: number;
	/** Only the engine asks it. */
	readonly engineOnly: number;
	/** The parts of all ASSERTs that a codec asks, by where it does. */
	readonly field: number;
	readonly row: number;
	/** The parts only the engine asks. */
	readonly engine: number;
	/** The parts a codec asks, and that of a CREATE or a CONTENT does not, or not always. */
	readonly notOnCreate: number;
	readonly notOnContent: number;
}

export interface StoreReport {
	readonly store: string;
	readonly tables: number;
	/** Named types (`DEFINE TYPE`). Their kinds and rules are counted below. */
	readonly types: number;
	/** SCHEMALESS tables: they take fields that no type describes. */
	readonly open: ReadonlyArray<string>;
	readonly fields: number;
	readonly exact: number;
	readonly inexact: ReadonlyArray<InexactField>;
	readonly rules: RuleCounts;
	readonly engineOnly: ReadonlyArray<PlannedRule>;
	/** The rules a codec asks, and not of every write. */
	readonly unasked: ReadonlyArray<PlannedRule>;
	/** The exceptions the options name, and that apply. */
	readonly exceptions: ReadonlyArray<UsedException>;
	/** What stops a generation with these options. */
	readonly problems: ReadonlyArray<Problem>;
}

/** Reports on a schema document (parsed JSON) under emitter options. */
export const report = (
	document: unknown,
	options: unknown,
): Effect.Effect<StoreReport, DocumentError | OptionsError> =>
	Effect.gen(function* () {
		const decoded = yield* decodeDocument(document);
		const settings: EmitterOptions = yield* decodeOptions(options);
		const plan = planDocument(decoded, settings);
		const tables = decoded.tables.filter((t) => t.view === undefined);
		const plans = [...plan.types.values(), ...plan.tables.values()];
		const rules = plans.flatMap((table) => table.rules);
		const inexact = plans.flatMap((table) => table.inexact);
		const fields = tables.reduce(
			(total, table) =>
				total +
				table.fields.length +
				(table.idKey === undefined ? 0 : 1),
			plan.types.size,
		);

		const asserts = new Map<string, PlannedRule[]>();
		for (const rule of rules) {
			const key = [rule.table, ...rule.path].join('\0');
			asserts.set(key, [...(asserts.get(key) ?? []), rule]);
		}
		const kept = [...asserts.values()].map(
			(parts) => [parts.filter(asked).length, parts.length] as const,
		);
		const count = (test: (rule: PlannedRule) => boolean) =>
			rules.filter(test).length;
		return {
			store: settings.store,
			tables: tables.length,
			types: plan.types.size,
			open: tables.filter((t) => !t.schemafull).map((t) => t.name),
			fields,
			exact: fields - inexact.length,
			inexact,
			rules: {
				asserts: kept.length,
				whole: kept.filter(([some, all]) => some === all).length,
				partly: kept.filter(([some, all]) => some > 0 && some < all)
					.length,
				engineOnly: kept.filter(([some]) => some === 0).length,
				field: count((rule) => rule.place === 'field'),
				row: count((rule) => rule.place === 'row'),
				engine: count((rule) => rule.place === 'engine'),
				notOnCreate: count(
					(rule) => rule.unasked?.create !== undefined,
				),
				notOnContent: count(
					(rule) => rule.unasked?.content !== undefined,
				),
			},
			engineOnly: rules.filter((rule) => rule.place === 'engine'),
			unasked: rules.filter((rule) => rule.unasked !== undefined),
			exceptions: plan.exceptions,
			problems: plan.problems,
		};
	});

const asked = (rule: PlannedRule): boolean => rule.place !== 'engine';

/** A report as text. */
export const formatReport = (store: StoreReport): string => {
	const { rules } = store;
	const list = (title: string, lines: ReadonlyArray<string>): string[] =>
		lines.length === 0
			? []
			: [
					'',
					`${title} (${lines.length}):`,
					...lines.map((l) => `  ${l}`),
				];
	const at = (table: string, path: ReadonlyArray<string>) =>
		`${table}.${path.join('.')}`;
	return `${[
		`store ${store.store}`,
		`  tables       ${store.tables}`,
		...(store.types > 0 ? [`  named types  ${store.types}`] : []),
		`  fields       ${store.fields}${store.types > 0 ? ' with the types' : ''}, ${store.exact} with an exact type`,
		`  rules        ${rules.asserts}: ${rules.whole} in the codec, ${rules.partly} partly, ${rules.engineOnly} engine-only`,
		`  their parts  ${rules.field} asked of a field, ${rules.row} of a row, ${rules.engine} engine-only`,
		`  left to the engine in a write: ${rules.notOnCreate} at CREATE, ${rules.notOnContent} at CONTENT`,
		`  exceptions   ${store.exceptions.length}`,
		...list('tables that take fields without a type', store.open),
		...list(
			'fields without an exact type',
			store.inexact.map(
				(field) =>
					`${at(field.table, field.path)}: ${field.type}: ${field.advice}`,
			),
		),
		...list(
			'only the engine asks',
			store.engineOnly.map(
				(rule) =>
					`${at(rule.table, rule.path)}: ${rule.text}: ${rule.reason}`,
			),
		),
		...list(
			'exceptions',
			store.exceptions.map(
				(used) =>
					`${used.field}: ${used.what}${used.problem === undefined ? '' : ` (${used.problem})`}: ${used.reason}`,
			),
		),
		...list(
			'asked of a stored row, and not of every write',
			store.unasked.flatMap((rule) =>
				unaskedOf(rule).map(
					({ reason, on }) =>
						`${at(rule.table, rule.path)}: ${rule.text}: on ${on}: ${reason}`,
				),
			),
		),
		...list(
			'stops the generation',
			store.problems.map(({ message }) => message),
		),
	].join('\n')}\n`;
};
