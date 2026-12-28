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
	Outside,
	parseRule,
	portablePattern,
	type Read,
	type RuleScope,
	ruleText,
	sleeping,
	splitRule,
	unguarded,
} from './rule.js';
import {
	type FieldNode,
	infoOf,
	namedChildren,
	TablePrinter,
} from './tables.js';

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
	/** The write codecs that ask a `row` rule, with what the engine supplies. */
	readonly writes: Readonly<
		Partial<
			Record<'create' | 'content', ReadonlyArray<ReadonlyArray<string>>>
		>
	>;
	/** Every field a `row` rule reads is always there for a reader. */
	readonly visible: boolean;
	/** Why the engine asks it: always, or on writes only. */
	readonly reason?: string;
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
	readonly reason: string;
}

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
		| { readonly field: string; readonly rule: string };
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
				return element !== undefined &&
					(kind.item.kind === 'any' || element.children.size > 0)
					? { ...kind, item: kindOf(element) }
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
		: `named as an exception: ${reason}`;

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

/** Where the check of a field is printed with the field, not lost with a parent. */
const printed = (root: FieldNode, path: ReadonlyArray<string>): boolean => {
	let node: FieldNode | undefined = root;
	for (const key of path.slice(0, -1)) {
		node = node.children.get(key);
		if (node === undefined) return false;
		const next = path[node.path.length] as string;
		const kinds = heldKinds(node);
		if (next === '*' ? !kinds.has('array') : !kinds.has('object'))
			return false;
	}
	return true;
};
/** `array`, `set` or `object` where the printer descends into the children. */
const heldKinds = (node: FieldNode): ReadonlySet<string> => {
	const info = infoOf(node);
	if (info.kind === undefined) return new Set(['object']);
	const words = (kind: Kind): string[] =>
		kind.kind === 'union'
			? kind.variants.flatMap(words)
			: kind.kind === 'option'
				? words(kind.item)
				: [kind.kind === 'set' ? 'array' : kind.kind];
	return new Set(words(info.kind));
};

const descendants = (node: FieldNode): FieldNode[] =>
	[...node.children.values()].flatMap((child) => [
		child,
		...descendants(child),
	]);

const computesValue = (field: Field | undefined): boolean =>
	field !== undefined &&
	(field.value !== undefined || field.computed !== undefined);

/**
 * How a write that has the fields `reads` can be asked a rule: the paths the
 * engine fills in when the write leaves them out, or why it cannot be asked.
 */
const askedOn = (
	printer: TablePrinter,
	operation: 'create' | 'content',
	own: ReadonlyArray<string>,
	reads: ReadonlyArray<Read>,
	readsId: boolean,
): ReadonlyArray<ReadonlyArray<string>> | string => {
	if (readsId) return 'a write has the id beside its fields, not in them';
	const supplied = new Map<string, ReadonlyArray<string>>();
	for (const { path, whole } of [...reads, { path: own, whole: false }]) {
		let node: FieldNode | undefined = printer.root;
		const name = path.join('.');
		if (path.length > 0 && !printer.root.children.has(path[0] as string))
			// The parts of an id and the ends of a relation; a field that is
			// not declared is NONE in a write as in a row.
			return `the engine gives \`${path[0]}\``;
		for (const key of path) {
			node = node.children.get(key);
			if (node === undefined) break;
			const { field } = node;
			if (field === undefined) continue;
			if (computesValue(field))
				return `the engine computes \`${node.path.join('.')}\` before it asks`;
			if (
				key !== '*' &&
				printer.presence(node, operation, false) === 'excluded'
			)
				return `\`${node.path.join('.')}\` is not in the write`;
			if (field.default !== undefined && path !== own) {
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
					field?.default !== undefined || computesValue(field),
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
	const row = expandKind(rowKind(table, printer), types);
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
		// What stops the generation: an exception must name exactly this rule.
		const refuse = (text: string, why: string): string | undefined => {
			const reason = excepted.rule(name, text);
			if (reason === undefined)
				problems.push({
					message: `${name}: ${why}. Or name it: { field: ${json(name)}, rule: ${json(text)}, reason: "…" }`,
					exception: { field: name, rule: text },
				});
			return reason;
		};

		let ast: Ast;
		try {
			ast = parseRule(assert.expr);
		} catch (error) {
			if (!(error instanceof Outside)) throw error;
			if (error.nature === 'engine') {
				engineOnly(assert.expr, error.reason);
				return;
			}
			const reason = refuse(
				assert.expr,
				`the rule \`${assert.expr}\` is outside the grammar: ${error.reason}`,
			);
			engineOnly(assert.expr, excused(reason, error));
			return;
		}
		const parts = splitRule(ast);
		if (field.optional || field.kind?.kind === 'any') {
			for (const part of parts) {
				const says = sleeping(part);
				if (says === undefined) continue;
				const text = ruleText(part);
				const value = node.path[node.path.length - 1] as string;
				refuse(
					text,
					says === 'absence'
						? `the rule \`${text}\` says something about a missing value, and the engine does not run an ASSERT of a field without one. Write it at a field that is always there, as \`$this.${value} = NONE\`; if the value must be there, leave \`option<…>\` out`
						: `the rule \`${text}\` compares with \`$before\`, and the engine does not run it when the value is taken away. Write READONLY if the value is given at CREATE, or else a DEFINE EVENT that THROWs when \`$before.${value}\` is set and \`$after.${value}\` is another`,
				);
			}
		}

		if (
			assert.recognized?.every((refinement: Refinement) =>
				refinementApplies(
					refinement,
					field.kind,
					printer.context(node.path),
				),
			)
		) {
			rules.push({ ...base, text: ruleText(ast), place: 'field', ast });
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
					engineOnly(text, error.reason, part);
					continue;
				}
				const reason = refuse(
					text,
					`the rule \`${text}\` is outside the grammar: ${error.reason}`,
				);
				engineOnly(text, excused(reason, error), part);
				continue;
			}
			// A child the engine fills in is missing from what a write holds.
			const plain =
				!rule.readsRow &&
				printed(printer.root, node.path) &&
				!computesValue(field) &&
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
						`SurrealSchema.Rule.field(${json(node.path.join('.'))}, ${json(text)}, (value) => ${rule.code})`,
					ast: part,
					reads: rule.reads,
				});
				continue;
			}
			const create = askedOn(
				printer,
				'create',
				node.path,
				rule.reads,
				rule.readsId,
			);
			const content = askedOn(
				printer,
				'content',
				node.path,
				rule.reads,
				rule.readsId,
			);
			rules.push({
				...base,
				text,
				place: 'row',
				code: rule.code,
				writes: {
					...(typeof create !== 'string' && { create }),
					...(typeof content !== 'string' && { content }),
				},
				visible: ![
					...rule.reads.map(({ path }) => path),
					node.path,
				].some((path) => hidden(printer, path)),
				...(typeof create === 'string' && { reason: create }),
				ast: part,
				reads: rule.reads,
			});
		}
	};
	for (const node of printer.root.children.values()) visit(node);
	rules.sort((a, b) => compare(a.path.join('.'), b.path.join('.')));
	return { rules, inexact, row };
};

