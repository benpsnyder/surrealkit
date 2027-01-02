/**
 * Where every rule and every field type of a schema document goes.
 *
 * A rule is asked by the codec, or it is named in `EngineOnly` with the
 * reason why only the engine can ask it. A field has an exact type. Whatever
 * is neither is a problem, and generation stops with its name and what to
 * write instead, unless the options name it as an exception. Nothing is left
 * out in silence, and an exception that no longer applies is a problem too.
 */
import { compare, IdRegistry, ModuleScope, profileFor } from './context.js';
import {
	expandKind,
	type Field,
	type Kind,
	keyAlias,
	keyParts,
	kindText,
	namedIn,
	type Refinement,
	type SchemaDocument,
	type SurrealFunction,
	type Table,
	type TypeDef,
	typesOf,
} from './document.js';
import { numberCheck, refinementApplies } from './kinds.js';
import type { EmitterOptions } from './options.js';
import {
	type Ast,
	type CompiledRule,
	compileRule,
	leaves,
	looksAtAbsence,
	Outside,
	parseRule,
	portablePattern,
	type Read,
	type RuleScope,
	ruleText,
	type Sleep,
	sleeping,
	splitRule,
	unguarded,
} from './rule.js';
import {
	type FieldNode,
	infoOf,
	isEndpoint,
	marksIn,
	namedChildren,
	nodesOn,
	TablePrinter,
} from './tables.js';

type Write = 'create' | 'content';

/** One part of an ASSERT, and who asks it. */
export interface PlannedRule {
	readonly table: string;
	readonly path: ReadonlyArray<string>;
	/** The part as SurrealQL; the whole ASSERT when it was not split. */
	readonly text: string;
	/** `field`: a check of the field. `row`: of the row. `engine`: neither. */
	readonly place: 'field' | 'row' | 'engine';
	/** The checks to print on the field; a known refinement prints its own. */
	readonly check?: string;
	/** The JavaScript of a `row` rule, over `value` and `row`. */
	readonly code?: string;
	/** Predicate combinator expression when branching exceeds the inline limit. */
	readonly predicate?: string;
	/** The write codecs that ask a `row` rule, with what the engine supplies. */
	readonly writes: Readonly<
		Partial<
			Record<'create' | 'content', ReadonlyArray<ReadonlyArray<string>>>
		>
	>;
	/** Every field a `row` rule reads is always there for a reader. */
	readonly visible: boolean;
	/** Why no codec asks it. */
	readonly reason?: string;
	/** Why the codec of a write does not ask it, or not always. */
	readonly unasked?: Readonly<Partial<Record<Write, string>>>;
	/**
	 * The check of a `field` rule is that of the stored value: the engine
	 * computes the value of a write before it asks.
	 */
	readonly stored?: true;
	readonly ast?: Ast;
	/** Every field a rule of a codec reads. */
	readonly reads?: ReadonlyArray<Read>;
}

/** A field without an exact type. */
export interface InexactField {
	readonly table: string;
	readonly path: ReadonlyArray<string>;
	/** The type as the schema has it, as an exception names it. */
	readonly type: string;
	readonly advice: string;
}

export interface TablePlan {
	/** The row as a kind, with what the declared children say. */
	readonly row?: Kind;
	readonly rules: ReadonlyArray<PlannedRule>;
	readonly inexact: ReadonlyArray<InexactField>;
}

/** A named type (`DEFINE TYPE`): its rules hold wherever it stands. */
export interface TypePlan {
	/** Its kind without named types. */
	readonly value: Kind;
	/** The checks to print on its schema. */
	readonly checks: ReadonlyArray<string>;
	/** Its rules, at the table {@link TYPE_TABLE} and the path of its name. */
	readonly rules: ReadonlyArray<PlannedRule>;
	readonly inexact: ReadonlyArray<InexactField>;
}

/** What stands for the table of a type's rule in `EngineOnly` and a report. */
export const TYPE_TABLE = 'DEFINE TYPE';

export interface UsedException {
	readonly field: string;
	readonly what: string;
	/** What a rule is excused of. */
	readonly problem?: RuleProblem;
	readonly reason: string;
}

/** Why a rule stops the generation: it sleeps, or the codec cannot ask it. */
export type RuleProblem = Sleep | 'grammar';

export interface DocumentPlan {
	/** Every named type, each after the types it uses. */
	readonly types: ReadonlyMap<string, TypePlan>;
	readonly tables: ReadonlyMap<string, TablePlan>;
	readonly exceptions: ReadonlyArray<UsedException>;
	/** What stops the generation. */
	readonly problems: ReadonlyArray<Problem>;
}

