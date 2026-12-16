import {
  DEFAULT_HOLE_DELIMITERS,
  analyze,
  analyzeSync,
  analyzeTargets,
  checkContent,
  holeDelimiters,
  lex
} from "./chunk-UQLDY37G.js";
import {
  AnalyzeError
} from "./chunk-RZEHGQLS.js";
import "./chunk-PZ5AY32C.js";

// src/analyze/check.ts
var SIMPLE = /^(?:string|bool|int|float|number|decimal|datetime|duration|uuid|record<[^<>|,\s]+>)$/u;
var simpleKind = (kind) => {
  if (kind === void 0) return void 0;
  const inner = /^option<(.*)>$/u.exec(kind)?.[1] ?? kind;
  return SIMPLE.test(inner) ? inner : void 0;
};
var acceptsNone = (use, kind) => use.kind === "field" && use.role !== "assign" ? true : use.kind !== "key" && kind !== void 0 && /^option<.*>$/u.test(kind);
var UNPRINTABLE = new RegExp(
  `[\\x00-\\x1f\\x7f${String.fromCharCode(8232, 8233)}]`,
  "gu"
);
var quoted = (name) => `\`${name.replace(/[\\`]/gu, "\\$&").replace(
  UNPRINTABLE,
  (char) => `\\u{${char.codePointAt(0).toString(16)}}`
)}\``;
var resolve = (use, detail) => {
  if (use.kind === "argument") {
    const args = Object.hasOwn(detail.functions, use.function) ? detail.functions[use.function] : void 0;
    if (args === void 0) return { kind: "unchecked" };
    return use.index < args.length ? { kind: "kind", text: args[use.index] } : {
      kind: "problem",
      code: "extraArgument",
      message: `passes argument ${use.index + 1} to \`${use.function}\`, which takes ${args.length === 1 ? "1 argument" : `${args.length} arguments`}`
    };
  }
  const table = Object.hasOwn(detail.tables, use.table) ? detail.tables[use.table] : void 0;
  if (table === void 0) return { kind: "unchecked" };
  if (use.kind === "key") return { kind: "kind", text: table.idKey };
  if (Object.hasOwn(table.fields, use.field)) {
    const field = table.fields[use.field];
    return {
      kind: "kind",
      text: field?.kind,
      rejectsNone: field?.rejectsNone === true
    };
  }
  if (use.field === "id")
    return { kind: "kind", text: `record<${use.table}>` };
  return table.acceptsUndeclared ? { kind: "kind", text: void 0 } : {
    kind: "problem",
    code: "undeclaredField",
    message: `${use.role === "assign" ? "assigns" : "compares"} ${quoted(use.field)} of ${quoted(use.table)}, which declares no such field`
  };
};
var checkUses = (uses, detail, schemaChanges) => {
  const problems = [];
  const binds = {};
  const rejectsNone = {};
  for (const [name, list2] of Object.entries(uses)) {
    const kinds = /* @__PURE__ */ new Set();
    let none = true;
    for (const use of list2) {
      const resolved = resolve(use, detail);
      if (resolved.kind === "problem") {
        problems.push({
          line: use.line,
          code: resolved.code,
          message: resolved.message
        });
        kinds.add(void 0);
      } else if (resolved.kind === "unchecked") kinds.add(void 0);
      else {
        kinds.add(simpleKind(resolved.text));
        if (!acceptsNone(use, resolved.text)) none = false;
        if (!schemaChanges && use.kind === "field" && use.role === "assign" && resolved.rejectsNone === true && resolved.text !== void 0 && !Object.hasOwn(rejectsNone, name))
          rejectsNone[name] = {
            table: use.table,
            field: use.field,
            kind: resolved.text
          };
      }
    }
    const [only] = kinds;
    if (kinds.size === 1 && only !== void 0)
      binds[name] = none ? `option<${only}>` : only;
  }
  return { problems, binds, rejectsNone };
};
var declaresField = (table, field) => field === "*" || field === "id" || Object.hasOwn(table.fields, field) || Object.keys(table.fields).some(
  (path) => path.startsWith(`${field}.`) || path.startsWith(`${field}[`)
);
var checkProjected = (projected, detail, schemaChanges) => schemaChanges ? [] : projected.flatMap(({ table, field, line }) => {
  const declared = Object.hasOwn(detail.tables, table) ? detail.tables[table] : void 0;
  return declared === void 0 || declared.acceptsUndeclared || declaresField(declared, field) ? [] : [
    {
      line,
      code: "undeclaredField",
      message: `selects ${quoted(field)} of ${quoted(table)}, which declares no such field`
    }
  ];
});
var checkFields = (fields, detail, schemaChanges) => schemaChanges ? [] : fields.flatMap(({ table, field, role, line }) => {
  const declared = Object.hasOwn(detail.tables, table) ? detail.tables[table] : void 0;
  return declared === void 0 || declared.acceptsUndeclared || declaresField(declared, field) ? [] : [
    {
      line,
      code: "undeclaredField",
      message: `${role === "assign" ? "assigns" : "compares"} ${quoted(field)} of ${quoted(table)}, which declares no such field`
    }
  ];
});
var holeStartsStatement = (sql, holes) => {
  const tokens = lex(sql, holeDelimiters(holes)).tokens;
  return tokens.some((token, i) => {
    const before = tokens[i - 1];
    return token.kind === "hole" && (before === void 0 || before.kind === "punct" && (before.value === ";" || before.value === "{"));
  });
};
var changesSchema = (sql, holes) => {
  const tokens = lex(sql, holeDelimiters(holes)).tokens;
  return tokens.some(
    (token, i) => token.kind === "word" && ["DEFINE", "ALTER", "REMOVE"].includes(token.value.toUpperCase()) && tokens[i + 1]?.kind === "word" && ["TABLE", "FIELD"].includes(
      (tokens[i + 1]?.value ?? "").toUpperCase()
    )
  );
};
var undeclared = (sql, declared, holes) => {
  const targets = analyzeTargets(lex(sql, holeDelimiters(holes)).tokens);
  const tables = /* @__PURE__ */ new Set([...declared.tables, ...targets.definedTables]);
  const functions = /* @__PURE__ */ new Set([
    ...declared.functions,
    ...targets.definedFunctions
  ]);
  const found = [];
  const check = (at, known, what, code) => {
    for (const [name, line] of at)
      if (!known.has(name))
        found.push({
          line,
          code,
          message: `${what} \`${name}\`, which the schema does not declare`
        });
  };
  check(targets.readAt, tables, "reads table", "undeclaredTable");
  check(targets.writtenAt, tables, "writes table", "undeclaredTable");
  check(
    targets.functionsAt,
    functions,
    "calls function",
    "undeclaredFunction"
  );
  return found.sort((a, b) => a.line - b.line);
};
var checkText = (sql, declared, holes, params) => {
  let analysis;
  try {
    analysis = analyzeSync(sql, { ...holes !== void 0 && { holes } });
  } catch (error) {
    if (error instanceof AnalyzeError) return { kind: "refused", error };
    throw error;
  }
  if (declared === void 0)
    return { kind: "analysed", analysis, problems: [] };
  const detail = declared.detail;
  const schemaChanges = detail !== void 0 && changesSchema(sql, holes);
  const checked = detail === void 0 ? void 0 : checkUses(analysis.uses, detail, schemaChanges);
  const fieldsUnknown = schemaChanges || holeStartsStatement(sql, holes);
  const content = checkContent(
    analysis.content ?? [],
    fieldsUnknown ? void 0 : detail,
    params
  );
  if (content.length)
    analysis = {
      ...analysis,
      diagnostics: [...analysis.diagnostics, ...content].sort(
        (a, b) => a.offset - b.offset
      )
    };
  const problems = [
    ...undeclared(sql, declared, holes),
    ...checked?.problems ?? [],
    ...detail === void 0 ? [] : [
      ...checkProjected(
        analysis.projected,
        detail,
        fieldsUnknown
      ),
      ...checkFields(analysis.fields, detail, fieldsUnknown)
    ]
  ].sort((a, b) => a.line - b.line);
  return {
    kind: "analysed",
    analysis,
    problems,
    ...checked !== void 0 && {
      binds: checked.binds,
      rejectsNone: checked.rejectsNone
    }
  };
};
var compareProblems = (a, b) => a.name !== b.name ? a.name < b.name ? -1 : 1 : a.line !== b.line ? a.line - b.line : (a.column ?? 0) !== (b.column ?? 0) ? (a.column ?? 0) - (b.column ?? 0) : a.text < b.text ? -1 : a.text > b.text ? 1 : 0;
var schemaProblems = (texts, declared, options = {}) => {
  const found = /* @__PURE__ */ new Map();
  const add = (name, line, column, code, message) => {
    const text2 = `${name}:${line}${column === void 0 ? "" : `:${column}`}: ${message} (${code})`;
    if (!found.has(text2))
      found.set(text2, {
        name,
        line,
        ...column !== void 0 && { column },
        code,
        message,
        text: text2
      });
  };
  for (const { name, sql, params } of texts) {
    if (name === "") {
      add(name, 1, void 0, "unnamed", "a text has no name");
      continue;
    }
    const checked = checkText(sql, declared, options.holes, params);
    if (checked.kind === "refused") {
      const { line, column, code, message } = checked.error;
      add(name, line, column, code, message);
      continue;
    }
    for (const problem of checked.problems)
      add(name, problem.line, void 0, problem.code, problem.message);
    for (const diagnostic of checked.analysis.diagnostics)
      if (diagnostic.severity === "error" || options.requireVerifiedContent && diagnostic.code === "unverifiedContent")
        add(
          name,
          diagnostic.line,
          diagnostic.column,
          diagnostic.code,
          diagnostic.message
        );
  }
  return [...found.values()].sort(compareProblems);
};