/** The functions by name, their arguments without named types. */
const functionsOf = (
	document: SchemaDocument,
): ReadonlyMap<string, SurrealFunction> => {
	const types = typesOf(document);
	return new Map(
		document.functions.map((fn) => [
			fn.name,
			{
				...fn,
				args: fn.args.map((arg) => ({
					...arg,
					kind: expandKind(arg.kind, types),
				})),
			},
		]),
	);
};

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
			message: `${name}: ${message}. Or name it: { field: ${json(name)}, ${'type' in exception ? `type: ${json(exception.type)}` : `rule: ${json(exception.rule)}`}, reason: "…" }`,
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

	const value = expandKind(type.kind, typesOf(document));
	const scope: RuleScope = {
		value,
		row: {
			kind: 'objectLiteral',
			fields: [{ name: 'value', kind: value, optional: false }],
		},
		open: false,
		path: ['value'],
		functions: functionsOf(document),
		keyOf: (other) => document.tables.find((t) => t.name === other)?.idKey,
		coarseTime: options.datetime === 'effect-datetime',
	};
	const rules: PlannedRule[] = [];
	const checks: string[] = [];
	const outside = (text: string, error: unknown, ast?: Ast): void => {
		if (!(error instanceof Outside)) throw error;
		let { reason } = error;
		if (error.nature === 'grammar') {
			const known = excepted.rule(name, text);
			if (known === undefined)
				stop(`the rule \`${text}\` is outside the grammar: ${reason}`, {
					field: name,
					rule: text,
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
			try {
				const rule = compileRule(part, scope);
				if (rule.readsRow)
					throw new Outside('grammar', 'a type has no row to read');
				checks.push(
					namedCheck(part, value, options, `type::${type.name}`) ??
						`SurrealSchema.Rule.field(${json(type.name)}, ${json(text)}, (value) => ${rule.code})`,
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
	rule(field: string, rule: string): string | undefined {
		return this.find(
			(e) => 'rule' in e && e.field === field && e.rule === rule,
		);
	}
	get applied(): UsedException[] {
		return this.all
			.filter((e) => this.used.has(e))
			.map((e) => ({
				field: e.field,
				what: 'type' in e ? e.type : e.rule,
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
			message: `${stale.field}: the exception for ${'type' in stale ? `the type ${json(stale.type)}` : `the rule ${json(stale.rule)}`} names nothing that needs one; remove it`,
		});
	return { types, tables, exceptions: exceptions.applied, problems };
};