/** What stops the generation, with what to write instead. */
export interface Problem {
	readonly message: string;
	/** The exception that would let it through; a stale one has none. */
	readonly exception?:
		| { readonly field: string; readonly type: string }
		| {
				readonly field: string;
				readonly rule: string;
				readonly problem: RuleProblem;
		  };
}

const objectOf = (children: ReadonlyArray<FieldNode>): Kind => ({
	kind: 'objectLiteral',
	fields: children.map((child) => {
		const info = infoOf(child);
		return {
			name: child.key,
			kind: kindOf(child),
			optional: info.optional,
		};
	}),
});

/** The kind of a field with what its declared children say about it. */
const kindOf = (node: FieldNode): Kind => {
	const info = infoOf(node);
	const children = namedChildren(node);
	if (node.field === undefined || info.untypedParent)
		return objectOf(children);
	const element = node.children.get('*');
	const fill = (kind: Kind): Kind => {
		switch (kind.kind) {
			case 'object':
				return children.length > 0 && !info.flexible
					? objectOf(children)
					: kind;
			case 'array':
			case 'set':
				return element !== undefined &&
					(kind.item.kind === 'any' || element.children.size > 0)
					? { ...kind, item: elementKind(element) }
					: kind;
			case 'union':
				return { ...kind, variants: kind.variants.map(fill) };
			case 'option':
				return { ...kind, item: fill(kind.item) };
			default:
				return kind;
		}
	};
	return fill(info.kind ?? { kind: 'any' });
};

/** The kind of an element from its own field, which may let it be missing. */
const elementKind = (element: FieldNode): Kind =>
	infoOf(element).optional
		? { kind: 'option', item: kindOf(element) }
		: kindOf(element);

const rowKind = (table: Table, printer: TablePrinter): Kind => {
	const relation = table.type.kind === 'relation' ? table.type : undefined;
	const record = (tables: ReadonlyArray<string>): Kind => ({
		kind: 'record',
		tables,
	});
	const own = [
		{ name: 'id', kind: record([table.name]), optional: false },
		...(keyParts(table) ?? []).map(({ name, kind }) => ({
			name,
			kind,
			optional: false,
		})),
		...(relation === undefined
			? []
			: [
					{ name: 'in', kind: record(relation.in), optional: false },
					{
						name: 'out',
						kind: record(relation.out),
						optional: false,
					},
				]),
	];
	const fields = objectOf(printer.topLevel());
	return {
		kind: 'objectLiteral',
		fields: [
			...own,
			...(fields.kind === 'objectLiteral' ? fields.fields : []),
		],
	};
};

// ---------------------------------------------------------------------------
// Exact types
// ---------------------------------------------------------------------------

/** The part of a kind that is not exact, and what to write instead. */
const looseKind = (
	kind: Kind,
	node: FieldNode | undefined,
): readonly [string, string] | undefined => {
	switch (kind.kind) {
		case 'any':
			return ['any', 'write the kind it holds'];
		case 'unknown':
			return [
				kind.source,
				'the generator does not know this kind; write one it knows',
			];
		case 'object':
			if (node !== undefined && infoOf(node).flexible)
				return [
					'object FLEXIBLE',
					'leave FLEXIBLE out and declare every field, as `{ name: string }`',
				];
			return node !== undefined && namedChildren(node).length > 0
				? undefined
				: ['object', 'declare its fields, as `{ name: string }`'];
		case 'array':
		case 'set': {
			const element = node?.children.get('*');
			// The element is a field of its own, and is judged there.
			if (element?.field !== undefined) return undefined;
			if (kind.item.kind === 'any')
				return [
					kind.kind,
					`write what it holds, as \`${kind.kind}<string>\``,
				];
			return looseKind(kind.item, undefined);
		}
		case 'option':
			return looseKind(kind.item, node);
		case 'union':
			for (const variant of kind.variants) {
				const loose = looseKind(variant, node);
				if (loose !== undefined) return loose;
			}
			return undefined;
		case 'tuple':
			for (const item of kind.items) {
				const loose = looseKind(item, undefined);
				if (loose !== undefined) return loose;
			}
			return undefined;
		case 'objectLiteral':
			for (const field of kind.fields) {
				const loose = looseKind(field.kind, undefined);
				if (loose !== undefined) return loose;
			}
			return undefined;
		default:
			return undefined;
	}
};

/** The name of the exception a field without TYPE needs. */
const NO_TYPE = 'no TYPE';

