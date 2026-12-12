# Two-account isolation test

Status: prepared, not executed with two signed-in accounts.

The check is `scripts/certification/two-account-isolation.mjs`.

It signs in account A and account B, then asks whether either session can read the other account's rows in `profiles`, `watchlists`, `watchlist_tokens`, `hera_personal_memory`, and `membership_accounts`.

Required environment names, supplied only for the test run:

- `ISOLATION_EMAIL_A`
- `ISOLATION_PASSWORD_A`
- `ISOLATION_EMAIL_B`
- `ISOLATION_PASSWORD_B`

Do not commit those values. The script does not print passwords, tokens, or row contents.

Anonymous isolation was already retested separately. That result does not replace this two-account test.
