/**
 * The closed grammar of ASSERT rules: SurrealQL text → a small tree → the
 * JavaScript of a check (`SurrealSchema.Rule`) with the engine's own answer.
 *
 * The order of the operators, and what each gives, was measured on
 * SurrealDB 4.0.2 (test/rule-engine.test.ts asks the engine again). A rule
 * outside the grammar is never guessed at: {@link Outside} says whether only
 * the engine can judge it, or whether it can be written so that the codec can.
 */
import { isDateText } from '../internal/date-text.js';
import type { Kind, SurrealFunction } from './document.js';
import { kindText } from './document.js';

/**
 * Why a rule is not a check. `engine`: it needs what a codec never has (the
 * row before, who asks, other rows). `grammar`: the codec could judge it if
 * it were written another way.
 */
export class Outside extends Error {
	constructor(
		readonly nature: 'engine' | 'grammar',
		readonly reason: string,
	) {
		super(reason);
	}
}
const engine = (reason: string): never => {
	throw new Outside('engine', reason);
};
const grammar = (reason: string): never => {
	throw new Outside('grammar', reason);
};

type Binary =
	| '??'
	| 'OR'
	| 'AND'
	| '='
	| '!='
	| '<'
	| '<='
	| '>'
	| '>='
	| 'INSIDE'
	| 'NOTINSIDE'
	| 'CONTAINS'
	| '+'
	| '-'
	| '*';

export type Literal =
	| 'string'
	| 'int'
	| 'float'
	| 'decimal'
	| 'bool'
	| 'duration'
	| 'datetime'
	| 'uuid';

export type Ast =
	| { readonly t: 'lit'; readonly type: Literal; readonly v: string }
	| { readonly t: 'none' }
	| { readonly t: 'null' }
	| { readonly t: 'regex'; readonly v: string }
	/** `$value`, `$before`, a closure's parameter, … */
	| { readonly t: 'var'; readonly name: string }
	/** The row: `$this` outside a `[WHERE …]`. */
	| { readonly t: 'row' }
	/** The element a `[WHERE …]` is asked about; `depth` counts from outside. */
	| { readonly t: 'item'; readonly depth: number }
	| { readonly t: 'get'; readonly of: Ast; readonly key: string }
	| { readonly t: 'at'; readonly of: Ast; readonly index: number }
	| {
			readonly t: 'where';
			readonly of: Ast;
			readonly cond: Ast;
			readonly depth: number;
	  }
	| {
			readonly t: 'call';
			readonly name: string;
			readonly args: ReadonlyArray<Ast>;
	  }
	| {
			readonly t: 'closure';
			readonly param: string;
			readonly kind?: string;
			readonly body: Ast;
	  }
	| { readonly t: 'cast'; readonly to: string; readonly of: Ast }
	| { readonly t: 'list'; readonly items: ReadonlyArray<Ast> }
	| { readonly t: 'not'; readonly of: Ast }
	| {
			readonly t: 'if';
			readonly cond: Ast;
			readonly then: Ast;
			readonly else: Ast;
	  }
	| {
			readonly t: 'bin';
			readonly op: Binary;
			readonly l: Ast;
			readonly r: Ast;
	  };

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

interface Token {
	readonly k:
		| 'num'
		| 'str'
		| 'typed'
		| 'regex'
		| 'var'
		| 'word'
		| 'name'
		| 'op'
		| 'end';
	readonly v: string;
	/** The prefix of a typed string: `d`, `u`, `r`, … */
	readonly p?: string;
}

const NUMBER = /\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?(?:dec|f)?(?![\w.])/y;
const DURATION = /(?:\d+(?:ns|us|µs|ms|s|m|h|d|w|y))+(?!\w)/y;
const VARIABLE = /\$[A-Za-z_]\w*/y;
const WORD = /[A-Za-z_]\w*(?:::[A-Za-z_]\w*)*/y;
const OPERATOR =
	/\|\||&&|\?\?|\?:|\?=|\*=|!=|==|<=|>=|->|<-|\.\.|[-+*/%()[\]{},.<>=!|;:?~@$]/y;

const ESCAPES: Readonly<Record<string, string>> = {
	n: '\n',
	r: '\r',
	t: '\t',
	b: '\b',
	f: '\f',
	'0': '\0',
};