const inexactOf = (table: Table, printer: TablePrinter): InexactField[] => {
	const found: InexactField[] = [];
	const visit = (node: FieldNode): void => {
		const { field } = node;
		if (field !== undefined && keyAlias(table, field) === undefined) {
			const loose =
				field.kind !== undefined
					? looseKind(field.kind, node)
					: namedChildren(node).length > 0
						? undefined
						: ([NO_TYPE, 'write the TYPE it has'] as const);
			if (loose !== undefined) {
				const whole =
					field.kind === undefined || loose[0] === 'object FLEXIBLE'
						? loose[0]
						: kindText(field.kind);
				found.push({
					table: table.name,
					path: node.path,
					type:
						field.optional && field.kind !== undefined
							? `option<${whole}>`
							: whole,
					advice: loose[1],
				});
			}
		}
		for (const child of node.children.values()) visit(child);
	};
	for (const node of printer.root.children.values()) visit(node);
	if (table.idKey !== undefined) {
		const loose = looseKind(table.idKey, undefined);
		if (loose !== undefined)
			found.push({
				table: table.name,
				path: ['id'],
				type: kindText(table.idKey),
				advice: loose[1],
			});
	}
	return found.sort((a, b) => compare(a.path.join('.'), b.path.join('.')));
};

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/** The reason of a rule outside the grammar; a report has it unexcused too. */
const excused = (reason: string | undefined, error: Outside): string =>
	reason === undefined
		? `it is outside the grammar: ${error.reason}`
		: `it is outside the grammar: ${error.reason} (named as an exception: ${reason})`;

const json = (value: unknown): string => JSON.stringify(value);

/** A check Effect knows by name, so that generated values and JSON Schema have it too. */
const namedCheck = (
	ast: Ast,
	kind: Kind,
	options: EmitterOptions,
	name: string,
): string | undefined => {
	const isValue = (node: Ast | undefined): boolean =>
		node?.t === 'var' && node.name === 'value';
	if (
		ast.t === 'call' &&
		ast.name === 'string::matches' &&
		kind.kind === 'string' &&
		isValue(ast.args[0])
	) {
		const pattern = ast.args[1];
		return pattern?.t === 'lit' || pattern?.t === 'regex'
			? `Schema.isPattern(/${portablePattern(pattern.v)}/u)`
			: undefined;
	}
	if (ast.t !== 'bin' || ast.r.t !== 'lit' || ast.r.type !== 'int')
		return undefined;
	if (kind.kind === 'int' && isValue(ast.l) && /^[<>]=?$/.test(ast.op)) {
		return numberCheck(
			{ value: ast.r.v, inclusive: ast.op.endsWith('=') },
			ast.op.startsWith('>') ? 'min' : 'max',
			profileFor(options, name).int === 'bigint',
		);
	}
	// A sized number is a plain one, under either integer profile.
	if (
		/^[iu](8|16|32)$/.test(kind.kind) &&
		isValue(ast.l) &&
		/^[<>]=?$/.test(ast.op)
	)
		return numberCheck(
			{ value: ast.r.v, inclusive: ast.op.endsWith('=') },
			ast.op.startsWith('>') ? 'min' : 'max',
			false,
		);
	const bound = Number(ast.r.v);
	if (
		ast.l.t !== 'call' ||
		ast.l.name !== 'string::len' ||
		!isValue(ast.l.args[0]) ||
		kind.kind !== 'string' ||
		!Number.isSafeInteger(bound)
	)
		return undefined;
	const least = ast.op === '>=' ? bound : ast.op === '>' ? bound + 1 : -1;
	const most = ast.op === '<=' ? bound : ast.op === '<' ? bound - 1 : -1;
	return least >= 0
		? `Schema.isMinCodePoints(${least})`
		: most >= 0
			? `Schema.isMaxCodePoints(${most})`
			: undefined;
};

/**
 * The fields with an ASSERT whose own schema stands in the printed module, by
 * printing it: a parent such as `{ name: string }` prints itself, and what
 * its child prints is dropped.
 */
const printedFields = (
	table: Table,
	document: SchemaDocument,
	options: EmitterOptions,
): ReadonlySet<string> => {
	const rules = table.fields
		.filter((field) => field.assert !== undefined)
		.map(
			({ path }): PlannedRule => ({
				table: table.name,
				path,
				text: '',
				place: 'field',
				writes: {},
				visible: true,
			}),
		);
	const seen = (['native', 'json'] as const).map((world) => {
		const printer = new TablePrinter(
			table,
			new ModuleScope(new IdRegistry(document, options.names ?? {}), []),
			options,
			world,
			false,
			{ rules, inexact: [] },
		);
		return marksIn(
			printer
				.topLevel()
				.map((node) => printer.field(node, 'select', 1, false))
				.join('\n'),
		);
	});
	return new Set(
		rules.flatMap(({ path }, i) =>
			seen.every((marks) => marks.has(i)) ? [path.join('\0')] : [],
		),
	);
};

