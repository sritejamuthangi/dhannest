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

## Sharing a group with a link

**Share group** on a group's page builds a snapshot of that group only and puts it in a link:

```
https://<site>/app/people#group=1.<payload>     payload = base64url(zlib(canonical JSON))
```

- **What travels:** the group (name, currency, icon, color, members), each member's display name
  and avatar color, and the group's expenses and settlements, deletions included (tombstones).
  Never accounts (`accountId` is always `null`, and a file that carries one is rejected), budgets,
  other transactions, or anyone's phone number or email.
- **Where it travels:** in the URL fragment. Browsers never send fragments to a server, and the
  app removes it from the address bar as soon as it is read. The link has no language prefix, so
  friends open it in their own language (offline too, through the launcher). Anyone who has the
  link can read the group, so the sheet asks you to send it to members only. Nothing is created
  until you tap **Create link**, and you choose the name other members see for you.
- **Format:** `dhannest-group` version 1 (`src/core/domain/shared-group.ts`), validated with Zod.
  Payloads up to 512 KiB, decoded JSON up to 8 MiB (checked while inflating, so a zip bomb can't
  exhaust memory), 500 people, 10,000 expenses and 10,000 settlements. Newer formats or records
  fail with `newerVersion`, anything malformed with `invalid`. QR codes are offered for links
  short enough to scan reliably.

Opening a link shows a preview first: members, number of expenses, totals and the last change.
The first time, you choose **which member you are**; that record becomes one of your "self"
records on this device. Nothing is uploaded.

Importing (`sharing.importFile`) is one atomic unit of work:

- People this device doesn't know are created without contact details; former members are created
  as deleted, so they only label history. Local names are never overwritten, and current members
  are always alive here.
- Group info, expenses and settlements use record-level last-write-wins on `updatedAt`. At the same
  instant the larger canonical content wins, so every device picks the same version in any order.
  Deletions travel as tombstones. Importing the same link twice changes nothing.
- Personal fields stay on this device: an expense paid from one of my accounts keeps that account
  and its linked cash entry follows the new amounts.
- A group that is new, or deleted on this device, is taken from the link as it is (deleting a
  group and opening a link restores it with its history).
- Records outside the group are never touched, even if a crafted file reuses their ids.

A link is a snapshot: after changes, send a new one. Opening it merges both sides' changes, so
members can also send links back.

## Live groups (Google Drive)

**Share group** can also run live: the group travels as one JSON file in the owner's Google Drive
(`drive.file` scope), and every device keeps syncing it by pull → merge → push (read → merge → write
back only if changed). Sync runs are serialised per group; a missing file ends the connection and the
local copy is kept.

Members get access through an email invite (which emails them an invite link plus a QR code) or by
picking the file in the Google Picker; the pick is what lets the app open a file someone else owns.
Inside a group, "me" is still the group's own member record, so joining still asks who you are.

If the owner stops sharing, members keep their copy and stop syncing; the group page shows the last
error until they reconnect.

### "Me" inside a group

A group shared with me knows me by the member id it already had (for the sender I was a friend).
Inside a group, new expenses, splits and settlements always use **the group's own member record
for me** (`groupSelfId`); the services map any other self id to it, and group members can't
contain me twice. Other members therefore always see one person, and suggested payments still
settle everyone. Outside groups the oldest self record (`primarySelf`) is used.

Categories travel with expenses. A category that only exists on another member's device shows as
uncategorized here (reports count it that way), and editing the expense keeps it.