const tokenize = (text: string): Token[] => {
	const out: Token[] = [];
	let at = 0;
	const take = (pattern: RegExp): string | undefined => {
		pattern.lastIndex = at;
		const found = pattern.exec(text)?.[0];
		if (found !== undefined) at += found.length;
		return found;
	};
	const quoted = (quote: string): string => {
		let value = '';
		for (at++; at < text.length; at++) {
			const char = text[at] as string;
			if (char === quote) {
				at++;
				return value;
			}
			if (char !== '\\') {
				value += char;
				continue;
			}
			const next = text[++at] ?? '';
			if (next === 'u') {
				const code = /^\{([0-9a-fA-F]{1,6})\}|^([0-9a-fA-F]{4})/.exec(
					text.slice(at + 1),
				);
				if (code === null) return grammar('an unknown escape \\u');
				value += String.fromCodePoint(
					Number.parseInt((code[1] ?? code[2]) as string, 16),
				);
				at += code[0].length;
			} else if (/[a-zA-Z0-9]/.test(next)) {
				value +=
					ESCAPES[next] ?? grammar(`an unknown escape \\${next}`);
			} else value += next;
		}
		return grammar('a string that does not end');
	};
	while (at < text.length) {
		const char = text[at] as string;
		if (/\s/.test(char)) {
			at++;
			continue;
		}
		if (char === "'" || char === '"') {
			out.push({ k: 'str', v: quoted(char) });
			continue;
		}
		if (/[a-z]/.test(char) && /['"]/.test(text[at + 1] ?? '')) {
			const quote = text[++at] as string;
			out.push({ k: 'typed', p: char, v: quoted(quote) });
			continue;
		}
		if (char === '`') {
			out.push({ k: 'name', v: quoted('`') });
			continue;
		}
		const before = out[out.length - 1];
		const operand =
			before !== undefined &&
			(['num', 'str', 'typed', 'var', 'name'].includes(before.k) ||
				(before.k === 'word' &&
					!/^(AND|OR|IN|INSIDE|NOTINSIDE)$/i.test(before.v)) ||
				before.v === ')' ||
				before.v === ']');
		if (char === '/' && !operand) {
			let end = at + 1;
			while (end < text.length && text[end] !== '/')
				end += text[end] === '\\' ? 2 : 1;
			if (end >= text.length)
				return grammar('a pattern that does not end');
			out.push({
				k: 'regex',
				v: text.slice(at + 1, end).replace(/\\\//g, '/'),
			});
			at = end + 1;
			continue;
		}
		const duration = take(DURATION);
		if (duration !== undefined) {
			out.push({ k: 'typed', p: 'duration', v: duration });
			continue;
		}
		const number = take(NUMBER);
		if (number !== undefined) {
			out.push({ k: 'num', v: number.replace(/_/g, '') });
			continue;
		}
		const variable = take(VARIABLE);
		if (variable !== undefined) {
			out.push({ k: 'var', v: variable.slice(1) });
			continue;
		}
		const word = take(WORD);
		if (word !== undefined) {
			out.push({ k: 'word', v: word });
			continue;
		}
		const operator = take(OPERATOR);
		if (operator === undefined)
			return grammar(`\`${char}\` is not in the grammar`);
		out.push({ k: 'op', v: operator });
	}
	out.push({ k: 'end', v: 'the end' });
	return out;
};

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

/** Words that start a statement: the rule reads or writes other rows. */
const STATEMENT =
	/^(SELECT|CREATE|UPDATE|UPSERT|DELETE|INSERT|RELATE|LET|THROW|FOR)$/i;

const EQUALITY: Readonly<Record<string, Binary>> = {
	'=': '=',
	'==': '=',
	IS: '=',
	'!=': '!=',
};
const RELATION: Readonly<Record<string, Binary>> = {
	'<': '<',
	'<=': '<=',
	'>': '>',
	'>=': '>=',
	IN: 'INSIDE',
	INSIDE: 'INSIDE',
	NOTINSIDE: 'NOTINSIDE',
	NOT: 'NOTINSIDE',
	CONTAINS: 'CONTAINS',
};

class Parser {
	private readonly tokens: ReadonlyArray<Token>;
	private i = 0;
	/** How many `[WHERE …]` are open. */
	private depth = 0;
	private readonly params: string[] = [];

	constructor(
		text: string,
		/** Whether `$this` and bare names are the row: not in a function. */
		private readonly hasRow: boolean,
	) {
		this.tokens = tokenize(text);
		const statement = this.tokens.find(
			(token, i) =>
				token.k === 'word' &&
				STATEMENT.test(token.v) &&
				this.tokens[i - 1]?.v !== '.',
		);
		if (statement !== undefined)
			engine(
				`it runs ${statement.v.toUpperCase()}, so it reads other rows`,
			);
		if (this.tokens.some((t) => t.k === 'op' && /^(->|<-)$/.test(t.v)))
			engine('it follows a relation, so it reads other rows');
	}

	private get token(): Token {
		return this.tokens[this.i] as Token;
	}
	private peek(value: string): boolean {
		const { k, v } = this.token;
		return (k === 'op' || k === 'word') && v.toUpperCase() === value;
	}
	private eat(value: string): boolean {
		if (!this.peek(value)) return false;
		this.i++;
		return true;
	}
	private need(value: string): void {
		if (!this.eat(value))
			grammar(`expected \`${value}\` where \`${this.token.v}\` stands`);
	}

	whole(): Ast {
		const ast = this.expression();
		if (this.token.k !== 'end')
			grammar(`\`${this.token.v}\` is not in the grammar here`);
		return ast;
	}

	/** `??` is the loosest operator: `5 ?? 1 AND 0` is 5. */
	expression(): Ast {
		let l = this.or();
		while (this.eat('??')) l = { t: 'bin', op: '??', l, r: this.or() };
		return l;
	}
	private or(): Ast {
		let l = this.and();
		while (this.eat('OR') || this.eat('||'))
			l = { t: 'bin', op: 'OR', l, r: this.and() };
		return l;
	}
	private and(): Ast {
		let l = this.equality();
		while (this.eat('AND') || this.eat('&&'))
			l = { t: 'bin', op: 'AND', l, r: this.equality() };
		return l;
	}
	/** Equality holds relations (`1 < 2 = true`), and neither chains. */
	private equality(): Ast {
		const l = this.relation();
		const word = Object.keys(EQUALITY).find((op) => this.peek(op));
		if (word === undefined) return l;
		this.i++;
		const op =
			word === 'IS' && this.eat('NOT')
				? '!='
				: (EQUALITY[word] as Binary);
		return { t: 'bin', op, l, r: this.relation() };
	}
	private relation(): Ast {
		const l = this.sum();
		const word = Object.keys(RELATION).find((op) => this.peek(op));
		if (word === undefined) return l;
		this.i++;
		if (word === 'NOT') this.need('IN');
		return { t: 'bin', op: RELATION[word] as Binary, l, r: this.sum() };
	}
	private sum(): Ast {
		let l = this.product();
		for (;;) {
			const op = (['+', '-'] as const).find((o) => this.peek(o));
			if (op === undefined) return l;
			this.i++;
			l = { t: 'bin', op, l, r: this.product() };
		}
	}
	private product(): Ast {
		let l = this.prefix();
		while (this.eat('*')) l = { t: 'bin', op: '*', l, r: this.prefix() };
		return l;
	}
	private prefix(): Ast {
		if (this.eat('!')) return { t: 'not', of: this.prefix() };
		if (this.peek('-') && this.tokens[this.i + 1]?.k === 'num') {
			this.i++;
			const literal = this.atom();
			return literal.t === 'lit'
				? { ...literal, v: `-${literal.v}` }
				: literal;
		}
		if (this.eat('<')) {
			const to = this.token.v;
			this.i++;
			this.need('>');
			return { t: 'cast', to, of: this.prefix() };
		}
		return this.postfix(this.atom());
	}

	private block(): Ast {
		this.need('{');
		this.eat('RETURN');
		const ast = this.expression();
		this.eat(';');
		this.need('}');
		return ast;
	}

	private atom(): Ast {
		const token = this.token;
		this.i++;
		switch (token.k) {
			case 'num': {
				if (token.v.endsWith('dec'))
					return {
						t: 'lit',
						type: 'decimal',
						v: token.v.slice(0, -3),
					};
				const float = /[.eEf]/.test(token.v);
				return {
					t: 'lit',
					type: float ? 'float' : 'int',
					v: token.v.replace(/f$/, ''),
				};
			}
			case 'str':
				return { t: 'lit', type: 'string', v: token.v };
			case 'regex':
				return { t: 'regex', v: token.v };
			case 'typed': {
				const type = { d: 'datetime', u: 'uuid', duration: 'duration' }[
					token.p as string
				] as Literal | undefined;
				return type === undefined
					? grammar(`a literal ${token.p}'…' is not in the grammar`)
					: { t: 'lit', type, v: token.v };
			}
			case 'var':
				if (token.v !== 'this') return { t: 'var', name: token.v };
				return this.own();
			case 'name':
				return { t: 'get', of: this.own(), key: token.v };
			case 'word':
				return this.word(token.v);
			default:
				break;
		}
		if (token.v === '(') {
			const ast = this.expression();
			this.need(')');
			return ast;
		}
		if (token.v === '[') {
			const items: Ast[] = [];
			while (!this.eat(']')) {
				items.push(this.expression());
				if (!this.peek(']')) this.need(',');
			}
			return { t: 'list', items };
		}
		if (token.v === '|') return this.closure();
		return grammar(`\`${token.v}\` is not in the grammar here`);
	}

	/** What `$this` and a bare name stand for here. */
	private own(): Ast {
		if (this.params.length > 0)
			return grammar('`$this` or a field by its name inside a closure');
		if (this.depth > 0) return { t: 'item', depth: this.depth };
		return this.hasRow
			? { t: 'row' }
			: grammar('a field by its name inside a function');
	}

	private word(word: string): Ast {
		const upper = word.toUpperCase();
		if (upper === 'NONE') return { t: 'none' };
		if (upper === 'NULL') return { t: 'null' };
		if (upper === 'TRUE' || upper === 'FALSE')
			return { t: 'lit', type: 'bool', v: upper.toLowerCase() };
		if (upper === 'NAN' || upper === 'INFINITY')
			return grammar(`\`${word}\``);
		if (upper === 'IF') {
			const cond = this.expression();
			const then = this.block();
			const other: Ast = !this.eat('ELSE')
				? { t: 'none' }
				: this.eat('IF')
					? this.word('IF')
					: this.block();
			return { t: 'if', cond, then, else: other };
		}
		if (this.eat('(')) {
			const args: Ast[] = [];
			while (!this.eat(')')) {
				args.push(this.expression());
				if (!this.peek(')')) this.need(',');
			}
			return { t: 'call', name: word, args };
		}
		if (word.includes('::')) return grammar(`the constant ${word}`);
		return { t: 'get', of: this.own(), key: word };
	}

	private closure(): Ast {
		const param = this.token;
		if (param.k !== 'var') return grammar('a closure without a parameter');
		this.i++;
		let kind: string | undefined;
		if (this.eat(':')) {
			kind = this.token.v;
			this.i++;
		}
		this.need('|');
		this.params.push(param.v);
		const body = this.peek('{') ? this.block() : this.expression();
		this.params.pop();
		return {
			t: 'closure',
			param: param.v,
			...(kind !== undefined && { kind }),
			body,
		};
	}

	private postfix(start: Ast): Ast {
		let ast = start;
		for (;;) {
			if (this.eat('.')) {
				const token = this.token;
				if (token.k !== 'word' && token.k !== 'name')
					return grammar(`\`.${token.v}\``);
				this.i++;
				if (this.peek('('))
					return grammar(
						`the method \`.${token.v}()\`: write the function, as \`array::len(x)\``,
					);
				ast = { t: 'get', of: ast, key: token.v };
			} else if (this.eat('[')) {
				if (this.eat('WHERE')) {
					const depth = ++this.depth;
					// Inside a closure `$this` is the item again.
					const params = this.params.splice(0);
					const cond = this.expression();
					this.params.push(...params);
					this.depth--;
					ast = { t: 'where', of: ast, cond, depth };
				} else {
					const index = this.token;
					this.i++;
					if (index.k !== 'num' || !/^\d+$/.test(index.v))
						return grammar(`the index \`[${index.v}]\``);
					ast = { t: 'at', of: ast, index: Number(index.v) };
				}
				this.need(']');
			} else return ast;
		}
	}
}

/** Parses an ASSERT. Throws {@link Outside}. */
export const parseRule = (text: string): Ast => new Parser(text, true).whole();

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

const quote = (text: string): string =>
	`'${text
		.replace(/\\/g, '\\\\')
		.replace(/'/g, "\\'")
		.replace(/\n/g, '\\n')
		.replace(/\r/g, '\\r')
		.replace(/\t/g, '\\t')}'`;

const LEVEL: Readonly<Record<Binary, number>> = {
	'??': 1,
	OR: 2,
	AND: 3,
	'=': 4,
	'!=': 4,
	'<': 5,
	'<=': 5,
	'>': 5,
	'>=': 5,
	INSIDE: 5,
	NOTINSIDE: 5,
	CONTAINS: 5,
	'+': 6,
	'-': 6,
	'*': 7,
};
const levelOf = (ast: Ast): number =>
	ast.t === 'bin'
		? LEVEL[ast.op]
		: ast.t === 'not' || ast.t === 'cast'
			? 8
			: ast.t === 'if' || ast.t === 'closure'
				? 0
				: 9;

const nameText = (name: string): string =>
	/^[A-Za-z_]\w*$/.test(name) ? name : `\`${name.replace(/`/g, '\\`')}\``;