const descendants = (node: FieldNode): FieldNode[] =>
	[...node.children.values()].flatMap((child) => [
		child,
		...descendants(child),
	]);

const computesValue = (field: Field | undefined): boolean =>
	field !== undefined &&
	(field.value !== undefined || field.computed !== undefined);

/** The first field on the way to a path that the engine computes itself. */
const computedOn = (
	root: FieldNode,
	path: ReadonlyArray<string>,
): FieldNode | undefined =>
	nodesOn(root, path).find(({ field }) => computesValue(field));

const computedReason = (node: FieldNode): string =>
	`the engine computes \`${node.path.join('.')}\` before it asks`;

/** The engine gives a field its DEFAULT in this write when it is left out. */
const fillsIn = (field: Field, operation: Write): boolean =>
	field.default !== undefined &&
	(operation === 'create' || field.default.mode === 'always');

/**
 * How a write that has the fields `reads` can be asked a rule: the paths the
 * engine fills in when the write leaves them out, or why it cannot be asked.
 */
const askedOn = (
	printer: TablePrinter,
	operation: Write,
	own: ReadonlyArray<string>,
	reads: ReadonlyArray<Read>,
	readsId: boolean,
): ReadonlyArray<ReadonlyArray<string>> | string => {
	if (readsId) return 'a write has the id beside its fields, not in them';
	const supplied = new Map<string, ReadonlyArray<string>>();
	for (const { path, whole } of [...reads, { path: own, whole: false }]) {
		let node: FieldNode | undefined = printer.root;
		const name = path.join('.');
		const first = path[0];
		if (first !== undefined && isEndpoint(printer.table, first))
			return `a write has \`${first}\` beside its fields, not in them`;
		if (first !== undefined && !printer.root.children.has(first))
			return keyParts(printer.table)?.some((part) => part.name === first)
				? `the engine gives \`${first}\``
				: `\`${first}\` is not declared`;
		const computed = computedOn(printer.root, path);
		if (computed !== undefined) return computedReason(computed);
		for (const key of path) {
			node = node.children.get(key);
			if (node === undefined) break;
			const { field } = node;
			if (field === undefined) continue;
			if (
				key !== '*' &&
				printer.presence(node, operation, false) === 'excluded'
			)
				return `\`${node.path.join('.')}\` is not in the write`;
			if (fillsIn(field, operation) && path !== own) {
				if (node.path.includes('*'))
					return `the engine may supply \`${node.path.join('.')}\``;
				supplied.set(node.path.join('\0'), node.path);
			}
		}
		// A parent the schema does not type is an empty object in every row.
		if (
			node !== undefined &&
			path !== own &&
			(node.field === undefined || infoOf(node).untypedParent)
		)
			return `the engine may supply \`${name}\``;
		if (
			node !== undefined &&
			whole &&
			descendants(node).some(
				({ field }) =>
					field !== undefined &&
					(fillsIn(field, operation) || computesValue(field)),
			)
		)
			return `the engine may supply a part of \`${name}\``;
	}
	return [...supplied.values()].sort((a, b) =>
		compare(a.join('.'), b.join('.')),
	);
};

