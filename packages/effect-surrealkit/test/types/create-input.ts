import { Schema, type Types } from 'effect';
import {
	create,
	createInput,
	object,
	param,
} from '../../src/statement/index.js';
import { PersonTable } from '../golden/example/index.js';
import { PaymentTable, WalletId } from '../golden/scripts/index.js';

const input = createInput(PaymentTable, 'amount');
export const exact: Types.Equals<
	typeof input.Type,
	{ readonly amount: number }
> = true;
const amount = param('amount', input);
const wallet = param('wallet', WalletId);
const key = param('key', Schema.String);
// @ts-expect-error the client supplies only the amount
export const extra: typeof input.Type = { amount: 5, key: 'extra' };
// @ts-expect-error a result-only record ID cannot be projected
createInput(PaymentTable, 'id');
create(PaymentTable).content(
	// @ts-expect-error a transaction still needs to provide the key
	object({ amount: param('price', Schema.Number), wallet }),
);
create(PaymentTable).content(
	// @ts-expect-error the guarded write cannot use a key string as the wallet
	object({ amount: param('price', Schema.Number), key, wallet: key }),
);
// @ts-expect-error a projected object cannot stand in for the complete record
create(PaymentTable).content(amount);
const optional = createInput(PersonTable, 'nickname', 'bio');
export const omitted: typeof optional.Type = { nickname: undefined, bio: null };
// @ts-expect-error required nullable is not optional
export const missing: typeof optional.Type = {};
