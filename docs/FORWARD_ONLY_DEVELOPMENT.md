# Forward-only development policy

SyNexus development is forward-only from the verified baseline.

## Baseline

- Branch: `baseline/synexus-verified-20261211`
- Tag: `baseline/synexus-verified-20261211`
- Checkpoint commit preserves the working tree that existed before the Alexis five-agent upgrade, including authenticated GoPlus security.
- Secure filesystem backup: `/Users/chrisdebates/Documents/SyNexus-Baseline-20261211`
- Secrets stay outside Git. Environment files are not committed.

## Rules

1. A later change must preserve verified capabilities unless the owner explicitly approves a destructive change.
2. Older builds must not replace a newer verified installation.
3. Regression tests are required before production replacement.
4. A failed validation stops deployment and leaves the current working system in place.
5. Recovery is owner-authorized only. It must preserve newer user data and must not silently downgrade functionality.
6. Hera remains the executive intelligence. Alexis remains the trading commander. Neither is replaced or reset.
7. Production deployment and live trading changes require owner approval.

## Enforcement

`scripts/certification/forward-only-gate.mjs` checks package version, Android version codes, locked Hera file presence, and baseline tag existence. The certified regression workflow runs this gate with the existing regression tests.

This upgrade branch is not a production deployment.