const planTable = (
	table: Table,
	document: SchemaDocument,
	options: EmitterOptions,
	excepted: Exceptions,
	problems: Problem[],
): TablePlan => {
	if (table.view !== undefined) return { rules: [], inexact: [] };
	const printer = new TablePrinter(
		table,
		new ModuleScope(new IdRegistry(document, options.names ?? {}), []),
		options,
	);
	const inexact = inexactOf(table, printer);
	for (const { path, type, advice } of inexact) {
		const field = `${table.name}.${path.join('.')}`;
		if (!excepted.type(field, type))
			problems.push({
				message: `${field}: \`${type}\` is not an exact type: ${advice}. Or name it: { field: ${json(field)}, type: ${json(type)}, reason: "…" }`,
				exception: { field, type },
			});
	}

	const types = typesOf(document);
	const functions = functionsOf(document);
	const declaredRow = rowKind(table, printer);
	const row = expandKind(declaredRow, types);
	const printed = printedFields(table, document, options);
	const coarseTime =
		options.datetime === 'effect-datetime' ||
		Object.entries(options.fields ?? {}).some(
			([key, field]) =>
				key.startsWith(`${table.name}.`) &&
				field.datetime === 'effect-datetime',
		);
	const rules: PlannedRule[] = [];

	const visit = (node: FieldNode): void => {
		const { field } = node;
		if (field?.assert !== undefined) {
			const name = `${table.name}.${node.path.join('.')}`;
			planField(node, field, field.assert, name);
		}
		for (const child of node.children.values()) visit(child);
	};

	const planField = (
		node: FieldNode,
		field: Field,
		assert: NonNullable<Field['assert']>,
		name: string,
	): void => {
		const base = {
			table: table.name,
			path: node.path,
			writes: {},
			visible: true,
		} as const;
		const engineOnly = (text: string, reason: string, ast?: Ast): void => {
			rules.push({
				...base,
				text,
				place: 'engine',
				reason,
				...(ast !== undefined && { ast }),
			});
		};
		// What stops the generation: an exception must name exactly this
		// rule, and exactly this problem of it.
		const refuse = (
			text: string,
			problem: RuleProblem,
			why: string,
		): string | undefined => {
			const reason = excepted.rule(name, text, problem);
			if (reason === undefined)
				problems.push({
					message: `${name}: ${why}. Or name it: { field: ${json(name)}, rule: ${json(text)}, problem: ${json(problem)}, reason: "…" }`,
					exception: { field: name, rule: text, problem },
				});
			return reason;
		};
		// Whenever one of these has no value the engine does not run the rule.
		const missing = nodesOn(printer.root, node.path).filter(
			({ field: on }) => on?.optional || on?.kind?.kind === 'any',
		);
		const absent = {
			own:
				missing.length === 0
					? []
					: [...missing.map((n) => n.path), node.path],
			functions,
		};
		/** A reason, with what only the text of the rule shows. */
		const orAsleep = (rule: string | Ast, reason: string): string =>
			missing.length > 0 && looksAtAbsence(rule, absent)
				? `${reason}; and it looks at a missing value, for which the engine does not run it`
				: reason;

		let ast: Ast;
		try {
			ast = parseRule(assert.expr);
		} catch (error) {
			if (!(error instanceof Outside)) throw error;
			if (error.nature === 'engine') {
				engineOnly(assert.expr, orAsleep(assert.expr, error.reason));
				return;
			}
			const reason = refuse(
				assert.expr,
				'grammar',
				`the rule \`${assert.expr}\` is outside the grammar: ${error.reason}`,
			);
			engineOnly(assert.expr, excused(reason, error));
			return;
		}
		const parts = splitRule(ast);
		// An element is taken away with its place in the list, too.
		if (missing.length > 0 || node.path.includes('*')) {
			const own = node.path.join('.');
			for (const part of parts) {
				const text = ruleText(part);
				for (const says of sleeping(part, absent)) {
					if (says === 'absence' && missing.length === 0) continue;
					refuse(
						text,
						says,
						says === 'absence'
							? `the rule \`${text}\` says something about a missing value, and the engine does not run an ASSERT of a field without one. Write it at a field that is always there, as \`$this.${own} = NONE\`; if the value must be there, leave \`option<…>\` out`
							: `the rule \`${text}\` compares with \`$before\`, and the engine does not run it when the value is taken away. Write READONLY if the value is given at CREATE, or else a DEFINE EVENT that THROWs when \`$before.${own}\` is set and \`$after.${own}\` is another`,
					);
				}
			}
		}

		const computed = computedOn(printer.root, node.path);
		const recognized = assert.recognized?.every((refinement: Refinement) =>
			refinementApplies(
				refinement,
				field.kind,
				printer.context(node.path),
			),
		);
		const own = printed.has(node.path.join('\0'));
		if (recognized && own && computed === undefined) {
			rules.push({ ...base, text: ruleText(ast), place: 'field', ast });
			return;
		}
		if (
			recognized &&
			own &&
			computed !== undefined &&
			assert.recognized?.every(({ type }) => type === 'literals')
		) {
			// The members are the type of what is stored, and not of what a
			// write may hold.
			const reason = computedReason(computed);
			rules.push({
				...base,
				text: ruleText(ast),
				place: 'field',
				stored: true,
				unasked: { create: reason, content: reason },
				ast,
			});
			return;
		}
		if (field.kind === undefined && !infoOf(node).untypedParent) {
			engineOnly(
				ruleText(ast),
				'the field has no TYPE, so the codec knows nothing of its value',
				ast,
			);
			return;
		}

		const value = expandKind(kindOf(node), types);
		const scope: RuleScope = {
			value,
			row,
			declared: { value: kindOf(node), row: declaredRow },
			types,
			open: !table.schemafull,
			path: node.path,
			functions,
			keyOf: (other) =>
				document.tables.find((t) => t.name === other)?.idKey,
			coarseTime,
		};
		for (const part of parts) {
			const text = ruleText(part);
			const asked = field.optional ? unguarded(part) : part;
			let rule: CompiledRule;
			try {
				rule = compileRule(asked, scope);
			} catch (error) {
				if (!(error instanceof Outside)) throw error;
				if (error.nature === 'engine') {
					engineOnly(text, orAsleep(part, error.reason), part);
					continue;
				}
				const reason = refuse(
					text,
					'grammar',
					`the rule \`${text}\` is outside the grammar: ${error.reason}`,
				);
				engineOnly(text, excused(reason, error), part);
				continue;
			}
			// A child the engine fills in is missing from what a write holds.
			const plain =
				!rule.readsRow &&
				own &&
				computed === undefined &&
				descendants(node).every(
					(child) =>
						child.field?.default === undefined &&
						!computesValue(child.field),
				);
			if (plain) {
				rules.push({
					...base,
					text,
					place: 'field',
					check:
						namedCheck(asked, value, options, name) ??
						`SurrealSchema.Rule.field(${json(node.path.join('.'))}, ${json(text)}, ${rule.predicate ?? `(value) => ${rule.code}`})`,
					ast: part,
					reads: rule.reads,
				});
				continue;
			}
			const writes: Partial<
				Record<Write, ReadonlyArray<ReadonlyArray<string>>>
			> = {};
			const unasked: Partial<Record<Write, string>> = {};
			for (const operation of ['create', 'content'] as const) {
				const asked = askedOn(
					printer,
					operation,
					node.path,
					rule.reads,
					rule.readsId,
				);
				if (typeof asked === 'string') unasked[operation] = asked;
				else {
					writes[operation] = asked;
					if (asked.length > 0)
						unasked[operation] =
							`the engine fills in ${asked.map((path) => `\`${path.join('.')}\``).join(' and ')} when the write leaves it out, and only then asks`;
				}
			}
			const allowNull =
				node.key === '*' &&
				field.optional &&
				!leaves(value).includes('null');
			rules.push({
				...base,
				text,
				place: 'row',
				// SurrealDB's JSON writes a missing element as null.
				...(rule.predicate !== undefined
					? {
							predicate: allowNull
								? `SurrealSchema.Rule.anyOf((value: unknown): boolean => value === null, ${rule.predicate})`
								: rule.predicate,
						}
					: {
							code: allowNull
								? `value === null || ${rule.code}`
								: rule.code,
						}),
				writes,
				visible: ![
					...rule.reads.map(({ path }) => path),
					node.path,
				].some((path) => hidden(printer, path)),
				...(Object.keys(unasked).length > 0 && { unasked }),
				ast: part,
				reads: rule.reads,
			});
		}
	};
	if (table.idAssert !== undefined)
		rules.push(
			...planId(
				table,
				table.idAssert.expr,
				{
					value: { kind: 'record', tables: [table.name] },
					row,
					declared: {
						value: { kind: 'record', tables: [table.name] },
						row: declaredRow,
					},
					types,
					open: !table.schemafull,
					path: ['id'],
					functions,
					keyOf: (other) =>
						document.tables.find((t) => t.name === other)?.idKey,
					coarseTime,
				},
				excepted,
				problems,
			),
		);
	for (const node of printer.root.children.values()) visit(node);
	rules.sort((a, b) => compare(a.path.join('.'), b.path.join('.')));
	return { rules, inexact, row };
};

/**
 * The rule of `DEFINE FIELD id`. The engine asks it when it creates a record
 * and never again, so a stored row is asked only what cannot change: a part
 * that reads the id alone. A write has the id beside its fields.
 */
const planId = (
	table: Table,
	expr: string,
	scope: RuleScope,
	excepted: Exceptions,
	problems: Problem[],
): ReadonlyArray<PlannedRule> => {
	const name = `${table.name}.id`;
	const base = {
		table: table.name,
		path: ['id'],
		writes: {},
		visible: true,
	} as const;
	const part = (text: string, read: () => Ast): PlannedRule => {
		let ast: Ast | undefined;
		try {
			ast = read();
			const rule = compileRule(ast, scope);
			const other = rule.reads.find(({ path }) => path[0] !== 'id');
			if (other !== undefined)
				throw new Outside(
					'engine',
					`it reads \`${other.path.join('.')}\`, and the engine asks the rule of an id only when it creates the record`,
				);
			return {
				...base,
				text,
				place: 'row',
				...(rule.predicate !== undefined
					? { predicate: rule.predicate }
					: { code: rule.code }),
				unasked: {
					create: 'a write has the id beside its fields, not in them',
				},
				ast,
				reads: rule.reads,
			};
		} catch (error) {
			if (!(error instanceof Outside)) throw error;
			let { reason } = error;
			if (error.nature === 'grammar') {
				const known = excepted.rule(name, text, 'grammar');
				if (known === undefined)
					problems.push({
						message: `${name}: the rule \`${text}\` is outside the grammar: ${reason}. Or name it: { field: ${json(name)}, rule: ${json(text)}, problem: "grammar", reason: "…" }`,
						exception: {
							field: name,
							rule: text,
							problem: 'grammar',
						},
					});
				reason = excused(known, error);
			}
			return {
				...base,
				text,
				place: 'engine',
				reason,
				...(ast !== undefined && { ast }),
			};
		}
	};
	try {
		return splitRule(parseRule(expr)).map((ast) =>
			part(ruleText(ast), () => ast),
		);
	} catch (error) {
		if (!(error instanceof Outside)) throw error;
		return [
			part(expr, () => {
				throw error;
			}),
		];
	}
};

