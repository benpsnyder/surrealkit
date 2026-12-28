-- What SurrealDB 4.0 added to kinds: named types, days, sized numbers and
-- the names of the parts of a record id.
DEFINE TYPE line_text AS string ASSERT string::len(string::trim($value)) > 0 ASSERT string::len($value) <= 12 COMMENT 'one line';
DEFINE TYPE mood AS 'calm' | 'loud';
DEFINE TYPE weight AS { grams: i32, side: 'left' | 'right' } ASSERT $value.grams > 0;
DEFINE TYPE label AS { text: line_text, mood: option<mood> };
DEFINE TYPE hour AS u8 ASSERT $value < 24;
DEFINE TYPE hours AS array<hour> ASSERT array::len(array::distinct($value)) = array::len($value);
DEFINE TYPE seal AS string ASSERT string::len($value) = 64 AND $value = crypto::sha256($value);

DEFINE TABLE visit SCHEMAFULL;
DEFINE FIELD id ON visit TYPE [place: string, number: int];
DEFINE FIELD title ON visit TYPE line_text;
DEFINE FIELD note ON visit TYPE option<line_text> ASSERT $value != 'none';
DEFINE FIELD day ON visit TYPE date ASSERT $value >= <date> '2020-01-01';
DEFINE FIELD until ON visit TYPE option<date> ASSERT $value >= day;
DEFINE FIELD label ON visit TYPE label;
DEFINE FIELD weights ON visit TYPE array<weight> ASSERT math::sum($value.grams) <= 100;
DEFINE FIELD open ON visit TYPE hours;
DEFINE FIELD first ON visit TYPE hour | mood;
DEFINE FIELD seal ON visit TYPE option<seal>;
DEFINE FIELD tiny ON visit TYPE i8;
DEFINE FIELD small ON visit TYPE i16;
DEFINE FIELD byte ON visit TYPE u8 ASSERT $value != 7;
DEFINE FIELD port ON visit TYPE u16;
DEFINE FIELD count ON visit TYPE u32 ASSERT $value >= 1;
DEFINE FIELD total ON visit TYPE u64;
DEFINE FIELD ratio ON visit TYPE f32 ASSERT $value >= 0 AND $value <= 1;

DEFINE FUNCTION fn::next($hour: hour, $day: date) -> date { RETURN $day };