/** A tree as SurrealQL, with the parentheses it needs and no others. */
export const ruleText = (ast: Ast): string => {
	const within = (child: Ast, level: number): string =>
		levelOf(child) < level ? `(${ruleText(child)})` : ruleText(child);
	switch (ast.t) {
		case 'lit':
			switch (ast.type) {
				case 'string':
					return quote(ast.v);
				case 'datetime':
					return `d${quote(ast.v)}`;
				case 'uuid':
					return `u${quote(ast.v)}`;
				case 'float':
					return `${ast.v}f`;
				case 'decimal':
					return `${ast.v}dec`;
				default:
					return ast.v;
			}
		case 'none':
			return 'NONE';
		case 'null':
			return 'NULL';
		case 'regex':
			return `/${ast.v.replace(/\//g, '\\/')}/`;
		case 'var':
			return `$${ast.name}`;
		case 'row':
		case 'item':
			return '$this';
		case 'get':
			return ast.of.t === 'item' &&
				!/^(NONE|NULL|true|false|IF)$/i.test(ast.key)
				? nameText(ast.key)
				: `${within(ast.of, 9)}.${nameText(ast.key)}`;
		case 'at':
			return `${within(ast.of, 9)}[${ast.index}]`;
		case 'where':
			return `${within(ast.of, 9)}[WHERE ${ruleText(ast.cond)}]`;
		case 'call':
			return `${ast.name}(${ast.args.map(ruleText).join(', ')})`;
		case 'closure':
			return `|$${ast.param}${ast.kind === undefined ? '' : `: ${ast.kind}`}| ${within(ast.body, 1)}`;
		case 'cast':
			return `<${ast.to}> ${within(ast.of, 8)}`;
		case 'list':
			return `[${ast.items.map(ruleText).join(', ')}]`;
		case 'not':
			return `!${within(ast.of, 8)}`;
		case 'if':
			return `IF ${ruleText(ast.cond)} { ${ruleText(ast.then)} } ELSE { ${ruleText(ast.else)} }`;
		case 'bin': {
			const level = LEVEL[ast.op];
			// Relations and equality do not chain; `-` groups to the left.
			const strict = level === 4 || level === 5;
			return `${within(ast.l, strict ? level + 1 : level)} ${ast.op} ${within(ast.r, level + 1)}`;
		}
	}
};

// ---------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------

const DAY_PATTERN = '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';
const DAY_CALL = 'string::is_day';

const same = (a: Ast, b: Ast): boolean =>
	JSON.stringify(a) === JSON.stringify(b);

/** The `X` of `string::matches(X, 'YYYY-MM-DD')`. */
const dayPattern = (ast: Ast | undefined): Ast | undefined => {
	if (ast?.t !== 'call' || ast.name !== 'string::matches') return undefined;
	const pattern = ast.args[1];
	return pattern !== undefined &&
		(pattern.t === 'lit' || pattern.t === 'regex') &&
		pattern.v === DAY_PATTERN
		? ast.args[0]
		: undefined;
};
/** The `X` of `string::is_datetime(string::concat(X, 'T00:00:00'), …)`. */
const dayParsed = (ast: Ast | undefined): Ast | undefined => {
	if (ast?.t !== 'call' || ast.name !== 'string::is_datetime')
		return undefined;
	const [text, format] = ast.args;
	return text?.t === 'call' &&
		text.name === 'string::concat' &&
		text.args.length === 2 &&
		text.args[1]?.t === 'lit' &&
		text.args[1].v === 'T00:00:00' &&
		format?.t === 'lit' &&
		format.v === '%Y-%m-%dT%H:%M:%S'
		? text.args[0]
		: undefined;
};

/**
 * What an AND asks, in order. `string::is_datetime` alone reads more than one
 * spelling of a day; straight after the pattern of `YYYY-MM-DD` it only asks
 * whether the day exists, which a codec can answer. The two stay one.
 */
const conjuncts = (ast: Ast): Ast[] => {
	const flat = (node: Ast): Ast[] =>
		node.t === 'bin' && node.op === 'AND'
			? [...flat(node.l), ...flat(node.r)]
			: [node];
	const out: Ast[] = [];
	for (const node of flat(ast)) {
		const before = out[out.length - 1];
		const day = dayPattern(before);
		const parsed = dayParsed(node);
		if (day !== undefined && parsed !== undefined && same(day, parsed)) {
			out[out.length - 1] = {
				t: 'bin',
				op: 'AND',
				l: before as Ast,
				r: node,
			};
		} else out.push(node);
	}
	return out;
};

const isDayPair = (ast: Ast): ast is Extract<Ast, { t: 'bin' }> =>
	ast.t === 'bin' &&
	ast.op === 'AND' &&
	dayPattern(ast.l) !== undefined &&
	dayParsed(ast.r) !== undefined &&
	conjuncts(ast).length === 1;

/**
 * The parts of a rule that are asked one by one: it holds when every part
 * does. `G OR (a AND b)` is `(G OR a) AND (G OR b)`; the other way round is
 * not the same when `b` can error, so it stays whole.
 */
export const splitRule = (ast: Ast): Ast[] =>
	conjuncts(ast).flatMap((part) => {
		if (part.t !== 'bin' || part.op !== 'OR') return [part];
		const right = conjuncts(part.r);
		return right.length < 2
			? [part]
			: right.map((r): Ast => ({ t: 'bin', op: 'OR', l: part.l, r }));
	});

// ---------------------------------------------------------------------------
// Walking
// ---------------------------------------------------------------------------

const childrenOf = (ast: Ast): ReadonlyArray<Ast> => {
	switch (ast.t) {
		case 'get':
		case 'at':
		case 'cast':
		case 'not':
			return [ast.of];
		case 'where':
			return [ast.of, ast.cond];
		case 'call':
			return ast.args;
		case 'closure':
			return [ast.body];
		case 'list':
			return ast.items;
		case 'if':
			return [ast.cond, ast.then, ast.else];
		case 'bin':
			return [ast.l, ast.r];
		default:
			return [];
	}
};
const some = (ast: Ast, test: (node: Ast) => boolean): boolean =>
	test(ast) || childrenOf(ast).some((child) => some(child, test));