/** Every reason why a codec does not ask a rule, and of which writes. */
export const unaskedOf = (
	rule: PlannedRule,
): ReadonlyArray<{
	readonly reason: string;
	readonly on: 'every write' | 'create' | 'content' | 'create and content';
}> => {
	if (rule.reason !== undefined)
		return [{ reason: rule.reason, on: 'every write' }];
	const { create, content } = rule.unasked ?? {};
	if (create !== undefined && create === content)
		return [{ reason: create, on: 'create and content' }];
	return [
		...(create === undefined
			? []
			: [{ reason: create, on: 'create' as const }]),
		...(content === undefined
			? []
			: [{ reason: content, on: 'content' as const }]),
	];
};

const functionsOf = (
	document: SchemaDocument,
): ReadonlyMap<string, SurrealFunction> =>
	new Map(document.functions.map((fn) => [fn.name, fn]));

/** The types in an order in which each follows those it uses. */
const orderedTypes = (document: SchemaDocument): ReadonlyArray<TypeDef> => {
	const types = typesOf(document);
	const ordered = new Map<string, TypeDef>();
	const visit = (name: string, open: ReadonlyArray<string>): void => {
		const type = types.get(name);
		// The engine refuses a type that holds itself.
		if (type === undefined || ordered.has(name) || open.includes(name))
			return;
		for (const used of namedIn(type.kind)) visit(used, [...open, name]);
		ordered.set(name, type);
	};
	for (const name of [...types.keys()].sort(compare)) visit(name, []);
	return [...ordered.values()];
};

