"""End-to-end contracts for the locally served dashboard and queue filters."""
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.db.session import create_connection

client = TestClient(app)


def test_cockpit_assets_are_local():
    html = client.get("/cockpit").text
    for file in ("mark.svg", "shield.svg", "cockpit.css", "overview.js"):
        path = "/static/" + file
        assert path in html
        assert client.get(path).status_code == 200
    assert "fonts.googleapis.com" not in html


def test_findings_reconcile_to_dashboard():
    data = client.get("/api/v1/dashboard/stats").json()
    breakdown = data["indicators"]["by_pillar_and_line"]
    assert {p: sum(row.values()) for p, row in breakdown.items()} == data["indicators"]["by_pillar"]
    assert sum(data["investigation_statuses"].values()) == data["entities"]["investigations"]
    assert sum(sum(row.values()) for row in breakdown.values()) == 4120


def test_drill_down_returns_distinct_claims_and_honors_paging():
    conn = create_connection()
    try:
        rows = conn.execute("""
            SELECT DISTINCT c.claim_id
            FROM claims c JOIN policies p ON c.policy_id = p.policy_id
            JOIN fraud_indicators i ON c.claim_id = i.claim_id
            WHERE p.line_of_business = 'AUTO' AND i.pillar = 'NETWORK'
              AND c.latest_risk_tier = 'HIGH'
        """).fetchall()
    finally:
        conn.close()
    params = dict(pillar="NETWORK", line_of_business="AUTO", risk_tier="HIGH", limit=500)
    data = client.get("/api/v1/claims", params=params).json()
    assert len(rows) == data["total"] == len(data["items"]) > 5
    assert {r[0] for r in rows} == {item["claim_id"] for item in data["items"]}
    params.update(skip=2, limit=3)
    page = client.get("/api/v1/claims", params=params).json()
    assert page["total"] == data["total"]
    assert page["items"] == data["items"][2:5]


def test_reject_unknown_indicator_filters():
    for key in ("pillar", "line_of_business"):
        assert client.get("/api/v1/claims", params={key: "UNKNOWN"}).status_code == 422


def test_case_filter_choices_are_supported():
    for query in ("priority=P3_STANDARD", "status=LEGAL_ESCALATION"):
        assert client.get("/api/v1/investigations?" + query).status_code == 200