// ---------------------------------------------------------------------------
// Rules about absence
// ---------------------------------------------------------------------------

type Constant = { readonly known: boolean; readonly none?: boolean };

/** What a tree is when `$value` is NONE: true, false, NONE or not known. */
const whenAbsent = (ast: Ast): Constant | undefined => {
	switch (ast.t) {
		case 'none':
			return { known: false, none: true };
		case 'var':
			return ast.name === 'value'
				? { known: false, none: true }
				: undefined;
		case 'null':
			return { known: false };
		case 'lit':
			return ast.type === 'bool'
				? { known: ast.v === 'true' }
				: undefined;
		case 'get':
		case 'at':
			return whenAbsent(ast.of)?.none
				? { known: false, none: true }
				: undefined;
		case 'not': {
			const of = whenAbsent(ast.of);
			return of === undefined ? undefined : { known: !of.known };
		}
		case 'bin': {
			const [l, r] = [whenAbsent(ast.l), whenAbsent(ast.r)];
			if (ast.op === 'OR') {
				if (l?.known === true || r?.known === true)
					return { known: true };
				return l && r ? { known: false } : undefined;
			}
			if (ast.op === 'AND') {
				if (l?.known === false || r?.known === false)
					return { known: false };
				return l && r ? { known: true } : undefined;
			}
			if (ast.op !== '=' && ast.op !== '!=') return undefined;
			const fixed = (node: Ast) => node.t === 'null' || node.t === 'lit';
			const equal =
				l?.none && r?.none
					? true
					: (l?.none && fixed(ast.r)) || (r?.none && fixed(ast.l))
						? false
						: undefined;
			return equal === undefined
				? undefined
				: { known: ast.op === '=' ? equal : !equal };
		}
		default:
			return undefined;
	}
};

/**
 * A part at an optional field without the guard `$value = NONE OR …`: the
 * rule is not asked without a value, so the guard never decides.
 */
export const unguarded = (ast: Ast): Ast =>
	ast.t === 'bin' &&
	ast.op === 'OR' &&
	ast.l.t === 'bin' &&
	ast.l.op === '=' &&
	isValue(ast.l.l) &&
	ast.l.r.t === 'none'
		? ast.r
		: ast;

const isValue = (ast: Ast): boolean => ast.t === 'var' && ast.name === 'value';

/**
 * What a rule at an optional field says and the engine never asks, because
 * it does not run an ASSERT of a field without a value: `absence` (the field
 * must, or must not, be there) or `change` (the value never changes). A
 * guard such as `$value = NONE OR …` says nothing of the kind.
 */
export const sleeping = (ast: Ast): 'absence' | 'change' | undefined => {
	if (whenAbsent(ast)?.known === true) return undefined;
	if (some(ast, (node) => node.t === 'var' && node.name === 'before'))
		return 'change';
	const absence = some(
		ast,
		(node) =>
			(node.t === 'not' && isValue(node.of)) ||
			(node.t === 'bin' &&
				((node.op === '??' && isValue(node.l)) ||
					((node.op === '=' || node.op === '!=') &&
						((isValue(node.l) && node.r.t === 'none') ||
							(isValue(node.r) && node.l.t === 'none'))))) ||
			(node.t === 'call' &&
				node.name === 'type::is_none' &&
				node.args[0] !== undefined &&
				isValue(node.args[0])),
	);
	return absence ? 'absence' : undefined;
};

// ---------------------------------------------------------------------------
// Patterns
// ---------------------------------------------------------------------------

/**
 * A pattern of the engine (Rust's `regex`) as the body of a JavaScript
 * literal with the flag `u` that matches the same strings. A `.` is every
 * character but the line feed there, and leaves out more here, so it is
 * written out. What the two read apart is refused.
 */