const planType = (
	type: TypeDef,
	document: SchemaDocument,
	options: EmitterOptions,
	excepted: Exceptions,
	problems: Problem[],
): TypePlan => {
	const name = `${TYPE_TABLE} ${type.name}`;
	const base = {
		table: TYPE_TABLE,
		path: [type.name],
		writes: {},
		visible: true,
	} as const;
	const stop = (
		message: string,
		exception: NonNullable<Problem['exception']>,
	) => {
		problems.push({
			message: `${name}: ${message}. Or name it: { field: ${json(name)}, ${'type' in exception ? `type: ${json(exception.type)}` : `rule: ${json(exception.rule)}, problem: ${json(exception.problem)}`}, reason: "…" }`,
			exception,
		});
	};
	// Both would hide in the type what a reader looks for at the field.
	if (type.optional)
		problems.push({
			message: `${name}: the type admits NONE. Write it without \`option<…>\`, and \`option<${type.name}>\` at the fields`,
		});
	if (type.default !== undefined)
		problems.push({
			message: `${name}: the type has a DEFAULT. Write it at the fields`,
		});
	const loose = looseKind(type.kind, undefined);
	const inexact: InexactField[] = [];
	if (loose !== undefined) {
		const text = kindText(type.kind);
		inexact.push({
			table: TYPE_TABLE,
			path: [type.name],
			type: text,
			advice: loose[1],
		});
		if (excepted.type(name, text) === undefined)
			stop(`\`${text}\` is not an exact type: ${loose[1]}`, {
				field: name,
				type: text,
			});
	}

	const types = typesOf(document);
	const functions = functionsOf(document);
	const value = expandKind(type.kind, types);
	const rowOf = (kind: Kind): Kind => ({
		kind: 'objectLiteral',
		fields: [{ name: 'value', kind, optional: false }],
	});
	const scope: RuleScope = {
		value,
		row: rowOf(value),
		declared: { value: type.kind, row: rowOf(type.kind) },
		types,
		open: false,
		path: ['value'],
		functions,
		keyOf: (other) => document.tables.find((t) => t.name === other)?.idKey,
		coarseTime: options.datetime === 'effect-datetime',
	};
	const rules: PlannedRule[] = [];
	const checks: string[] = [];
	const outside = (text: string, error: unknown, ast?: Ast): void => {
		if (!(error instanceof Outside)) throw error;
		let { reason } = error;
		if (error.nature === 'grammar') {
			const known = excepted.rule(name, text, 'grammar');
			if (known === undefined)
				stop(`the rule \`${text}\` is outside the grammar: ${reason}`, {
					field: name,
					rule: text,
					problem: 'grammar',
				});
			reason = excused(known, error);
		}
		rules.push({
			...base,
			text,
			place: 'engine',
			reason,
			...(ast !== undefined && { ast }),
		});
	};
	for (const expr of type.asserts) {
		let ast: Ast;
		try {
			ast = parseRule(expr);
		} catch (error) {
			outside(expr, error);
			continue;
		}
		for (const part of splitRule(ast)) {
			const text = ruleText(part);
			// A field may lack the value, and the type never holds a missing one.
			if (
				sleeping(part, { own: [], functions }).includes('absence') &&
				excepted.rule(name, text, 'absence') === undefined
			)
				stop(
					`the rule \`${text}\` says something about a missing value, and the engine asks the rules of a type only of a value. Write it at the fields of the type`,
					{ field: name, rule: text, problem: 'absence' },
				);
			try {
				const rule = compileRule(part, scope);
				if (rule.readsRow)
					throw new Outside('grammar', 'a type has no row to read');
				checks.push(
					namedCheck(part, value, options, `type::${type.name}`) ??
						`SurrealSchema.Rule.field(${json(type.name)}, ${json(text)}, ${rule.predicate ?? `(value) => ${rule.code}`})`,
				);
				rules.push({ ...base, text, place: 'field', ast: part });
			} catch (error) {
				outside(text, error, part);
			}
		}
	}
	return { value, checks, rules, inexact };
};

