![SENTINEL//TRACE — Insurance fraud investigation with synthetic claims](docs/sentinel-trace.svg)

<p align="center">
  <a href="#run-locally"><strong>Run locally</strong></a> &nbsp; · &nbsp;
  <a href="#follow-one-claim"><strong>Follow one claim</strong></a> &nbsp; · &nbsp;
  <a href="#how-it-works"><strong>Architecture</strong></a> &nbsp; · &nbsp;
  <a href="#api"><strong>API</strong></a> &nbsp; · &nbsp;
  <a href="#verification"><strong>Verification</strong></a>
</p>

**Why did a $26,000 claim score 90.62 out of 100?** With SENTINEL//TRACE, an investigator can open the claim, inspect a rejected duplicate invoice, see why a payment was blocked, and trace connections to other claimants. Every step uses a reproducible synthetic insurance portfolio.

![Investigation overview showing the flow of 4,120 indicators across five business lines, claim risk tiers and open cases](docs/screenshots/01_dashboard_overview.png)

> **Local evaluation only.** The app has no authentication or authorization layer. Run it on loopback with the generated data. Risk scores prioritize review and cannot establish fraud.

## Run locally

Use Python 3.11–3.13 and SQLite with `STRICT` table support. Run these commands from the root of a fresh checkout with a virtual environment active. FastAPI serves the cockpit, charts and [fonts](backend/app/static/fonts/) locally. No Node build or API key is required.

```bash
python -m pip install -r backend/requirements.txt
python scripts/generate_dataset.py
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Open the [investigator cockpit](http://127.0.0.1:8000/) or check [database health](http://127.0.0.1:8000/api/v1/health) and the [interactive API reference](http://127.0.0.1:8000/docs).

Choose **Light** (sun) or **Dark** (moon) in the header. The cockpit starts in Light and remembers your choice in this browser. You can switch while reviewing a claim without losing your filters or place. [Preview Dark mode](docs/screenshots/12_dark_overview.png).

**On later runs**, start Uvicorn again. The generator creates `data/operational.db` and `data/ground_truth.db` once and refuses to replace them by default. Starting the server checks the schema and portfolio without reseeding. To keep multiple fixtures, follow the [isolated setup](docs/VERIFICATION.md#generate-a-disposable-fixture).

## Follow one claim

With the default seed (`42`), a reviewer can reproduce this example in a few clicks.

1. **Find the claim.** Open **Indicator flow → Table**, then select the **Medical** row under **Network**. Choose the **Critical** risk tier. The [nine matching claims](docs/screenshots/02_claims_queue_filtered.png) include `CLM-2026-000050`. Press <kbd>/</kbd> from any view to search directly by claim ID, name or policy.
2. **Read the evidence.** Open the [claim dossier](docs/screenshots/03_claim_dossier_overview.png). The [ledger](docs/screenshots/04_invoices_payments.png) shows two invoices, a duplicate rejection and a blocked payment with zero disbursed. Expand one of the [six indicators](docs/screenshots/05_fraud_indicators.png) to inspect its evidence token, raw points and feature snapshot.
3. **Trace connections.** Open **Network** and select claimant `CLMT-000014`. The graph contains 23 nodes and 31 edges. Select an edge in the register to isolate it and inspect its supporting claim.
4. **Document a decision.** In a disposable fixture, [open an investigation](docs/screenshots/07_open_case_modal.png) and [save an evidence note](docs/screenshots/08_case_detail_and_notes.png). The Special Investigation Unit (SIU) can move the case through its permitted states. [Closing a case](docs/screenshots/09_case_closed_sealed.png) makes it read-only. The [event chain](docs/screenshots/10_merkle_audit_timeline.png) shows the claim’s recorded events in sequence.

![Relationship explorer with the primary claimant selected and related entities highlighted](docs/screenshots/06_network_topology.png)

**Try a counterexample.** Clear the filters in **Claims desk** and choose **Shared address · YF-NEG-5**. The 80 claims at this address remain low risk. The benign-context rule reduces the effect of a shared residential address when independent evidence is absent.

## How it works

```mermaid
flowchart LR
    G[Seeded generator] --> O[(Operational SQLite)]
    G --> T[(Ground truth SQLite)]
    O --> S[Indicators and scoring]
    S --> O
    O <--> A[FastAPI]
    A <--> C[Investigator cockpit]
    O --> L[Hash-linked event log]
    T --> E[Scenario evaluation]
    O --> E
```

**Operational data stays separate from evaluation labels.** The generator creates synthetic policyholders, incidents, claims and billing records. Scoring and the API use the operational database. Only evaluation uses planted labels, ring membership and withheld relationships from the ground-truth database.

| What you see | How to read it |
| --- | --- |
| Indicator flow | Ribbon widths count persisted findings from 15 detectors. The claims desk lists each matching claim once, even if it contributed multiple findings. |
| Risk distribution | Each claim belongs to one of four tiers. Pillar caps, benign contexts and cluster adjustments influence the final score. Raw points need not sum to it. |
| Financial ledger | SQLite stores integer cents. The interface distinguishes claimed, approved, disbursed, recovered and net amounts. |
| Event chain | Each `ST-EVT-V2` record links to its predecessor by hash. Other claims can appear between events in a single dossier. The chain is unsigned and cannot prove authorship. |

The seed-42 baseline contains **5,000 claims**, **8,000 relationships**, **4,120 findings**, **45 investigations** and **19,675 events**. Case actions change the operational records. See the [source manifest](docs/SOURCE_MANIFEST.md) and [data dictionary](docs/DATA_DICTIONARY.md) for entity counts, fields and relationships.

<details>
<summary><strong>Repository map and scoring details</strong></summary>

| Area | Source |
| --- | --- |
| Data generation and scoring | [Generator](db/seed.py) · [CLI](scripts/generate_dataset.py) · [Specification](docs/SPEC-DATASET-GEN-001-REV3.1.md) |
| Database integrity | [12 STRICT tables](archive/verify-0103/ops_0103.sql) · [27 triggers](archive/verify-0103/trigs_0103.sql) · [Transactions](db/operations.py) |
| FastAPI application | [Startup checks](backend/app/main.py) · [Endpoint handlers](backend/app/api/v1/endpoints/) |
| Investigator interface | [Cockpit](backend/app/templates/cockpit.html) · [Dashboard](backend/app/static/overview.js) · [Styles](backend/app/static/cockpit.css) |
| Earlier React prototype | [Prototype source](src/App.tsx) · [Original design plan](docs/FRONTEND_REDESIGN_PLAN.md) |

The scoring engine groups findings into network, financial, behavioral and document pillars. Each stored finding carries severity, points, a canonical evidence token and a feature snapshot. The high-density address rule (`BC-1`) uses a multiplier of `0.35`. Multiple benign multipliers combine by product, with a lower bound of `0.15`.

</details>

## API

All routes below use the `/api/v1` prefix. For example, [this local query](http://127.0.0.1:8000/api/v1/claims?pillar=NETWORK&line_of_business=MEDICAL&risk_tier=CRITICAL) returns the filtered queue from the walkthrough.

| Route | Purpose |
| --- | --- |
| `GET /health` · `GET /dashboard/stats` | Check schema health and read portfolio totals. |
| `GET /claims` | Filter, search and page through scored claims. |
| `GET /claims/{id}` | Read the dossier, invoices, payments and linked case. |
| `GET /claims/{id}/indicators` · `GET /claims/{id}/timeline` | Inspect evidence or recorded events. |
| `GET /network/{claim_id}` | Explore observable entities and relationships. |
| `GET /investigations` · `POST /investigations` | List cases or open a new one. |
| `POST /investigations/{id}/notes` · `PATCH /investigations/{id}/status` | Record findings and change case status. |

## Verification

Run these commands against a freshly generated default fixture **before making case changes**.

```bash
python -B -m pytest backend/tests -q
python -B -m db.test_suite
python -B -m unittest db.test_atomicity
python -B scripts/verify_p0_hardening.py
```

The [verification guide](docs/VERIFICATION.md) covers the 71 backend tests, 20 database acceptance checks, 8 transaction tests and 8 hardening checks. It also explains how to reproduce the dataset twice and export evaluation metrics with `scripts/export_seed_data.py`.

## Project records

[Data provenance and isolation](docs/DATA_PROVENANCE.md) · [Evaluation metrics](data/evaluation_metrics.json) · [AI assistance disclosure](AI_TRANSPARENCY_DISCLOSURE.md) · [Prompt history](docs/AI_PROMPT_HISTORY.md)

The prompt history identifies a reconstructed Argon entry and documents the gap in the original ChatGPT prompt record.
