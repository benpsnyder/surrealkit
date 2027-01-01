-- ASSERT rules of every shape the generator puts into a codec, and of every
-- reason it leaves one to the engine.
DEFINE FUNCTION fn::is_day($day: string) {
	RETURN string::matches($day, '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') AND string::is_datetime(string::concat($day, 'T00:00:00'), '%Y-%m-%dT%H:%M:%S')
};
DEFINE FUNCTION fn::label($year: int, $number: int) {
	RETURN string::concat(<string> $year, '-', (IF $number < 10 { '0' } ELSE { '' }), <string> $number)
};
DEFINE FUNCTION fn::even($parts: array<{ side: 'left' | 'right', units: int }>) {
	RETURN math::sum($parts[WHERE side = 'left'].units) = math::sum($parts[WHERE side = 'right'].units)
};
DEFINE FUNCTION fn::known($shelf: string) {
	LET $found = (SELECT VALUE id FROM shelf WHERE code = $shelf);
	RETURN array::len($found) = 1
};

DEFINE TABLE shelf SCHEMAFULL;
DEFINE FIELD id ON shelf TYPE [string, int];
DEFINE FIELD code ON shelf TYPE string ASSERT string::matches($value, '^[a-z][a-z0-9/._-]{0,15}$') AND $value = record::id($this.id)[0];
DEFINE FIELD row ON shelf TYPE int ASSERT $value = record::id($this.id)[1] AND $value >= 1 AND $value <= 40;

DEFINE TABLE loan SCHEMAFULL;
-- One value: patterns, length, whitespace, numbers, times.
DEFINE FIELD title ON loan TYPE string ASSERT string::len(string::trim($value)) > 0 AND string::len($value) <= 20;
DEFINE FIELD mark ON loan TYPE option<string> ASSERT $value = NONE OR string::matches($value, '^x.y$') AND $value != 'x-y';
DEFINE FIELD weight ON loan TYPE float ASSERT $value >= 0.5;
DEFINE FIELD price ON loan TYPE decimal ASSERT $value >= 0dec AND $value < 100.5dec;
DEFINE FIELD term ON loan TYPE duration ASSERT $value >= 1h AND $value <= 4w;
DEFINE FIELD copies ON loan TYPE int ASSERT $value > 0 AND ($value < 10 OR $value = 12);
DEFINE FIELD note ON loan TYPE string | null ASSERT $value = NULL OR string::len($value) >= 2;
-- Several fields of one row.
DEFINE FIELD day_from ON loan TYPE string ASSERT fn::is_day($value);
DEFINE FIELD day_to ON loan TYPE option<string> ASSERT $value = NONE OR fn::is_day($value) AND $value >= day_from;
DEFINE FIELD year ON loan TYPE int;
DEFINE FIELD number ON loan TYPE int ASSERT $value >= 1 AND $value <= 16 AND label = fn::label(year, $value);
DEFINE FIELD label ON loan TYPE string;
DEFINE FIELD state ON loan TYPE 'open' | 'closed' DEFAULT 'open' ASSERT ($value = 'closed') = ($this.closing != NONE);
DEFINE FIELD opened ON loan TYPE datetime READONLY;
DEFINE FIELD closed ON loan TYPE option<datetime> ASSERT $value > $this.opened;
-- Nested fields.
DEFINE FIELD closing ON loan TYPE option<object>;
DEFINE FIELD closing.by ON loan TYPE string ASSERT string::len(string::trim($value)) > 0;
DEFINE FIELD closing.fee ON loan TYPE int ASSERT $value <= $this.closing.limit;
DEFINE FIELD closing.limit ON loan TYPE int DEFAULT 5;
-- Unions of objects, and lists.
DEFINE FIELD plan ON loan TYPE { kind: 'daily', times: int } | { kind: 'monthly', day: 'last' | int, months: option<array<int>> } ASSERT $value.kind != 'monthly' OR ($value.day = 'last' OR $value.day >= 1 AND $value.day <= 28) AND array::len($value.months ?? []) <= 12;
DEFINE FIELD parts ON loan TYPE array<{ side: 'left' | 'right', units: int }> ASSERT fn::even($value);
DEFINE FIELD kinds ON loan TYPE array<{ kind: string, count: int }> ASSERT array::len(array::distinct($value.kind)) = array::len($value) AND array::len($value[WHERE !string::matches(kind, '^[a-z]+$') OR count < 1]) = 0;
DEFINE FIELD tags ON loan TYPE array<string> ASSERT array::all($value, |$tag: string| string::len($tag) > 1);
DEFINE FIELD lines ON loan TYPE array<object>;
DEFINE FIELD OVERWRITE lines.* ON loan TYPE object;
DEFINE FIELD lines.*.sku ON loan TYPE string ASSERT string::matches($value, '^[A-Z]{2}$');
DEFINE FIELD lines.*.amount ON loan TYPE int ASSERT $value <= $this.copies;
DEFINE FIELD slug ON loan TYPE string VALUE string::lowercase($value) ASSERT string::matches($value, '^[a-z]+$');
-- The id of a table that another schema defines.
DEFINE FIELD lender ON loan TYPE record<reader> ASSERT record::id($value)[0] = $this.label;
-- What only the engine can judge.
DEFINE FIELD revision ON loan TYPE int ASSERT $value >= 1 AND $value = ($before ?? 0) + 1;
DEFINE FIELD shelf_code ON loan TYPE string ASSERT fn::known($value);
DEFINE FIELD owner ON loan TYPE string ASSERT $value = <string> $auth.id;
DEFINE FIELD digest ON loan TYPE string ASSERT string::matches($value, '^[0-9a-f]{64}$') AND $value = crypto::sha256(title);

