# Reproduce the investigation workspace

Run commands from the repository root with Python 3.11–3.13 and SQLite with `STRICT` support.

```bash
python -m pip install -r backend/requirements.txt
```

## Generate a disposable fixture

Use new paths for each run. Keep the two databases separate. A fresh seed-42 fixture has 5,000 claims and 45 cases. The server checks the operational database at startup and leaves seeding to the CLI.

```bash
python scripts/generate_dataset.py --op-db .test-tmp/operational.db --gt-db .test-tmp/ground_truth.db
```

For PowerShell, use the following commands in the same terminal.

```powershell
$env:SENTINEL_DB_PATH = ".test-tmp/operational.db"
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

For macOS or Linux, set the path for the server process.

```bash
SENTINEL_DB_PATH=.test-tmp/operational.db python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Open the [cockpit](http://127.0.0.1:8000/) and check [schema health](http://127.0.0.1:8000/api/v1/health). The default operational baseline has 12 tables and 27 triggers. Follow the [claim walkthrough](../README.md#follow-one-claim) against this disposable fixture.

## Automated checks

Use a separate, fresh checkout for these checks. Open a terminal without `SENTINEL_DB_PATH` set. Tests expect the original seed-42 records in `data/operational.db` and `data/ground_truth.db`, so run them before making changes through the cockpit.

```bash
python scripts/generate_dataset.py
python -B -m pytest backend/tests -q
python -B -m db.test_suite
python -B -m unittest db.test_atomicity
python -B scripts/verify_p0_hardening.py
```

| Suite | Checks | Coverage |
| --- | ---: | --- |
| Backend | 71 | API contracts, dashboard assets and counts, filters, chronology, schema and evaluator isolation |
| Data acceptance | 20 | Reproducibility, scenarios, score digests, ledger and accounting constraints |
| Transaction atomicity | 8 | Rollback of incomplete case and claim operations |
| Hardening | 8 | Target path protection, schema digest and scenario regressions |

The `-B` flag suppresses bytecode cache writes. It is helpful in restricted Windows environments.

## Browser checks

1. Confirm the totals and risk percentages on **Overview**. Switch **Indicator flow** between **Flow** and **Table**. Both should open the same filtered claims for the same pair.
2. Select **Network** and **Medical**, then filter the claims desk to **Critical**. Check for nine claims. Clear the filters, press `/` and find `CLM-2026-000050`.
3. Inspect the six indicators, expand an evidence row, and compare the two invoices with the blocked payment. Select a claimant in the network, zoom in, then fit the graph.
4. On a disposable fixture, open a case, append a note, reload the case and confirm the note remains. Close the case and check that the edit controls disappear.
5. Expand an event and check its payload. Open the [missing claim example](screenshots/11_error_not_found.png) by requesting `/#/claims/CLM-2026-999999` in the browser. Expect a 404 from the claim API and an explanatory view.
6. Repeat the dashboard and claims flow at a narrow viewport. Confirm the chart stays above its caption and the page fits the screen.

## Reproducibility and exports

For a dual run, use an unused directory with no existing `operational_run2.db` or `ground_truth_run2.db`. The CLI manages and removes its second-run files.

```bash
python scripts/generate_dataset.py --dual-run --op-db .test-tmp/repro/operational.db --gt-db .test-tmp/repro/ground_truth.db
```

To regenerate evaluation artifacts, run `python scripts/export_seed_data.py` against the fresh default databases in a disposable checkout. The command writes files under `data/`, including tracked labels and metrics. Review those changes separately.

Record the Git commit, Python and SQLite versions, commands, test summaries and database checksums when reporting a result. Use `--overwrite` only when you intend to replace both database targets.