export const portablePattern = (pattern: string): string => {
	const refuse = (what: string, write?: string): never =>
		grammar(
			`the pattern uses ${what}, which JavaScript reads another way${write === undefined ? '' : `: write ${write}`}`,
		);
	let out = '';
	let inClass = false;
	for (let i = 0; i < pattern.length; i++) {
		const char = pattern[i] as string;
		const next = pattern[i + 1] ?? '';
		if (char === '\\') {
			const known: Readonly<Record<string, string>> = {
				d: '`[0-9]`',
				w: '`[0-9A-Za-z_]`',
				s: 'the spaces it means',
			};
			const lower = next.toLowerCase();
			if (known[lower] !== undefined)
				refuse(`\`\\${next}\``, known[lower]);
			if (
				!/[$^\\.*+?()[\]{}|/nrt]/.test(next) &&
				!(inClass && next === '-')
			)
				refuse(`\`\\${next}\``);
			out += char + next;
			i++;
		} else if (inClass) {
			if (char === '[') refuse('`[` inside a class', '`\\[`');
			if (/[&~-]/.test(char) && next === char)
				refuse(`\`${char}${char}\` inside a class`);
			if (char === ']') inClass = false;
			out += char === '/' ? '\\/' : char;
		} else if (char === '[') {
			inClass = true;
			out += char;
			if (next === '^') {
				out += next;
				i++;
			}
			if (pattern[i + 1] === ']') refuse('`]` first in a class', '`\\]`');
		} else if (char === '(' && next === '?' && pattern[i + 2] !== ':') {
			refuse(`\`(?${pattern[i + 2] ?? ''}\``);
		} else if (char === ']' || char === '}') {
			// JavaScript wants a closing bracket on its own escaped.
			const opens = char === '}' && /\{\d+(,\d*)?$/.test(out);
			out += opens ? char : `\\${char}`;
		} else if (char === '.') out += '[^\\n]';
		else if (char === '/') out += '\\/';
		else out += char;
	}
	if (/[\n\r\u2028\u2029]/.test(out))
		refuse('a line break as it is', '`\\n`');
	try {
		new RegExp(out, 'u');
	} catch {
		return refuse('something it does not know');
	}
	return out;
};

// ---------------------------------------------------------------------------
// Compiling
// ---------------------------------------------------------------------------

/** What a rule is compiled against. */
export interface RuleScope {
	/** The kind of `$value`; it is never NONE when the rule is asked. */
	readonly value: Kind;
	/** The kind of the whole row, an `objectLiteral` of its fields. */
	readonly row: Kind;
	/** The table takes fields it does not declare. */
	readonly open: boolean;
	/** The path of the field the rule stands at. */
	readonly path: ReadonlyArray<string>;
	readonly functions: ReadonlyMap<string, SurrealFunction>;
	/** The kind of a table's record key, when it is declared. */
	readonly keyOf: (table: string) => Kind | undefined;
	/** A datetime is Effect's, which has no nanoseconds. */
	readonly coarseTime: boolean;
}

/** A field a rule reads. `whole`: all that is in it, not one value. */
export interface Read {
	readonly path: ReadonlyArray<string>;
	readonly whole: boolean;
}

export interface CompiledRule {
	/** A boolean JavaScript expression over `value` and `row`. */
	readonly code: string;
	readonly readsRow: boolean;
	readonly readsId: boolean;
	/** Every field it reads, `*` for an element, `$value` as its own path. */
	readonly reads: ReadonlyArray<Read>;
}

const ANY: Kind = { kind: 'any' };
const NONE: Kind = { kind: 'none' };
const BOOL: Kind = { kind: 'bool' };
const INT: Kind = { kind: 'int' };
const STRING: Kind = { kind: 'string' };

const variantsOf = (kind: Kind): ReadonlyArray<Kind> =>
	kind.kind === 'union'
		? kind.variants.flatMap(variantsOf)
		: kind.kind === 'option'
			? [NONE, ...variantsOf(kind.item)]
			: [kind];
const unionOf = (kinds: ReadonlyArray<Kind>): Kind => {
	const seen = new Map<string, Kind>();
	for (const kind of kinds.flatMap(variantsOf))
		seen.set(JSON.stringify(kind), kind);
	const variants = [...seen.values()];
	return variants.length === 1
		? (variants[0] as Kind)
		: { kind: 'union', variants };
};
/** What a sized number counts as wherever its width does not matter. */
const SIZED: Readonly<Record<string, string>> = {
	i8: 'int',
	i16: 'int',
	i32: 'int',
	u8: 'int',
	u16: 'int',
	u32: 'int',
	u64: 'int',
	f32: 'float',
};
const word = (kind: Kind): string =>
	kind.kind === 'literal' ? kind.type : (SIZED[kind.kind] ?? kind.kind);

/** Whether a value of kind `from` is a `to` without being changed. */
const fits = (from: Kind, to: Kind): boolean =>
	variantsOf(from).every((variant) =>
		variantsOf(to).some(
			(target) =>
				target.kind === 'any' ||
				JSON.stringify(target) === JSON.stringify(variant) ||
				((variant.kind === 'literal' || variant.kind in SIZED) &&
					word(variant) === target.kind) ||
				(variant.kind === 'array' &&
					target.kind === 'array' &&
					target.length === undefined &&
					fits(variant.item, target.item)) ||
				(variant.kind === 'objectLiteral' &&
					target.kind === 'object') ||
				(variant.kind === 'objectLiteral' &&
					target.kind === 'objectLiteral' &&
					variant.fields.length === target.fields.length &&
					variant.fields.every((field) => {
						const other = target.fields.find(
							(f) => f.name === field.name,
						);
						return (
							other !== undefined &&
							other.optional === field.optional &&
							fits(field.kind, other.kind)
						);
					})),
		),
	);

const getKind = (kind: Kind, key: string): Kind =>
	unionOf(
		variantsOf(kind).map((variant): Kind => {
			switch (variant.kind) {
				case 'any':
				case 'object':
				case 'unknown':
					return ANY;
				case 'objectLiteral': {
					const field = variant.fields.find((f) => f.name === key);
					if (field === undefined) return NONE;
					return field.optional
						? unionOf([NONE, field.kind])
						: field.kind;
				}
				case 'array':
					return { kind: 'array', item: getKind(variant.item, key) };
				case 'record':
					return engine(
						`it reads \`${key}\` through a record link, so it reads other rows`,
					);
				case 'set':
				case 'tuple':
				case 'geometry':
				case 'range':
				case 'file':
				case 'bytes':
					return grammar(`\`.${key}\` of a ${variant.kind}`);
				default:
					return NONE;
			}
		}),
	);

const atKind = (kind: Kind, index: number): Kind =>
	unionOf(
		variantsOf(kind).map((variant): Kind => {
			switch (variant.kind) {
				case 'any':
				case 'object':
				case 'unknown':
					return ANY;
				case 'tuple':
					return variant.items[index] ?? NONE;
				case 'array':
					return unionOf([NONE, variant.item]);
				case 'set':
				case 'record':
				case 'objectLiteral':
				case 'range':
					return grammar(`\`[${index}]\` of a ${variant.kind}`);
				default:
					return NONE;
			}
		}),
	);

/** Functions without a twin that are the engine's by their nature. */
const ENGINE_CALLS: ReadonlyArray<readonly [RegExp, string]> = [
	[/^record::exists$/, 'which reads other rows'],
	[
		/^(rand|time::now|sequence)(::|$)/,
		'which gives another answer each time',
	],
	[
		/^(crypto|encoding|http|session|ml|search|api|mod|surrealism)::/,
		'which only the engine has',
	],
];

const VARIABLES: Readonly<Record<string, string>> = {
	before: 'it reads `$before`, the value before the write',
	after: 'it reads `$after`, which only the engine has',
	event: 'it reads `$event`, which only the engine has',
	input: 'it reads `$input`, the value as it was sent',
	auth: 'it reads `$auth`, who is asking',
	token: 'it reads `$token`, who is asking',
	session: 'it reads `$session`, who is asking',
	access: 'it reads `$access`, who is asking',
	request: 'it reads `$request`, which only the engine has',
};

const COMPARE: Readonly<Partial<Record<Binary, string>>> = {
	'=': 'eq',
	'!=': 'ne',
	'<': 'lt',
	'<=': 'le',
	'>': 'gt',
	'>=': 'ge',
};
const ARITHMETIC: Readonly<Partial<Record<Binary, string>>> = {
	'+': 'add',
	'-': 'sub',
	'*': 'mul',
};

interface Body {
	readonly args: ReadonlyArray<{
		readonly name: string;
		readonly kind: Kind;
	}>;
	readonly ast: Ast;
}

/** The body of a function of one RETURN; otherwise why it is the engine's. */
const bodyOf = (fn: SurrealFunction): Body => {
	const block = /^\{([\s\S]*)\}$/.exec(fn.block.trim())?.[1]?.trim() ?? '';
	const only = /^RETURN\s+([\s\S]*?);?$/i.exec(block)?.[1];
	const tokens = (() => {
		try {
			return tokenize(block);
		} catch {
			return [];
		}
	})();
	if (tokens.some((t) => t.k === 'word' && /^SELECT$/i.test(t.v)))
		return engine(`it calls ${fn.name}, which reads other rows`);
	if (only === undefined)
		return engine(`it calls ${fn.name}, which is more than one RETURN`);
	try {
		return {
			args: fn.args.map((arg) => ({
				name: arg.name,
				kind: arg.optional ? unionOf([NONE, arg.kind]) : arg.kind,
			})),
			ast: new Parser(only, false).whole(),
		};
	} catch (error) {
		if (error instanceof Outside)
			return engine(`it calls ${fn.name}: ${error.reason}`);
		throw error;
	}
};

interface Value {
	/** The JavaScript of the value. */
	readonly js: string;
	readonly kind: Kind;
	/** Where it is read from, while it is still a field of the row. */
	readonly from?: ReadonlyArray<string>;
}

/** The kinds whose values look like no value of another kind. */
const PLAIN: ReadonlySet<string> = new Set([
	'string',
	'bool',
	'int',
	'uuid',
	'none',
	'null',
]);

class Compiler {
	readonly reads = new Map<string, Read>();
	readsRow = false;
	readsId = false;
	private readonly items: Value[] = [];
	private readonly vars = new Map<string, Value>();
	private readonly calling: string[] = [];

	constructor(private readonly scope: RuleScope) {}

	private read(path: ReadonlyArray<string>, whole: boolean): void {
		const key = path.join('\0');
		const known = this.reads.get(key);
		this.reads.set(key, { path, whole: whole || known?.whole === true });
	}

	/** A value of which only whether it is there is asked. */
	private presence(value: Value): Value {
		if (value.from !== undefined && value.from.length > 0)
			this.read(value.from, false);
		return value;
	}

	/** A value that is used, and no longer looked into. */
	private use(value: Value): Value {
		if (value.from === undefined) return value;
		if (value.from.length === 0) return grammar('the whole row as a value');
		const deep = variantsOf(value.kind).some((kind) =>
			[
				'array',
				'set',
				'object',
				'objectLiteral',
				'tuple',
				'any',
			].includes(kind.kind),
		);
		this.read(value.from, deep);
		return value;
	}

	/** Refuses a kind whose equality or order has no twin. */
	private comparable(value: Value, ordered: boolean): void {
		const why = (kind: Kind): string | undefined => {
			switch (kind.kind) {
				case 'any':
				case 'object':
				case 'unknown':
					return `it compares a value of the kind \`${kindText(kind)}\`, which has no exact type`;
				case 'datetime':
					return this.scope.coarseTime
						? 'it compares a datetime, and the "effect-datetime" profile holds milliseconds only'
						: undefined;
				case 'array':
				case 'option':
					return why(kind.item);
				case 'tuple':
					return first(kind.items);
				case 'union':
					return first(kind.variants);
				case 'objectLiteral':
					return first(kind.fields.map((field) => field.kind));
				case 'record':
					return ordered ? 'it orders record ids' : undefined;
				case 'none':
				case 'null':
				case 'bool':
				case 'int':
				case 'float':
				case 'decimal':
				case 'string':
				case 'duration':
				case 'uuid':
				case 'literal':
				case 'date':
					return undefined;
				default:
					if (kind.kind in SIZED) return undefined;
					return `it compares a value of the kind \`${kindText(kind)}\``;
			}
		};
		const first = (kinds: ReadonlyArray<Kind>): string | undefined => {
			for (const kind of kinds) {
				const reason = why(kind);
				if (reason !== undefined) return reason;
			}
			return undefined;
		};
		const reason = why(value.kind);
		if (reason !== undefined) grammar(reason);
	}

	private compare(op: Binary, left: Ast, right: Ast): string {
		const name = COMPARE[op] as string;
		const equality = op === '=' || op === '!=';
		if (right.t === 'regex' || left.t === 'regex') {
			const pattern = right.t === 'regex' ? right : left;
			const other = right.t === 'regex' ? left : right;
			if (!equality || pattern.t !== 'regex' || other.t === 'regex')
				return grammar('a pattern in this place');
			const like = `SurrealSchema.Rule.like(${this.value(other).js}, /${portablePattern(pattern.v)}/u)`;
			return op === '=' ? like : `!${like}`;
		}
		const empty = (ast: Ast) => ast.t === 'none' || ast.t === 'null';
		const [l, r] =
			equality && (empty(left) || empty(right))
				? [
						this.presence(this.open(left)),
						this.presence(this.open(right)),
					]
				: [this.value(left), this.value(right)];
		// Whether a value is NONE or NULL can be asked of every kind.
		if (
			!equality ||
			![l, r].some(
				({ kind }) => kind.kind === 'none' || kind.kind === 'null',
			)
		) {
			// A value of any kind is a string, or it is not: `record::id($value)`
			// of a table of another schema, compared with a key.
			const plain = ({ kind }: Value) =>
				leaves(kind).every((leaf) => PLAIN.has(leaf));
			const loose = ({ kind }: Value) => kind.kind === 'any';
			if (
				!equality ||
				!((loose(l) && plain(r)) || (loose(r) && plain(l)))
			) {
				this.comparable(l, !equality);
				this.comparable(r, !equality);
			}
			const kinds = new Set([l, r].flatMap(({ kind }) => leaves(kind)));
			if (kinds.has('float') && kinds.has('decimal'))
				return grammar('it compares a float with a decimal');
			if (
				!equality &&
				kinds.has('date') &&
				[...kinds].some((k) => !['date', 'none', 'null'].includes(k))
			)
				return grammar('it orders a date and a value of another kind');
		}
		return `SurrealSchema.Rule.${name}(${l.js}, ${r.js})`;
	}

	/** A tree as a JavaScript boolean: whether the engine takes it as true. */
	truth(ast: Ast): string {
		switch (ast.t) {
			case 'not':
				return `!${this.truth(ast.of)}`;
			case 'bin':
				if (ast.op === 'AND') {
					const parts = conjuncts(ast).map((part) =>
						this.conjunct(part),
					);
					return parts.length === 1
						? (parts[0] as string)
						: `(${parts.join(' && ')})`;
				}
				if (ast.op === 'OR')
					return `(${this.truth(ast.l)} || ${this.truth(ast.r)})`;
				break;
			case 'if':
				return `(${this.truth(ast.cond)} ? ${this.truth(ast.then)} : ${this.truth(ast.else)})`;
			case 'lit':
				if (ast.type === 'bool') return ast.v;
				break;
			default:
				break;
		}
		const value = this.value(ast);
		if (value.kind.kind === 'bool') return value.js;
		this.comparable(value, false);
		return `SurrealSchema.Rule.truthy(${value.js})`;
	}

	private conjunct(ast: Ast): string {
		// The pair `conjuncts` keeps together.
		return isDayPair(ast)
			? this.truth({
					t: 'call',
					name: DAY_CALL,
					args: [dayPattern(ast.l) as Ast],
				})
			: this.truth(ast);
	}

	private bool(js: string): Value {
		return { js, kind: BOOL };
	}

	value(ast: Ast): Value {
		return this.use(this.open(ast));
	}

	private open(ast: Ast): Value {
		switch (ast.t) {
			case 'lit':
				return literalValue(ast.type, ast.v);
			case 'none':
				return { js: 'undefined', kind: NONE };
			case 'null':
				return { js: 'null', kind: { kind: 'null' } };
			case 'regex':
				return grammar('a pattern in this place');
			case 'row':
				return { js: 'row', kind: this.scope.row, from: [] };
			case 'item':
				return (
					this.items[ast.depth - 1] ??
					grammar('`$this` in this place')
				);
			case 'var': {
				const known = this.vars.get(ast.name);
				if (known !== undefined) return known;
				if (ast.name === 'value')
					return {
						js: 'value',
						kind: this.scope.value,
						from: this.scope.path,
					};
				return engine(
					VARIABLES[ast.name] ??
						`it reads the parameter \`$${ast.name}\`, which only the engine has`,
				);
			}
			case 'get': {
				const of = this.open(ast.of);
				if (of.from?.length === 0) {
					this.readsRow = true;
					if (ast.key === 'id') this.readsId = true;
				}
				const kind =
					this.scope.open &&
					of.from?.length === 0 &&
					of.kind.kind === 'objectLiteral' &&
					!of.kind.fields.some((field) => field.name === ast.key)
						? ANY
						: getKind(of.kind, ast.key);
				const steps = variantsOf(of.kind).some(
					(k) => k.kind === 'array',
				)
					? ['*', ast.key]
					: [ast.key];
				return {
					js: `SurrealSchema.Rule.get(${of.js}, ${JSON.stringify(ast.key)})`,
					kind,
					...(of.from !== undefined && {
						from: [...of.from, ...steps],
					}),
				};
			}
			case 'at': {
				const of = this.open(ast.of);
				if (of.from !== undefined) this.use(of);
				return {
					js: `SurrealSchema.Rule.at(${of.js}, ${ast.index})`,
					kind: atKind(of.kind, ast.index),
				};
			}
			case 'where':
				return this.where(ast);
			case 'list': {
				const items = ast.items.map((item) => this.value(item));
				return {
					js: `[${items.map(({ js }) => js).join(', ')}]`,
					kind: {
						kind: 'array',
						item:
							items.length === 0
								? NONE
								: unionOf(items.map(({ kind }) => kind)),
					},
				};
			}
			case 'closure':
				return grammar('a closure in this place');
			case 'cast': {
				if (
					ast.to === 'date' &&
					ast.of.t === 'lit' &&
					ast.of.type === 'string' &&
					isDateText(ast.of.v)
				)
					return {
						js: `SurrealSchema.Rule.date(${JSON.stringify(ast.of.v)})`,
						kind: { kind: 'date' },
					};
				if (ast.to !== 'string')
					return grammar(`the cast \`<${ast.to}>\``);
				const of = this.value(ast.of);
				this.textual(of);
				return {
					js: `SurrealSchema.Rule.text(${of.js})`,
					kind: STRING,
				};
			}
			case 'not':
				return this.bool(this.truth(ast));
			case 'if': {
				const cond = this.truth(ast.cond);
				const [yes, no] = [this.value(ast.then), this.value(ast.else)];
				return {
					js: `(${cond} ? ${yes.js} : ${no.js})`,
					kind: unionOf([yes.kind, no.kind]),
				};
			}
			case 'bin':
				return this.binary(ast);
			case 'call':
				return this.call(ast.name, ast.args);
		}
	}

	private where(ast: Extract<Ast, { t: 'where' }>): Value {
		const of = this.value(ast.of);
		const variants = variantsOf(of.kind);
		const items = variants.flatMap((kind) => {
			if (kind.kind === 'array') return [kind.item];
			if (kind.kind === 'none' || kind.kind === 'null') return [];
			return grammar(`\`[WHERE …]\` of a ${kindText(kind)}`);
		});
		if (items.length === 0) return grammar('`[WHERE …]` of nothing');
		const item = unionOf(items);
		const name = `item${ast.depth}`;
		const kept = this.items.splice(ast.depth - 1);
		this.items.push({ js: name, kind: item });
		const cond = this.truth(ast.cond);
		this.items.splice(ast.depth - 1, 1, ...kept);
		const list: Kind = { kind: 'array', item };
		return {
			js: `SurrealSchema.Rule.where(${of.js}, (${name}) => ${cond})`,
			kind:
				variants.length === items.length ? list : unionOf([NONE, list]),
		};
	}

	/** Refuses a kind whose text the codec does not know. */
	private textual(value: Value): void {
		for (const kind of variantsOf(value.kind)) {
			// The text of a sized number has its kind: `5u8`.
			if (
				kind.kind in SIZED ||
				!['string', 'int', 'bool', 'uuid', 'none', 'null'].includes(
					word(kind),
				)
			)
				grammar(
					`the text of a value of the kind \`${kindText(kind)}\``,
				);
		}
	}

	private binary(ast: Extract<Ast, { t: 'bin' }>): Value {
		switch (ast.op) {
			case 'AND':
			case 'OR': {
				const parts =
					ast.op === 'AND' ? conjuncts(ast) : [ast.l, ast.r];
				const values = parts.map((part) =>
					isDayPair(part)
						? this.bool(this.conjunct(part))
						: this.value(part),
				);
				if (values.every(({ kind }) => kind.kind === 'bool'))
					return this.bool(
						values.length === 1
							? (values[0] as Value).js
							: `(${values.map(({ js }) => js).join(ast.op === 'AND' ? ' && ' : ' || ')})`,
					);
				for (const value of values.slice(0, -1))
					this.comparable(value, false);
				return values.reduceRight((r, l) => ({
					js: `SurrealSchema.Rule.${ast.op.toLowerCase()}(${l.js}, () => ${r.js})`,
					kind: unionOf([l.kind, r.kind]),
				}));
			}
			case '??': {
				const [l, r] = [this.value(ast.l), this.value(ast.r)];
				const kept = variantsOf(l.kind).filter(
					(kind) => kind.kind !== 'none' && kind.kind !== 'null',
				);
				return {
					js: `(${l.js} ?? ${r.js})`,
					kind: unionOf([...kept, r.kind]),
				};
			}
			case 'INSIDE':
			case 'NOTINSIDE':
			case 'CONTAINS': {
				const [part, whole] =
					ast.op === 'CONTAINS' ? [ast.r, ast.l] : [ast.l, ast.r];
				const [l, r] = [this.value(part), this.value(whole)];
				this.comparable(l, false);
				this.comparable(r, false);
				for (const kind of variantsOf(r.kind)) {
					if (
						!['array', 'none', 'null', 'string'].includes(
							word(kind),
						)
					)
						grammar(`INSIDE a ${kindText(kind)}`);
				}
				return this.bool(
					`SurrealSchema.Rule.${ast.op === 'NOTINSIDE' ? 'outside' : 'inside'}(${l.js}, ${r.js})`,
				);
			}
			case '+':
			case '-':
			case '*': {
				const [l, r] = [this.value(ast.l), this.value(ast.r)];
				const all = (type: string) =>
					[l, r].every(({ kind }) =>
						variantsOf(kind).every((k) => word(k) === type),
					);
				if (ast.op === '+' && all('string'))
					return {
						js: `SurrealSchema.Rule.concat(${l.js}, ${r.js})`,
						kind: STRING,
					};
				if (!all('int'))
					return grammar(
						`\`${ast.op}\` of ${kindText(l.kind)} and ${kindText(r.kind)}: the codec counts with ints only`,
					);
				if (
					[l, r].every(({ kind }) =>
						variantsOf(kind).some((k) => k.kind in SIZED),
					)
				)
					return grammar(
						`\`${ast.op}\` of two sized numbers, which errors past their width; write \`<int>\` types, or compare the two`,
					);
				return {
					js: `SurrealSchema.Rule.${ARITHMETIC[ast.op]}(${l.js}, ${r.js})`,
					kind: INT,
				};
			}
			default:
				return this.bool(this.compare(ast.op, ast.l, ast.r));
		}
	}

	/** Every argument has one of the words; NONE and NULL make the engine error. */
	private only(
		value: Value,
		words: ReadonlyArray<string>,
		name: string,
	): void {
		for (const kind of variantsOf(value.kind)) {
			if (![...words, 'none', 'null'].includes(word(kind)))
				grammar(`${name} of a value of the kind \`${kindText(kind)}\``);
		}
	}

	private itemsOf(value: Value): Kind {
		return unionOf(
			variantsOf(value.kind).flatMap((kind) =>
				kind.kind === 'array' ? [kind.item] : [],
			),
		);
	}

	private call(name: string, args: ReadonlyArray<Ast>): Value {
		const arity = (count: number): void => {
			if (args.length !== count)
				grammar(`${name} with ${args.length} argument(s)`);
		};
		const twin = (
			js: string,
			kind: Kind,
			words: ReadonlyArray<string>,
			count = 1,
		): Value => {
			arity(count);
			const values = args.map((arg) => this.value(arg));
			for (const value of values) this.only(value, words, name);
			return {
				js: `SurrealSchema.Rule.${js}(${values.map((v) => v.js).join(', ')})`,
				kind,
			};
		};
		switch (name) {
			case 'string::len':
				return twin('len', INT, ['string']);
			case 'string::trim':
				return twin('trim', STRING, ['string']);
			case 'string::contains':
				return twin('contains', BOOL, ['string'], 2);
			case 'string::starts_with':
				return twin('startsWith', BOOL, ['string'], 2);
			case 'string::ends_with':
				return twin('endsWith', BOOL, ['string'], 2);
			case DAY_CALL:
				return twin('isDay', BOOL, ['string']);
			case 'string::matches': {
				arity(2);
				const text = this.value(args[0] as Ast);
				this.only(text, ['string'], name);
				const pattern = args[1] as Ast;
				if (
					pattern.t !== 'regex' &&
					!(pattern.t === 'lit' && pattern.type === 'string')
				)
					return grammar('a pattern that is not written out');
				return this.bool(
					`SurrealSchema.Rule.matches(${text.js}, /${portablePattern(pattern.v)}/u)`,
				);
			}
			case 'string::concat': {
				const values = args.map((arg) => this.value(arg));
				for (const value of values) this.textual(value);
				return {
					js: `SurrealSchema.Rule.concat(${values.map((v) => v.js).join(', ')})`,
					kind: STRING,
				};
			}
			case 'array::len':
				return twin('count', INT, ['array', 'tuple']);
			case 'array::distinct': {
				arity(1);
				const value = this.value(args[0] as Ast);
				this.only(value, ['array'], name);
				this.comparable(value, false);
				return {
					js: `SurrealSchema.Rule.distinct(${value.js})`,
					kind: { kind: 'array', item: this.itemsOf(value) },
				};
			}
			case 'math::sum': {
				arity(1);
				const value = this.value(args[0] as Ast);
				this.only(value, ['array'], name);
				if (
					variantsOf(this.itemsOf(value)).some(
						(k) => word(k) !== 'int',
					)
				)
					return grammar('math::sum of anything but ints');
				return { js: `SurrealSchema.Rule.sum(${value.js})`, kind: INT };
			}
			case 'array::all':
			case 'array::any':
				return this.quantified(name, args);
			case 'record::id': {
				arity(1);
				const value = this.value(args[0] as Ast);
				const kinds = variantsOf(value.kind).map((kind): Kind => {
					if (kind.kind !== 'record')
						return grammar(`record::id of a ${kindText(kind)}`);
					if (kind.tables.length === 0) return ANY;
					return unionOf(
						kind.tables.map(
							(table) => this.scope.keyOf(table) ?? ANY,
						),
					);
				});
				return {
					js: `SurrealSchema.Rule.key(${value.js})`,
					kind: unionOf(kinds),
				};
			}
			default:
				break;
		}
		const fn = this.scope.functions.get(name);
		if (fn !== undefined) return this.inline(fn, args);
		for (const [pattern, reason] of ENGINE_CALLS)
			if (pattern.test(name)) engine(`it calls ${name}, ${reason}`);
		return engine(
			name.startsWith('fn::')
				? `it calls ${name}, which this schema does not define`
				: `it calls ${name}, which the codec has no twin of`,
		);
	}

	private quantified(name: string, args: ReadonlyArray<Ast>): Value {
		const list = this.value(args[0] ?? grammar(`${name} of nothing`));
		this.only(list, ['array'], name);
		const js = name === 'array::all' ? 'all' : 'any';
		const test = args[1];
		if (args.length > 2 || (test !== undefined && test.t !== 'closure'))
			return grammar(`${name} without a closure`);
		const item: Value = { js: 'each', kind: this.itemsOf(list) };
		if (test === undefined) {
			this.comparable(item, false);
			return this.bool(
				`SurrealSchema.Rule.${js}(${list.js}, SurrealSchema.Rule.truthy)`,
			);
		}
		if (
			test.kind !== undefined &&
			test.kind !== 'any' &&
			!variantsOf(item.kind).every((kind) => word(kind) === test.kind)
		)
			return grammar(`a closure that wants ${test.kind}`);
		if (this.vars.has(test.param))
			return grammar(`\`$${test.param}\` twice`);
		const each = `each${this.vars.size + 1}`;
		this.vars.set(test.param, { js: each, kind: item.kind });
		const body = this.truth(test.body);
		this.vars.delete(test.param);
		return this.bool(
			`SurrealSchema.Rule.${js}(${list.js}, (${each}) => ${body})`,
		);
	}

	/** A function of one RETURN is read into the rule that calls it. */
	private inline(fn: SurrealFunction, args: ReadonlyArray<Ast>): Value {
		if (this.calling.includes(fn.name) || this.calling.length > 8)
			return engine(`it calls ${fn.name}, which calls itself`);
		const body = bodyOf(fn);
		if (args.length > body.args.length)
			return grammar(`${fn.name} with ${args.length} argument(s)`);
		// The engine reads every argument first, and turns it into the kind the
		// function declares. Only what cannot change or error there is read in.
		const values = body.args.map((arg, i) => {
			const given = args[i];
			const value: Value =
				given === undefined
					? { js: 'undefined', kind: NONE }
					: this.value(given);
			if (given !== undefined && !steady(given))
				grammar(
					`${fn.name} of anything but a field, a part or a literal`,
				);
			if (!fits(value.kind, arg.kind))
				grammar(
					`${fn.name} takes ${kindText(arg.kind)} as $${arg.name}, and is given ${kindText(value.kind)}`,
				);
			return value;
		});
		const kept = new Map(this.vars);
		const items = this.items.splice(0);
		this.vars.clear();
		body.args.forEach((arg, i) => {
			// Each keeps its own expression: `item1` of the caller and of the
			// body are never open together, for an argument is not a condition.
			this.vars.set(arg.name, values[i] as Value);
		});
		if (items.length > 0) return grammar(`${fn.name} inside a [WHERE …]`);
		this.calling.push(fn.name);
		try {
			// `$value` of the caller is not the function's.
			const own = some(
				body.ast,
				(node) =>
					node.t === 'var' &&
					node.name === 'value' &&
					!this.vars.has('value'),
			);
			return own
				? engine(`it calls ${fn.name}, which reads \`$value\``)
				: this.open(body.ast);
		} finally {
			this.calling.pop();
			this.vars.clear();
			for (const [key, value] of kept) this.vars.set(key, value);
		}
	}
}

/** A field, a part of one or a literal: reading it gives no error. */
const steady = (ast: Ast): boolean => {
	switch (ast.t) {
		case 'lit':
		case 'none':
		case 'null':
		case 'var':
		case 'row':
		case 'item':
			return true;
		case 'get':
		case 'at':
			return steady(ast.of);
		case 'cast':
			return steady(ast.of);
		case 'call':
			// Of a field that always holds a record id.
			return (
				ast.name === 'record::id' &&
				ast.args.every((arg) => steady(arg))
			);
		default:
			return false;
	}
};

/** The words of every kind a value holds, at any depth. */
const leaves = (kind: Kind): ReadonlyArray<string> => {
	switch (kind.kind) {
		case 'array':
		case 'set':
		case 'option':
			return leaves(kind.item);
		case 'tuple':
			return kind.items.flatMap(leaves);
		case 'union':
			return kind.variants.flatMap(leaves);
		case 'objectLiteral':
			return kind.fields.flatMap((field) => leaves(field.kind));
		default:
			return [word(kind)];
	}
};

const literalValue = (type: Literal, v: string): Value => {
	const text = JSON.stringify(v);
	switch (type) {
		case 'string':
			return { js: text, kind: STRING };
		case 'bool':
			return { js: v, kind: BOOL };
		case 'int':
			return {
				js: Number.isSafeInteger(Number(v))
					? String(Number(v))
					: `${BigInt(v)}n`,
				kind: INT,
			};
		case 'float':
			return { js: String(Number(v)), kind: { kind: 'float' } };
		case 'decimal':
		case 'duration':
		case 'datetime':
		case 'uuid':
			return {
				js: `SurrealSchema.Rule.${type}(${text})`,
				kind: { kind: type },
			};
	}
};

/**
 * Whether only the engine can judge a rule, whatever its grammar: the reason,
 * or `undefined`. Asked first, so that a rule that needs the engine is not
 * reported as one that could be written another way.
 */
const engineReason = (ast: Ast, scope: RuleScope): string | undefined => {
	const params = new Set<string>();
	some(ast, (node) => {
		if (node.t === 'closure') params.add(node.param);
		return false;
	});
	let reason: string | undefined;
	some(ast, (node) => {
		if (
			node.t === 'var' &&
			node.name !== 'value' &&
			!params.has(node.name)
		) {
			reason =
				VARIABLES[node.name] ??
				`it reads the parameter \`$${node.name}\`, which only the engine has`;
		} else if (node.t === 'call') {
			const fn = scope.functions.get(node.name);
			if (fn !== undefined) {
				try {
					bodyOf(fn);
				} catch (error) {
					if (!(error instanceof Outside)) throw error;
					reason = error.reason;
				}
			}
			for (const [pattern, why] of ENGINE_CALLS)
				if (pattern.test(node.name))
					reason = `it calls ${node.name}, ${why}`;
		}
		return reason !== undefined;
	});
	return reason;
};

/** Compiles one part of a rule. Throws {@link Outside}. */
export const compileRule = (ast: Ast, scope: RuleScope): CompiledRule => {
	const reason = engineReason(ast, scope);
	if (reason !== undefined) engine(reason);
	const compiler = new Compiler(scope);
	return {
		code: compiler.truth(ast),
		readsRow: compiler.readsRow,
		readsId: compiler.readsId,
		reads: [...compiler.reads.values()],
	};
};

/** What a rule and the functions it calls are written with. */
export interface RuleLimits {
	readonly literals: ReadonlyArray<{
		readonly type: Literal;
		readonly value: string;
	}>;
	readonly patterns: ReadonlyArray<string>;
}

/** The expression a function returns, or `undefined` for one only the engine runs. */
const readable = (fn: SurrealFunction): Ast | undefined => {
	try {
		return bodyOf(fn).ast;
	} catch (error) {
		if (error instanceof Outside) return undefined;
		throw error;
	}
};

/** The literals and patterns of a rule: where its answer may change. */
export const limitsOf = (
	ast: Ast,
	functions: ReadonlyMap<string, SurrealFunction>,
): RuleLimits => {
	const literals: Array<{ type: Literal; value: string }> = [];
	const patterns: string[] = [];
	const called = new Set<string>();
	const walk = (node: Ast): void => {
		if (node.t === 'regex') patterns.push(node.v);
		if (node.t === 'lit') literals.push({ type: node.type, value: node.v });
		if (node.t === 'call') {
			const pattern = node.args[1];
			if (node.name === 'string::matches' && pattern?.t === 'lit')
				patterns.push(pattern.v);
			const fn = functions.get(node.name);
			if (fn !== undefined && !called.has(fn.name)) {
				called.add(fn.name);
				const body = readable(fn);
				if (body !== undefined) walk(body);
			}
		}
		for (const child of childrenOf(node)) walk(child);
	};
	walk(ast);
	return { literals, patterns };
};