/** Whether a session may be refused a field on the way to `path`, or in it. */
const hidden = (
	printer: TablePrinter,
	path: ReadonlyArray<string>,
): boolean => {
	let node: FieldNode | undefined = printer.root;
	for (const key of path) {
		node = node?.children.get(key);
		if (node !== undefined && printer.mayBeHidden(node)) return true;
	}
	return (
		node !== undefined &&
		descendants(node).some((child) => printer.mayBeHidden(child))
	);
};

// ---------------------------------------------------------------------------
// Exceptions
// ---------------------------------------------------------------------------

type Exception = NonNullable<EmitterOptions['exceptions']>[number];

class Exceptions {
	private readonly used = new Set<Exception>();
	constructor(private readonly all: ReadonlyArray<Exception>) {}

	private find(test: (exception: Exception) => boolean): string | undefined {
		const found = this.all.find(test);
		if (found !== undefined) this.used.add(found);
		return found?.reason;
	}
	type(field: string, type: string): string | undefined {
		return this.find(
			(e) => 'type' in e && e.field === field && e.type === type,
		);
	}
	rule(
		field: string,
		rule: string,
		problem: RuleProblem,
	): string | undefined {
		return this.find(
			(e) =>
				'rule' in e &&
				e.field === field &&
				e.rule === rule &&
				e.problem === problem,
		);
	}
	get applied(): UsedException[] {
		return this.all
			.filter((e) => this.used.has(e))
			.map((e) => ({
				field: e.field,
				what: 'type' in e ? e.type : e.rule,
				...('rule' in e && { problem: e.problem }),
				reason: e.reason,
			}));
	}
	get stale(): Exception[] {
		return this.all.filter((e) => !this.used.has(e));
	}
}

/** Plans a whole document. Throws only on a defect of the generator. */
export const planDocument = (
	document: SchemaDocument,
	options: EmitterOptions,
): DocumentPlan => {
	const problems: Problem[] = [];
	const exceptions = new Exceptions(options.exceptions ?? []);
	const types = new Map(
		orderedTypes(document).map(
			(type) =>
				[
					type.name,
					planType(type, document, options, exceptions, problems),
				] as const,
		),
	);
	const tables = new Map(
		[...document.tables]
			.sort((a, b) => compare(a.name, b.name))
			.map(
				(table) =>
					[
						table.name,
						planTable(
							table,
							document,
							options,
							exceptions,
							problems,
						),
					] as const,
			),
	);
	for (const stale of exceptions.stale)
		problems.push({
			message: `${stale.field}: the exception for ${'type' in stale ? `the type ${json(stale.type)}` : `the rule ${json(stale.rule)} (${stale.problem})`} names nothing that needs one; remove it`,
		});
	return { types, tables, exceptions: exceptions.applied, problems };
};
