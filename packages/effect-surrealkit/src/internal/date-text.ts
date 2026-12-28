/** The text of a `date`, without the SDK: the emitter reads it too. */
const TEXT =
	/^([+-]?)([0-9]{4,})-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$|^-?infinity$/;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Whether a text is a day as the engine prints it, and one the calendar has. */
export const isDateText = (text: string): boolean => {
	const parts = TEXT.exec(text);
	if (parts === null) return false;
	const [, sign, digits, month, day] = parts;
	if (digits === undefined) return true;
	// Four digits, or as many as the year has with its sign.
	if (
		digits.length > 4 ? sign === '' || digits.startsWith('0') : sign === '+'
	)
		return false;
	const year = Number(digits);
	if (sign === '-' && year === 0) return false;
	// The years -262143 to 262142, less the days that are the infinities.
	if (year > 262_141) return false;
	const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
	const last = month === '02' && leap ? 29 : (DAYS[Number(month) - 1] ?? 0);
	return Number(day) <= last;
};