-- Places a rule can stand at, besides a plain field.
DEFINE TABLE parcel SCHEMAFULL;
-- The engine asks the rule of an id when it creates the record, and not again.
DEFINE FIELD id ON parcel TYPE string ASSERT string::len(record::id($value)) <= 8 AND record::id($value) != $this.code;
DEFINE FIELD code ON parcel TYPE string;
-- A child of a type that is written out.
DEFINE FIELD size ON parcel TYPE { kind: string, unit: string };
DEFINE FIELD OVERWRITE size.kind ON parcel TYPE string ASSERT $value IN ['small', 'large'];
DEFINE FIELD OVERWRITE size.unit ON parcel TYPE string ASSERT string::len($value) <= 2 AND $value != 'xx';
DEFINE FIELD hint ON parcel TYPE option<{ kind: string }>;
DEFINE FIELD OVERWRITE hint.kind ON parcel TYPE string ASSERT string::len($value) <= 3;
DEFINE FIELD boxes ON parcel TYPE array<{ kind: string }>;
DEFINE FIELD OVERWRITE boxes.*.kind ON parcel TYPE string ASSERT string::len($value) <= 3;
DEFINE FIELD labels ON parcel TYPE array<string> DEFAULT [] ASSERT $value ALLINSIDE ['fragile', 'express'];
-- Elements of a set, and elements that may be missing.
DEFINE FIELD colours ON parcel TYPE set<string>;
DEFINE FIELD OVERWRITE colours.* ON parcel TYPE string ASSERT string::len($value) < 8;
DEFINE FIELD marks ON parcel TYPE object;
DEFINE FIELD marks.held ON parcel TYPE set<string>;
DEFINE FIELD OVERWRITE marks.held.* ON parcel TYPE string ASSERT $value != $this.code;
DEFINE FIELD counts ON parcel TYPE array<option<int>>;
DEFINE FIELD OVERWRITE counts.* ON parcel TYPE option<int> ASSERT $value > 1;
DEFINE FIELD least ON parcel TYPE int;
DEFINE FIELD steps ON parcel TYPE array<option<int>>;
DEFINE FIELD OVERWRITE steps.* ON parcel TYPE option<int> ASSERT $value > $this.least;
-- NaN is the greatest number.
DEFINE FIELD share ON parcel TYPE float ASSERT $value <= 0.5f;
-- What the engine computes or supplies before it asks.
DEFINE FIELD name ON parcel TYPE string VALUE string::trim($value) ASSERT string::len($value) <= 3;
DEFINE FIELD grade ON parcel TYPE string VALUE string::lowercase($value) ASSERT $value IN ['a', 'b'];
DEFINE FIELD wrap ON parcel TYPE object VALUE { text: string::trim($value.text) };
DEFINE FIELD wrap.text ON parcel TYPE string ASSERT string::len($value) <= 3;
DEFINE FIELD weight ON parcel TYPE int DEFAULT 5;
DEFINE FIELD filled ON parcel TYPE int ASSERT $value < $this.weight;
DEFINE FIELD maker ON parcel TYPE string READONLY;
DEFINE FIELD buyer ON parcel TYPE string ASSERT $value != maker;

-- The ends of a relation.
DEFINE TABLE sent TYPE RELATION IN parcel OUT parcel SCHEMAFULL;
DEFINE FIELD OVERWRITE in ON sent TYPE record<parcel> ASSERT $value != $this.out;
DEFINE FIELD OVERWRITE out ON sent TYPE record<parcel> ASSERT record::id($value) != 'none';
DEFINE FIELD note ON sent TYPE string ASSERT $value != record::id($this.in);