// src/analyze/pin.ts
import { Data } from "effect";
var PinnedStatementsError = class extends Data.TaggedError(
  "PinnedStatementsError"
) {
};
var SEGMENT = /^[A-Za-z0-9_-]+$/u;
var EXTENSION = ".surql";
var byPath = (a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
var pins = (statements) => {
  const problems = [];
  const names = /* @__PURE__ */ new Set();
  const paths = /* @__PURE__ */ new Map();
  const files = [];
  for (const { name, sql } of statements) {
    const quoted2 = JSON.stringify(name);
    if (name === "") {
      const message = "a statement has no name";
      problems.push({ kind: "unnamed", name, message, text: message });
      continue;
    }
    if (names.has(name)) {
      const message = `statement ${quoted2} is pinned twice`;
      problems.push({ kind: "duplicate", name, message, text: message });
      continue;
    }
    names.add(name);
    const bad = name.split(".").filter((segment) => !SEGMENT.test(segment));
    if (bad.length > 0) {
      const message = `statement ${quoted2} has a name segment that is empty or not letters, digits, _ and -`;
      problems.push({ kind: "segment", name, message, text: message });
      continue;
    }
    const path = `${name.split(".").join("/")}${EXTENSION}`;
    const other = paths.get(path.toLowerCase());
    if (other !== void 0) {
      const message = `statements ${JSON.stringify(other)} and ${quoted2} both pin to ${path}, ignoring case`;
      problems.push({ kind: "path", name, path, message, text: message });
      continue;
    }
    paths.set(path.toLowerCase(), name);
    files.push({ path, name, content: `${sql}
` });
  }
  if (problems.length > 0)
    throw new PinnedStatementsError({
      problems,
      message: problems.map((problem) => problem.text).join("\n")
    });
  return files.sort(byPath);
};
var renderPinnedStatements = (statements) => pins(statements).map(({ path, content }) => ({ path, content }));
var pinnedStatementProblems = (statements, files) => {
  const expected = pins(statements);
  const onDisk = new Map(
    files.filter((file) => file.path.endsWith(EXTENSION)).map((file) => [file.path, file.content])
  );
  const drift = [];
  for (const pin of expected) {
    const content = onDisk.get(pin.path);
    if (content === void 0)
      drift.push({ path: pin.path, name: pin.name, kind: "missing" });
    else if (content !== pin.content)
      drift.push({ path: pin.path, name: pin.name, kind: "changed" });
    onDisk.delete(pin.path);
  }
  for (const path of onDisk.keys()) drift.push({ path, kind: "stale" });
  return drift.sort(byPath);
};

// src/analyze/render.ts
import { Data as Data2, Effect } from "effect";
var STATEMENTS_MARK = "// Generated by effect-surrealkit from SurrealQL files. Do not edit.";
var NAME = /^[A-Za-z_][A-Za-z0-9_]*$/u;
var RESERVED = new Set(
  "await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield arguments eval".split(" ")
);
var StatementModulesError = class extends Data2.TaggedError(
  "StatementModulesError"
) {
};
var checkName = (name, what, seen) => {
  if (!NAME.test(name)) {
    return `${what} is not a JavaScript identifier of letters, digits and underscores`;
  }
  if (RESERVED.has(name)) return `${what} is a reserved word`;
  const folded = name.toLowerCase();
  const other = seen.get(folded);
  if (other !== void 0) {
    return `${what} differs only in case from ${JSON.stringify(other)}`;
  }
  seen.set(folded, name);
  return void 0;
};
var templateLiteral = (text2) => `\`${text2.replace(/\\/gu, "\\\\").replace(/`/gu, "\\`").replace(/\$\{/gu, "\\${").replace(/\r/gu, "\\r")}\``;
var list = (values) => `[${values.map((value) => JSON.stringify(value)).join(", ")}]`;
var scopesField = (scopes) => `{ ${Object.entries(scopes).map(
  ([hole, scope]) => `${JSON.stringify(hole)}: { bound: ${list(scope.bound)}, binds: ${list(scope.binds)} }`
).join(", ")} }`;
var lines = (throwsAt) => {
  const entries = Object.entries(throwsAt);
  return entries.length === 0 ? "{}" : `{ ${entries.map(([message, at]) => `${JSON.stringify(message)}: [${at.join(", ")}]`).join(", ")} }`;
};
var useEntry = (use) => use.kind === "argument" ? `{ kind: "argument", function: ${JSON.stringify(use.function)}, index: ${use.index}, line: ${use.line} }` : use.kind === "key" ? `{ kind: "key", table: ${JSON.stringify(use.table)}, line: ${use.line} }` : `{ kind: "field", table: ${JSON.stringify(use.table)}, field: ${JSON.stringify(use.field)}, ${use.role === void 0 ? "" : `role: ${JSON.stringify(use.role)}, `}line: ${use.line} }`;
var usesField = (uses) => `{ ${Object.entries(uses).map(
  ([name, list2]) => `${JSON.stringify(name)}: [${list2.map(useEntry).join(", ")}]`
).join(", ")} }`;
var rejectsNoneField = (fields) => `{ ${Object.entries(fields).map(
  ([name, at]) => `${JSON.stringify(name)}: { table: ${JSON.stringify(at.table)}, field: ${JSON.stringify(at.field)}, kind: ${JSON.stringify(at.kind)} }`
).join(", ")} }`;
var bindsField = (binds) => `{ ${Object.entries(binds).map(
  ([name, kind]) => `${JSON.stringify(name)}: ${JSON.stringify(kind)}`
).join(", ")} }`;
var linesOf = (text2) => text2.split(/\r\n|[\n\r\u2028\u2029]/u);
var commentSafe = (line) => line.replaceAll("*/", "*\\/").replace(/(^|\s)@/gu, "$1\\@");
var docComment = (analysis, title, holes) => {
  const first = lex(analysis.sql, holeDelimiters(holes)).tokens[0];
  const body = analysis.sql.slice(first?.start ?? 0);
  const longest = Math.max(
    0,
    ...[...`${analysis.comment}
${body}
${title}`.matchAll(/`+/gu)].map(
      ([run]) => run.length
    )
  );
  const fence = "`".repeat(Math.max(3, longest + 1));
  const prose = (text2) => linesOf(text2).map((line) => commentSafe(line).trimEnd());
  const lines2 = [
    ...analysis.comment === "" ? [] : [...prose(analysis.comment), ""],
    `${fence}surql`,
    ...linesOf(body).map(commentSafe),
    fence,
    "",
    ...prose(title)
  ];
  return [
    "/**",
    ...lines2.map((line) => line === "" ? " *" : ` * ${line}`),
    " */"
  ].join("\n");
};
var renderConstant = (scope, name, analysis, binds, rejectsNone, holes) => {
  const file = `${scope}/${name}.surql`;
  const complete = analysis.kind === "part" && analysis.holes.length === 0;
  const what = complete ? "part" : analysis.holes.length > 0 ? "template" : "fragment";
  const fields = [
    `name: ${JSON.stringify(`${scope}.${name}`)}`,
    `source: ${JSON.stringify(file)}`,
    ...complete ? [] : [`kind: ${JSON.stringify(analysis.kind)}`],
    `sql: ${templateLiteral(analysis.sql)}`,
    ...complete ? [] : [`holes: ${list(analysis.holes)}`],
    `free: ${list(analysis.free)}`,
    `defines: ${list(analysis.defines)}`,
    ...complete ? [] : [`provisional: ${analysis.provisional}`],
    ...analysis.holes.length > 0 ? [`scopes: ${scopesField(analysis.holeScopes)}`] : [],
    `slots: ${analysis.slots}`,
    `throws: ${list(analysis.throws)}`,
    `throwsAt: ${lines(analysis.throwsAt)}`,
    ...complete ? [
      `tables: { read: ${list(analysis.tables.read)}, written: ${list(analysis.tables.written)} }`,
      `functions: ${list(analysis.functions)}`,
      ...analysis.openTargets ? ["openTargets: true"] : [],
      ...Object.keys(analysis.uses).length > 0 ? [`uses: ${usesField(analysis.uses)}`] : [],
      ...binds !== void 0 && Object.keys(binds).length > 0 ? [`binds: ${bindsField(binds)}`] : [],
      ...rejectsNone !== void 0 && Object.keys(rejectsNone).length > 0 ? [`rejectsNone: ${rejectsNoneField(rejectsNone)}`] : []
    ] : []
  ];
  return [
    docComment(analysis, `\`${file}\`: a ${what}.`, holes),
    `export const ${name} = ${complete ? "$statement.part" : "$analyze.text"}({`,
    ...fields.map((field) => `	${field},`),
    "} as const);"
  ].join("\n");
};
var renderStatementModulesSync = (input) => {
  const problems = [];
  const warnings = [];
  const byScope = /* @__PURE__ */ new Map();
  const imports = /* @__PURE__ */ new Map();
  const scopes = /* @__PURE__ */ new Map();
  const names = /* @__PURE__ */ new Map();
  const sources = input.scopes.flatMap(
    (scope) => scope.files.map((file) => ({
      scope: scope.name,
      declared: scope.declared,
      name: file.name,
      sql: file.sql
    }))
  );
  for (const source of sources.sort(
    (a, b) => a.scope === b.scope ? a.name < b.name ? -1 : 1 : a.scope < b.scope ? -1 : 1
  )) {
    const file = `${source.scope}/${source.name}.surql`;
    if (!byScope.has(source.scope)) {
      const problem2 = checkName(
        source.scope,
        `scope ${JSON.stringify(source.scope)}`,
        scopes
      );
      if (problem2 !== void 0) {
        problems.push({
          kind: "scope",
          scope: source.scope,
          message: problem2,
          text: `${source.scope}: ${problem2}`
        });
        continue;
      }
      byScope.set(source.scope, []);
    }
    const seen = names.get(source.scope) ?? /* @__PURE__ */ new Map();
    names.set(source.scope, seen);
    const problem = checkName(
      source.name,
      `file name ${JSON.stringify(source.name)}`,
      seen
    );
    if (problem !== void 0) {
      problems.push({
        kind: "name",
        scope: source.scope,
        file: source.name,
        message: problem,
        text: `${file}: ${problem}`
      });
      continue;
    }
    const checked = checkText(source.sql, source.declared, input.holes);
    if (checked.kind === "refused") {
      const { error } = checked;
      problems.push({
        kind: "analysis",
        scope: source.scope,
        file: source.name,
        line: error.line,
        column: error.column,
        code: error.code,
        message: error.message,
        text: `${file}:${error.line}:${error.column}: ${error.message}`
      });
      continue;
    }
    const { analysis, binds, rejectsNone } = checked;
    for (const problem2 of checked.problems)
      problems.push({
        kind: "undeclared",
        scope: source.scope,
        file: source.name,
        line: problem2.line,
        message: problem2.message,
        text: `${file}:${problem2.line}: ${problem2.message}`
      });
    for (const diagnostic of analysis.diagnostics) {
      const at = {
        scope: source.scope,
        file: source.name,
        line: diagnostic.line,
        column: diagnostic.column,
        code: diagnostic.code,
        message: diagnostic.message,
        text: `${file}:${diagnostic.line}:${diagnostic.column}: ${diagnostic.message} (${diagnostic.code})`
      };
      if (diagnostic.severity === "error")
        problems.push({ kind: "analysis", ...at });
      else warnings.push(at);
    }
    const used = imports.get(source.scope) ?? /* @__PURE__ */ new Set();
    used.add(
      analysis.kind === "part" && analysis.holes.length === 0 ? "statement" : "analyze"
    );
    imports.set(source.scope, used);
    const constants = byScope.get(source.scope) ?? [];
    constants.push(
      renderConstant(
        source.scope,
        source.name,
        analysis,
        binds,
        rejectsNone,
        input.holes
      )
    );
    byScope.set(source.scope, constants);
  }
  if (problems.length > 0) {
    const unique = /* @__PURE__ */ new Map();
    for (const problem of problems)
      if (!unique.has(problem.text)) unique.set(problem.text, problem);
    throw new StatementModulesError({
      problems: [...unique.values()],
      message: [...unique.keys()].join("\n")
    });
  }
  const files = [];
  for (const [scope, constants] of byScope) {
    const used = imports.get(scope) ?? /* @__PURE__ */ new Set();
    files.push({
      path: `${scope}/statements.ts`,
      content: [
        STATEMENTS_MARK,
        "",
        ...used.has("analyze") ? ['import * as $analyze from "effect-surrealkit/analyze";'] : [],
        ...used.has("statement") ? [
          'import * as $statement from "effect-surrealkit/statement";'
        ] : [],
        "",
        constants.join("\n\n"),
        ""
      ].join("\n")
    });
  }
  const extension = input.importExtension ?? ".js";
  files.push({
    path: "index.ts",
    content: [
      STATEMENTS_MARK,
      "",
      ...[...byScope.keys()].map(
        (scope) => `export * as ${scope} from "./${scope}/statements${extension}";`
      ),
      ""
    ].join("\n")
  });
  return { files, warnings };
};
var renderStatementModules = (input) => Effect.suspend(() => {
  try {
    return Effect.succeed(renderStatementModulesSync(input));
  } catch (error) {
    if (error instanceof StatementModulesError)
      return Effect.fail(error);
    throw error;
  }
});

// src/analyze/text.ts
import { Data as Data3, Effect as Effect2 } from "effect";
var text = (options) => options;
var FillError = class extends Data3.TaggedError("FillError") {
};
var sqlOf = (value) => typeof value === "string" ? value : value.sql;
var fill = (template, fills, options = {}) => Effect2.suspend(() => {
  try {
    return Effect2.succeed(fillSync(sqlOf(template), fills, options));
  } catch (error) {
    if (error instanceof FillError) return Effect2.fail(error);
    throw error;
  }
});
var lexed = (sql, holes, what, hole) => {
  try {
    return lex(sql, holes).tokens;
  } catch (error) {
    if (error instanceof AnalyzeError) {
      throw new FillError({
        code: error.code,
        message: `${what}: ${error.message} at ${error.line}:${error.column}`,
        ...hole !== void 0 && { hole }
      });
    }
    throw error;
  }
};
var fillSync = (template, fills, options) => {
  let holes;
  try {
    holes = holeDelimiters(options.holes);
  } catch (error) {
    if (error instanceof AnalyzeError) {
      throw new FillError({ code: error.code, message: error.message });
    }
    throw error;
  }
  const tokens = lexed(template, holes, "the template");
  const used = tokens.filter((token) => token.kind === "hole");
  const names = new Set(used.map((token) => token.value));
  for (const name of Object.keys(fills).sort()) {
    if (!names.has(name)) {
      throw new FillError({
        code: "unknownHole",
        message: `the template has no hole ${name}`,
        hole: name
      });
    }
  }
  const texts = /* @__PURE__ */ new Map();
  for (const name of [...names].sort()) {
    const value = fills[name];
    if (value === void 0) {
      throw new FillError({
        code: "missingFill",
        message: `no fill for the hole ${name}`,
        hole: name
      });
    }
    const sql = sqlOf(value);
    const own = lexed(
      sql,
      holes,
      `the fill for ${name}`,
      name
    );
    const first = own[0];
    const last = own[own.length - 1];
    if (first === void 0 || last === void 0) {
      throw new FillError({
        code: "emptyFill",
        message: `the fill for ${name} is empty`,
        hole: name
      });
    }
    const nested = own.find((token) => token.kind === "hole");
    if (nested !== void 0 && options.allowHoles !== true) {
      throw new FillError({
        code: "nestedHole",
        message: `the fill for ${name} still has the hole ${nested.value}`,
        hole: name
      });
    }
    texts.set(name, sql.slice(first.start, last.end));
  }
  let out = "";
  let at = 0;
  for (const token of used) {
    out += template.slice(at, token.start) + (texts.get(token.value) ?? "");
    at = token.end;
  }
  return out + template.slice(at);
};
export {
  AnalyzeError,
  DEFAULT_HOLE_DELIMITERS,
  FillError,
  PinnedStatementsError,
  STATEMENTS_MARK,
  StatementModulesError,
  analyze,
  analyzeSync,
  fill,
  pinnedStatementProblems,
  renderPinnedStatements,
  renderStatementModules,
  renderStatementModulesSync,
  schemaProblems,
  text
};
//# sourceMappingURL=analyze.js.map