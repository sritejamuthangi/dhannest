# Shared expenses

How DhanNest splits bills, tracks who owes whom and settles up. All math lives in pure,
unit-tested functions in `src/core/services/splits` and works on integer minor units (never
floats). Balances are always kept **per currency**; amounts in different currencies are never
added together.

## Records

- **SharedExpense** — `totalAmount`, `payers[]` (`personId`, `paidAmount`), `splits[]`
  (`personId`, `owedAmount`), the `splitMode` and raw `splitInputs` used to compute the splits,
  an optional `groupId`, and an optional `accountId` (my account the money came from).
- **Settlement** — a payment `fromPersonId → toPersonId` of `amount` in `currency`, optionally
  inside a group (`groupId`) and optionally recorded in one of my accounts (`accountId`).
- **Person** — one record per friend. The record with `isSelf: true` is "me". Several self
  records (e.g. after merging devices) are treated as one person everywhere. Friends need a
  phone number or an email; both are normalized (digits without leading zeros, lowercase email)
  and duplicate contacts are rejected. "Me" may have neither.

Invariants enforced by the services and Zod schemas: payers sum exactly to the total, splits sum
exactly to the total, every amount is a non-negative safe integer, and every referenced person
exists.

## Split modes

Quick add and People use the same split editor. With one friend, four shortcuts cover **you paid,
split equally**, **you paid, they owe it all**, **they paid, split equally** and **they paid, you owe
it all**. With more people, choose the payer and split equally among everyone or only the others.
The latter uses an equal split with the payer excluded (zero input), so changing the total still
assigns the full amount to the others. Custom options support multiple payers and every mode below.
The preview always shows each person's **paid amount** and **share**, independently.

| Mode         | Input per person          | Result                                       |
| ------------ | ------------------------- | -------------------------------------------- |
| `equal`      | included or not           | total ÷ n                                    |
| `exact`      | owed amount (minor units) | must add up to the total                     |
| `percent`    | basis points (25% = 2500) | must add up to 100%                          |
| `shares`     | share count (e.g. 1.5)    | proportional to shares                       |
| `adjustment` | extra amount on top       | equal split of the rest, plus the adjustment |

Rounding uses the **largest-remainder method** with ties broken by input order, so results always
add up to the total and are deterministic: 10.00 split three ways is 3.34 + 3.33 + 3.33.

## From an expense to balances

1. **Per-expense net** for each person = paid − owed. Positive means others owe them.
2. **Pairwise debts inside one expense**: each debtor's net is allocated to the creditors in
   proportion to what they are owed. Integer rounding keeps both the row sums (each debtor pays
   exactly their net) and the column sums (each creditor receives exactly their net).

The canonical example (no group):

- A friend paid 20.00 for something split 10/10 → I owe them 10.00.
- I paid 10.00 for something where their share is 2.00 → they owe me 2.00.
- Net: **I owe them 8.00**.

## Groups: simplified debts

Inside a group, balances follow the group's **simplified debts**, the same as Splitwise's
"simplify debts":

1. Compute every member's net inside the group (expenses and settlements in that group).
2. Greedily match the largest debtor with the largest creditor (ties by id) until everyone is at
   zero. This yields at most n − 1 payments.

These suggested payments are the group's balances. Friend balances use them too, so recording the
suggested payments always brings everyone to zero, in the group and on every friend's page.
Without this, following the suggestions would leave leftover debts going round in a loop between
friends.

Example (the sample "Weekend trip"): Priya paid the 9,000 hotel and I paid the 1,800 cab, both
split three ways. Nets: me −1,800, Ravi −3,600, Priya +5,400. Simplified: Ravi pays Priya 3,600
and I pay Priya 1,800. Pairwise, Ravi would owe me 600 and I would owe Priya 2,400.

Balances are kept per **context**: outside groups, plus one context per group
(`balancesWithSelfByContext`). A friend's total balance is the sum of their contexts.

## Friend history and the "how we got here" breakdown

`personLedger` lists every expense and settlement involving me and a friend, oldest first, with a
running balance per currency. Expense lines use the pairwise effect. Where a group's simplified
debt between us differs from the sum of those pairwise effects, one **group adjustment** line
("Simplified in Weekend trip") is added after the group's latest activity, so the history always
ends at the real balance. The breakdown sums the same numbers: what they paid and my share, what
I paid and their share, settlements both ways, the group adjustment and the net.

## Settling up

A settlement from A to B reduces what A owes B. It never changes the original expenses.

- From a **group**, the payment belongs to that group. The sheet can be prefilled from a
  suggested payment.
- From a **friend's page**, pick where the payment applies: outside groups or one of your shared
  groups. "Use full balance" fills in the balance in that context, so every view stays consistent.
- If an account is chosen, a linked income/expense transaction is created in that account.

## Accounts and reports

Tap an expense in a friend's history, a group, or its linked Transactions row to open its details:
all contributions and shares, per-expense debts, creation/update times, and visible Edit/Delete
actions. Group-wide simplified balances can differ from the debts of a single expense. Editing
history can retain a deleted friend who already participated; new expenses require active friends.

- When I pay for a shared expense from one of my accounts, a linked expense transaction for the
  amount **I paid** is created, edited and deleted together with the expense. Linked transactions
  can't be edited on their own.
- Reports default to **my share** (what I actually consumed). The **cash paid** mode shows what
  left my accounts instead.

## Deleting

Deleting an expense or settlement is a soft delete with a 5-second Undo, and its linked
transaction is removed too. Deleting a group also deletes its expenses, settlements and their
linked transactions (all restored by Undo). Deleting a friend keeps their shared history; the UI
warns first when there is an open balance.
