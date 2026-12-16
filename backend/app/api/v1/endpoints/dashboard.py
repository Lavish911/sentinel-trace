"""
Dashboard summary statistics endpoint for SENTINEL//TRACE.
Directly queries operational tables in operational.db.
"""

from fastapi import APIRouter, Depends
import sqlite3
from typing import Dict, Any

from backend.app.core.config import settings
from backend.app.db.session import get_db

router = APIRouter()


@router.get("/stats")
def get_dashboard_stats(conn: sqlite3.Connection = Depends(get_db)) -> Dict[str, Any]:
    """Returns operational database summary metrics and risk distribution."""
    # Claim totals & risk tier distribution
    tier_counts = {"LOW": 0, "MEDIUM": 0, "HIGH": 0, "CRITICAL": 0}
    for row in conn.execute("SELECT latest_risk_tier, COUNT(*) FROM claims GROUP BY latest_risk_tier").fetchall():
        tier_counts[row[0]] = row[1]

    # Status distribution
    status_counts = {}
    for row in conn.execute("SELECT claim_status, COUNT(*) FROM claims GROUP BY claim_status").fetchall():
        status_counts[row[0]] = row[1]

    # Financial aggregates
    fin_row = conn.execute("""
        SELECT 
            SUM(claimed_amount_cents),
            SUM(payout_cap_cents),
            SUM(approved_amount_cents),
            SUM(gross_disbursed_cents),
            SUM(clawed_back_cents),
            SUM(net_paid_cents)
        FROM claims
    """).fetchone()

    # Fraud indicators breakdown
    # Count each operational finding once. A claim may contribute several findings.
    pillar_counts = {}
    indicator_flow = {}
    for pillar, line, count in conn.execute("""
        SELECT i.pillar, p.line_of_business, COUNT(*)
        FROM fraud_indicators i
        JOIN claims c ON c.claim_id = i.claim_id
        JOIN policies p ON p.policy_id = c.policy_id
        GROUP BY i.pillar, p.line_of_business
    """):
        pillar_counts[pillar] = pillar_counts.get(pillar, 0) + count
        indicator_flow.setdefault(pillar, {})[line] = count

    # Entity counts
    claimants_count = conn.execute("SELECT COUNT(*) FROM claimants").fetchone()[0]
    providers_count = conn.execute("SELECT COUNT(*) FROM providers").fetchone()[0]
    invoices_count = conn.execute("SELECT COUNT(*) FROM invoices").fetchone()[0]
    payments_count = conn.execute("SELECT COUNT(*) FROM payments").fetchone()[0]
    edges_count = conn.execute("SELECT COUNT(*) FROM relationship_edges").fetchone()[0]
    investigation_statuses = dict(conn.execute("""
        SELECT investigation_status, COUNT(*) FROM investigations GROUP BY investigation_status
    """))
    events_count = conn.execute("SELECT COUNT(*) FROM immutable_events").fetchone()[0]

    # Event hash chain tip (latest sequence tip)
    last_event = conn.execute("SELECT event_hash, sequence_no FROM immutable_events ORDER BY sequence_no DESC LIMIT 1").fetchone()
    tip_hash = last_event[0] if last_event else ""
    tip_sequence_no = last_event[1] if last_event else 0

    return {
        "dataset_baseline": f"{settings.SCHEMA_BASELINE} (Seed 42)",
        "event_chain": {
            "tip_event_hash": tip_hash,
            "tip_sequence_no": tip_sequence_no,
            "total_events": events_count,
            "chain_structure": "ST-EVT-V2 Cryptographic Hash Chain",
        },
        "merkle_root": tip_hash,  # Retained for backward compatibility with existing tests
        "tip_event_hash": tip_hash,
        "total_claims": sum(tier_counts.values()),
        "risk_tiers": tier_counts,
        "claim_statuses": status_counts,
        "investigation_statuses": investigation_statuses,
        "financials": {
            "total_claimed_dollars": round((fin_row[0] or 0) / 100.0, 2),
            "total_payout_cap_dollars": round((fin_row[1] or 0) / 100.0, 2),
            "total_approved_dollars": round((fin_row[2] or 0) / 100.0, 2),
            "total_disbursed_dollars": round((fin_row[3] or 0) / 100.0, 2),
            "total_clawed_back_dollars": round((fin_row[4] or 0) / 100.0, 2),
            "total_net_paid_dollars": round((fin_row[5] or 0) / 100.0, 2),
        },
        "indicators": {
            "total_persisted": sum(pillar_counts.values()),
            "by_pillar": pillar_counts,
            "by_pillar_and_line": indicator_flow,
        },
        "entities": {
            "claimants": claimants_count,
            "providers": providers_count,
            "invoices": invoices_count,
            "payments": payments_count,
            "relationship_edges": edges_count,
            "investigations": sum(investigation_statuses.values()),
            "immutable_events": events_count,
        },
    }
