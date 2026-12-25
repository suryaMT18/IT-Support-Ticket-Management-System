import csv
import io
import re
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import main
import chatbot_service
import ticket_service
from ai_service import TicketAnalysis
from database import Base, migrate_ticket_approval_schema
from models import Ticket, TicketEvent, User, utc_now
from security import hash_password


@pytest.fixture
def app_client(monkeypatch):
    chatbot_service.clear_conversations()
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(autoflush=False, autocommit=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    with TestingSession() as db:
        db.add_all(
            [
                User(
                    name="Employee One",
                    email="employee@example.com",
                    role="employee",
                    password_hash=hash_password("EmployeePass123!"),
                ),
                User(
                    name="Employee Two",
                    email="other@example.com",
                    role="employee",
                    password_hash=hash_password("OtherPass123!"),
                ),
                User(
                    name="IT Agent",
                    email="agent@example.com",
                    role="it_agent",
                    team="All Teams",
                    password_hash=hash_password("AgentPass123!"),
                ),
                User(
                    name="Manager",
                    email="manager@example.com",
                    role="manager",
                    password_hash=hash_password("ManagerPass123!"),
                ),
            ]
        )
        db.commit()

    def override_get_db():
        with TestingSession() as db:
            yield db

    main.app.dependency_overrides[main.get_db] = override_get_db
    monkeypatch.setattr(main, "process_ai_analysis", lambda ticket_id: None)
    client = TestClient(main.app)
    yield client, TestingSession
    client.close()
    main.app.dependency_overrides.clear()
    chatbot_service.clear_conversations()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def login(client: TestClient, email: str, password: str) -> dict:
    response = client.post("/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def create_ticket(client: TestClient, headers: dict) -> dict:
    response = client.post(
        "/tickets",
        headers=headers,
        json={
            "title": "Cannot connect to office Wi-Fi",
            "description": "My laptop cannot connect to the office Wi-Fi network.",
            "impact": "Single user",
            "urgency": "High",
        },
    )
    assert response.status_code == 201
    return response.json()


def approve_ticket(client: TestClient, ticket_id: int) -> dict:
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    response = client.post(
        f"/tickets/{ticket_id}/approval",
        headers=manager_headers,
        json={"decision": "approve"},
    )
    assert response.status_code == 200
    return response.json()


def test_root_reports_api_and_documentation_links(app_client):
    client, _ = app_client

    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["health"] == "/health"
    assert response.json()["docs"] == "/docs"


def test_ticket_creation_retrieval_and_employee_isolation(app_client):
    client, _ = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    other_headers = login(client, "other@example.com", "OtherPass123!")
    ticket = create_ticket(client, employee_headers)

    assert ticket["ticket_code"].startswith("IT-")
    assert ticket["employee_email"] == "employee@example.com"
    assert ticket["description"] == "My laptop cannot connect to the office Wi-Fi network."
    assert ticket["priority"] == "High"
    assert ticket["status"] == "Pending Manager Approval"
    assert ticket["approval_status"] == "Pending"
    assert client.get("/tickets/my", headers=employee_headers).json()[0]["id"] == ticket["id"]
    assert client.get(f"/tickets/{ticket['id']}", headers=employee_headers).status_code == 200
    assert client.get(f"/tickets/{ticket['id']}", headers=other_headers).status_code == 404


def test_updates_require_reason_valid_status_and_resolution_summary(app_client):
    client, _ = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    agent_headers = login(client, "agent@example.com", "AgentPass123!")
    ticket = create_ticket(client, employee_headers)
    approved = approve_ticket(client, ticket["id"])
    assert approved["approval_status"] == "Approved"
    assert approved["status"] == "Open"
    url = f"/tickets/{ticket['id']}"

    invalid_transition = client.put(url, headers=agent_headers, json={"status": "Closed"})
    assert invalid_transition.status_code == 422

    no_reason = client.put(url, headers=agent_headers, json={"priority": "Critical"})
    assert no_reason.status_code == 422

    approved = client.put(
        url,
        headers=agent_headers,
        json={"priority": "Critical", "reason": "Confirmed business impact."},
    )
    assert approved.status_code == 200
    assert approved.json()["priority"] == "Critical"

    to_progress = client.put(url, headers=agent_headers, json={"status": "In Progress"})
    assert to_progress.status_code == 200

    missing_resolution = client.put(url, headers=agent_headers, json={"status": "Resolved"})
    assert missing_resolution.status_code == 422
    resolved = client.put(
        url,
        headers=agent_headers,
        json={
            "status": "Resolved",
            "resolution_summary": "Reconnected the device to the office wireless network.",
        },
    )
    assert resolved.status_code == 200
    closed = client.put(url, headers=employee_headers, json={"status": "Closed"})
    assert closed.status_code == 200
    history = closed.json()["history"]
    assert any(event["action"] == "status" for event in history)
    assert not any(event["action"] == "override" for event in history)
    staff_history = client.get(url, headers=agent_headers).json()["history"]
    assert any(event["action"] == "override" for event in staff_history)


def test_dashboard_stats_are_database_backed_and_filtered(app_client):
    client, _ = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    create_ticket(client, employee_headers)

    all_stats = client.get("/dashboard/stats", headers=manager_headers)
    assert all_stats.status_code == 200
    assert all_stats.json()["total"] == 1
    assert all_stats.json()["statuses"]["Pending Manager Approval"] == 1
    assert all_stats.json()["approvals"]["Pending"] == 1
    assert all_stats.json()["categories"]["Other / Unknown"] == 1

    filtered = client.get("/dashboard/stats?priority=Critical", headers=manager_headers)
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 0
    assert sum(filtered.json()["priorities"].values()) == 0


def test_invalid_input_and_authentication_are_rejected(app_client):
    client, _ = app_client
    headers = login(client, "employee@example.com", "EmployeePass123!")
    short_ticket = client.post(
        "/tickets",
        headers=headers,
        json={"title": "Oops", "description": "Too short"},
    )
    assert short_ticket.status_code == 422
    assert client.post(
        "/auth/login",
        json={"email": "employee@example.com", "password": "incorrect"},
    ).status_code == 401


def test_cors_allows_local_vite_origins(app_client):
    client, _ = app_client
    response = client.options(
        "/auth/login",
        headers={
            "Origin": "http://127.0.0.1:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://127.0.0.1:5173"


def test_ollama_failure_keeps_ticket_in_manual_review(app_client, monkeypatch):
    client, TestingSession = app_client
    headers = login(client, "employee@example.com", "EmployeePass123!")
    ticket_data = create_ticket(client, headers)

    class FailingAnalysis:
        @staticmethod
        def analyze_ticket(*args, **kwargs):
            raise ConnectionError("Ollama is offline")

    monkeypatch.setattr(ticket_service, "analyze_ticket", FailingAnalysis.analyze_ticket)
    monkeypatch.setattr(ticket_service, "SessionLocal", TestingSession)
    ticket_service.process_ai_analysis(ticket_data["id"])

    with TestingSession() as db:
        ticket = db.get(Ticket, ticket_data["id"])
        assert ticket.status == "Pending Manager Approval"
        assert ticket.approval_status == "Pending"
        assert ticket.ai_status == "Unavailable"
        assert ticket.description == "My laptop cannot connect to the office Wi-Fi network."
        assert db.scalar(
            select(TicketEvent).where(
                TicketEvent.ticket_id == ticket.id,
                TicketEvent.action == "triage",
            )
        )


def test_valid_ai_analysis_uses_policy_priority_and_team_routing(app_client, monkeypatch):
    client, TestingSession = app_client
    headers = login(client, "employee@example.com", "EmployeePass123!")
    ticket_data = create_ticket(client, headers)
    analysis = TicketAnalysis(
        suggested_category="Network",
        suggested_priority="Low",
        summary="A laptop cannot connect to office Wi-Fi.",
        confidence=0.94,
        rationale="The description identifies an office wireless connection issue.",
    )
    monkeypatch.setattr(ticket_service, "analyze_ticket", lambda *args: analysis)
    monkeypatch.setattr(ticket_service, "SessionLocal", TestingSession)
    ticket_service.process_ai_analysis(ticket_data["id"])

    with TestingSession() as db:
        ticket = db.get(Ticket, ticket_data["id"])
        assert ticket.category == "Network"
        assert ticket.priority == "High"
        assert ticket.assigned_team == "Network Support"
        assert ticket.status == "Pending Manager Approval"
        assert ticket.approval_status == "Pending"
        assert ticket.ai_status == "Complete"


def test_sensitive_ticket_routes_to_human_review_even_with_high_ai_confidence(app_client, monkeypatch):
    client, TestingSession = app_client
    headers = login(client, "employee@example.com", "EmployeePass123!")
    response = client.post(
        "/tickets",
        headers=headers,
        json={
            "title": "Possible phishing and account compromise",
            "description": "I clicked a phishing link and think my account is compromised.",
            "impact": "Single user",
            "urgency": "Medium",
        },
    )
    assert response.status_code == 201
    analysis = TicketAnalysis(
        suggested_category="Access / Account",
        suggested_priority="Low",
        summary="The requester suspects their account was compromised.",
        confidence=0.99,
        rationale="The requester described a suspicious link and account access concern.",
    )
    monkeypatch.setattr(ticket_service, "analyze_ticket", lambda *args: analysis)
    monkeypatch.setattr(ticket_service, "SessionLocal", TestingSession)
    ticket_service.process_ai_analysis(response.json()["id"])

    with TestingSession() as db:
        ticket = db.get(Ticket, response.json()["id"])
        assert ticket.status == "Pending Manager Approval"
        assert ticket.assigned_team == "Security Operations / Human Review"
        assert "security_concern" in ticket.ai_risk_flags


def test_multiple_user_impact_requires_human_review(app_client, monkeypatch):
    client, TestingSession = app_client
    headers = login(client, "employee@example.com", "EmployeePass123!")
    response = client.post(
        "/tickets",
        headers=headers,
        json={
            "title": "Team Wi-Fi is unavailable",
            "description": "Several people in my team cannot connect to the office Wi-Fi.",
            "impact": "Team",
            "urgency": "High",
        },
    )
    assert response.status_code == 201
    analysis = TicketAnalysis(
        suggested_category="Network",
        suggested_priority="Low",
        summary="Several team members cannot access office Wi-Fi.",
        confidence=0.99,
        rationale="The reported impact affects multiple members of the team.",
    )
    monkeypatch.setattr(ticket_service, "analyze_ticket", lambda *args: analysis)
    monkeypatch.setattr(ticket_service, "SessionLocal", TestingSession)
    ticket_service.process_ai_analysis(response.json()["id"])

    with TestingSession() as db:
        ticket = db.get(Ticket, response.json()["id"])
        assert ticket.status == "Pending Manager Approval"
        assert ticket.assigned_team == "General IT / Human Review"


def test_internal_notes_are_hidden_from_employee_and_manager(app_client):
    client, _ = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    agent_headers = login(client, "agent@example.com", "AgentPass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    ticket = create_ticket(client, employee_headers)
    approve_ticket(client, ticket["id"])

    note = client.post(
        f"/tickets/{ticket['id']}/comments",
        headers=agent_headers,
        json={"body": "Internal diagnostic note", "visibility": "internal"},
    )
    assert note.status_code == 201
    employee_detail = client.get(f"/tickets/{ticket['id']}", headers=employee_headers).json()
    manager_detail = client.get(f"/tickets/{ticket['id']}", headers=manager_headers).json()
    agent_detail = client.get(f"/tickets/{ticket['id']}", headers=agent_headers).json()
    assert "Internal diagnostic note" not in str(employee_detail["history"])
    assert "Internal diagnostic note" not in str(manager_detail["history"])
    assert "Internal diagnostic note" in str(agent_detail["history"])
    assert client.put(
        f"/tickets/{ticket['id']}",
        headers=manager_headers,
        json={"status": "Open"},
    ).status_code == 403


def test_sla_pause_is_recorded_and_added_back_when_work_resumes(app_client, monkeypatch):
    client, TestingSession = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    agent_headers = login(client, "agent@example.com", "AgentPass123!")
    ticket_data = create_ticket(client, employee_headers)
    approve_ticket(client, ticket_data["id"])

    monkeypatch.setattr(main, "SLA_PAUSE_ON_HOLD", True)
    monkeypatch.setattr(ticket_service, "SLA_PAUSE_ON_HOLD", True)
    monkeypatch.setattr(
        ticket_service,
        "SLA_TARGETS",
        {"High": {"response_hours": 2, "resolution_hours": 4}},
    )
    with TestingSession() as db:
        ticket = db.get(Ticket, ticket_data["id"])
        ticket.sla_response_due_at = utc_now() + timedelta(hours=1)
        ticket.sla_resolution_due_at = utc_now() + timedelta(hours=2)
        db.commit()

    on_hold = client.put(
        f"/tickets/{ticket_data['id']}", headers=agent_headers, json={"status": "On Hold"}
    )
    assert on_hold.status_code == 200
    assert on_hold.json()["response_sla_state"] == "Paused"

    with TestingSession() as db:
        ticket = db.get(Ticket, ticket_data["id"])
        original_due = ticket.sla_response_due_at
        ticket.sla_paused_at = utc_now() - timedelta(hours=1)
        db.commit()

    resumed = client.put(
        f"/tickets/{ticket_data['id']}", headers=agent_headers, json={"status": "In Progress"}
    )
    assert resumed.status_code == 200
    with TestingSession() as db:
        ticket = db.get(Ticket, ticket_data["id"])
        assert ticket.sla_paused_at is None
        assert ticket.sla_response_due_at - original_due >= timedelta(minutes=59)


def test_manager_stats_report_response_and_resolution_sla_breach_rate(app_client, monkeypatch):
    client, TestingSession = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    ticket_data = create_ticket(client, employee_headers)
    monkeypatch.setattr(
        ticket_service,
        "SLA_TARGETS",
        {"High": {"response_hours": 2, "resolution_hours": 4}},
    )
    with TestingSession() as db:
        ticket = db.get(Ticket, ticket_data["id"])
        ticket.sla_response_due_at = utc_now() - timedelta(hours=1)
        ticket.sla_resolution_due_at = utc_now() + timedelta(hours=4)
        db.commit()

    response = client.get("/dashboard/stats", headers=manager_headers)
    assert response.status_code == 200
    stats = response.json()
    assert stats["response_sla_breached"] == 1
    assert stats["resolution_sla_breached"] == 0
    assert stats["sla_obligations"] == 2
    assert stats["sla_breached_total"] == 1
    assert stats["sla_breach_percentage"] == 50.0


def test_manager_approval_unlocks_it_assignment_and_resolution_workflow(app_client):
    client, _ = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    agent_headers = login(client, "agent@example.com", "AgentPass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    ticket = create_ticket(client, employee_headers)
    ticket_url = f"/tickets/{ticket['id']}"

    assert ticket["status"] == "Pending Manager Approval"
    assert ticket["approval_status"] == "Pending"
    assert ticket["id"] in [item["id"] for item in client.get("/tickets", headers=manager_headers).json()]
    assert ticket["id"] in [item["id"] for item in client.get("/tickets", headers=agent_headers).json()]
    assert client.put(
        ticket_url,
        headers=agent_headers,
        json={"assigned_to": "agent@example.com", "reason": "Claiming this ticket."},
    ).status_code == 403
    assert client.put(
        ticket_url,
        headers=agent_headers,
        json={"status": "In Progress"},
    ).status_code == 403
    assert client.post(
        f"{ticket_url}/comments",
        headers=agent_headers,
        json={"body": "Started troubleshooting."},
    ).status_code == 403
    assert client.post(
        f"{ticket_url}/approval",
        headers=employee_headers,
        json={"decision": "approve"},
    ).status_code == 403
    assert client.post(
        f"{ticket_url}/approval",
        headers=agent_headers,
        json={"decision": "approve"},
    ).status_code == 403

    approval = client.post(
        f"{ticket_url}/approval",
        headers=manager_headers,
        json={"decision": "approve"},
    )
    assert approval.status_code == 200
    assert approval.json()["approval_status"] == "Approved"
    assert approval.json()["status"] == "Open"
    assert approval.json()["approved_by"] is not None
    assert approval.json()["approved_at"] is not None

    assigned = client.put(
        ticket_url,
        headers=agent_headers,
        json={
            "assigned_team": "Network Support",
            "assigned_to": "agent@example.com",
            "reason": "Claimed for troubleshooting.",
        },
    )
    assert assigned.status_code == 200
    in_progress = client.put(ticket_url, headers=agent_headers, json={"status": "In Progress"})
    assert in_progress.status_code == 200
    resolved = client.put(
        ticket_url,
        headers=agent_headers,
        json={
            "status": "Resolved",
            "resolution_summary": "Restored network access and verified the connection.",
        },
    )
    assert resolved.status_code == 200


def test_manager_ticket_views_include_all_approval_states_and_filter_pending(app_client):
    client, _ = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    approved = create_ticket(client, employee_headers)
    rejected = create_ticket(client, employee_headers)
    pending = create_ticket(client, employee_headers)

    pending_list = client.get(
        "/tickets",
        headers=manager_headers,
        params={"approval_status": "Pending"},
    )
    assert pending_list.status_code == 200
    assert {item["id"] for item in pending_list.json()} == {approved["id"], rejected["id"], pending["id"]}
    assert all(
        {"ticket_code", "employee_name", "title", "description", "category", "priority", "approval_status", "status", "created_at"}
        <= item.keys()
        for item in pending_list.json()
    )

    assert client.post(
        f"/tickets/{approved['id']}/approval",
        headers=manager_headers,
        json={"decision": "approve"},
    ).status_code == 200
    assert client.post(
        f"/tickets/{rejected['id']}/approval",
        headers=manager_headers,
        json={"decision": "reject", "reason": "This request needs another process."},
    ).status_code == 200

    all_tickets = client.get("/tickets", headers=manager_headers)
    assert all_tickets.status_code == 200
    by_id = {item["id"]: item for item in all_tickets.json()}
    assert set(by_id) == {approved["id"], rejected["id"], pending["id"]}
    assert by_id[approved["id"]]["approval_status"] == "Approved"
    assert by_id[rejected["id"]]["approval_status"] == "Rejected"
    assert by_id[pending["id"]]["approval_status"] == "Pending"
    assert [item["id"] for item in client.get(
        "/tickets",
        headers=manager_headers,
        params={"approval_status": "Pending"},
    ).json()] == [pending["id"]]
    assert client.get(
        "/tickets",
        headers=manager_headers,
        params={"approval_status": "Unknown"},
    ).status_code == 422


def test_manager_rejection_reason_is_visible_and_it_cannot_process_ticket(app_client):
    client, _ = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    agent_headers = login(client, "agent@example.com", "AgentPass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    ticket = create_ticket(client, employee_headers)
    ticket_url = f"/tickets/{ticket['id']}"

    assert client.post(
        f"{ticket_url}/approval",
        headers=manager_headers,
        json={"decision": "reject"},
    ).status_code == 422
    rejected = client.post(
        f"{ticket_url}/approval",
        headers=manager_headers,
        json={"decision": "reject", "reason": "Please submit the request through the approved access process."},
    )
    assert rejected.status_code == 200
    assert rejected.json()["approval_status"] == "Rejected"
    assert rejected.json()["status"] == "Rejected"
    assert rejected.json()["rejection_reason"] == "Please submit the request through the approved access process."

    employee_view = client.get(ticket_url, headers=employee_headers)
    assert employee_view.status_code == 200
    assert employee_view.json()["rejection_reason"] == rejected.json()["rejection_reason"]
    assert client.put(
        ticket_url,
        headers=agent_headers,
        json={"priority": "Critical", "reason": "Escalating the rejected ticket."},
    ).status_code == 403
    assert client.post(
        f"{ticket_url}/approval",
        headers=manager_headers,
        json={"decision": "approve"},
    ).status_code == 409


def test_it_agents_can_view_tickets_outside_their_assigned_team(app_client):
    client, TestingSession = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    agent_headers = login(client, "agent@example.com", "AgentPass123!")
    ticket = create_ticket(client, employee_headers)
    with TestingSession() as db:
        agent = db.scalar(select(User).where(User.email == "agent@example.com"))
        agent.team = "Network Support"
        db.commit()

    listed = client.get("/tickets", headers=agent_headers)
    detail = client.get(f"/tickets/{ticket['id']}", headers=agent_headers)
    assert ticket["id"] in [item["id"] for item in listed.json()]
    assert detail.status_code == 200


def test_it_agent_ticket_lists_include_all_and_filter_approved(app_client):
    client, _ = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    agent_headers = login(client, "agent@example.com", "AgentPass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    pending = create_ticket(client, employee_headers)
    approved = create_ticket(client, employee_headers)
    rejected = create_ticket(client, employee_headers)
    approve_ticket(client, approved["id"])
    assert client.post(
        f"/tickets/{rejected['id']}/approval",
        headers=manager_headers,
        json={"decision": "reject", "reason": "This request needs another process."},
    ).status_code == 200

    all_tickets = client.get("/tickets", headers=agent_headers)
    assert all_tickets.status_code == 200
    by_id = {ticket["id"]: ticket for ticket in all_tickets.json()}
    assert set(by_id) == {pending["id"], approved["id"], rejected["id"]}
    assert by_id[pending["id"]]["approval_status"] == "Pending"
    assert by_id[approved["id"]]["approval_status"] == "Approved"
    assert by_id[rejected["id"]]["approval_status"] == "Rejected"
    assert all(
        {"ticket_code", "employee_name", "title", "category", "priority", "approval_status", "status", "created_at"}
        <= ticket.keys()
        for ticket in by_id.values()
    )

    approved_tickets = client.get(
        "/tickets",
        headers=agent_headers,
        params={"approval_status": "Approved"},
    )
    assert approved_tickets.status_code == 200
    assert [ticket["id"] for ticket in approved_tickets.json()] == [approved["id"]]

    for ticket in (pending, rejected):
        blocked = client.put(
            f"/tickets/{ticket['id']}",
            headers=agent_headers,
            json={"priority": "Critical", "reason": "Attempted support update."},
        )
        assert blocked.status_code == 403

    assigned = client.put(
        f"/tickets/{approved['id']}",
        headers=agent_headers,
        json={
            "assigned_team": "Network Support",
            "assigned_to": "agent@example.com",
            "reason": "Claimed for troubleshooting.",
        },
    )
    assert assigned.status_code == 200
    in_progress = client.put(
        f"/tickets/{approved['id']}",
        headers=agent_headers,
        json={"status": "In Progress"},
    )
    assert in_progress.status_code == 200


EXPORT_HEADERS = [
    "Ticket ID",
    "Employee Name",
    "Employee Email",
    "Subject",
    "Description",
    "AI Summary",
    "Category",
    "Priority",
    "Approval Status",
    "Ticket Status",
    "Assigned Team",
    "Assigned Agent",
    "Rejection Reason",
    "Created Date",
    "Updated Date",
]


def parse_export(response):
    return list(csv.reader(io.StringIO(response.content.decode("utf-8"), newline="")))


def test_ticket_export_is_role_scoped_and_respects_filters(app_client):
    client, _ = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    other_headers = login(client, "other@example.com", "OtherPass123!")
    agent_headers = login(client, "agent@example.com", "AgentPass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    employee_ticket = create_ticket(client, employee_headers)
    other_ticket = create_ticket(client, other_headers)
    rejected_ticket = create_ticket(client, employee_headers)

    assert client.post(
        f"/tickets/{other_ticket['id']}/approval",
        headers=manager_headers,
        json={"decision": "approve"},
    ).status_code == 200
    assert client.post(
        f"/tickets/{rejected_ticket['id']}/approval",
        headers=manager_headers,
        json={"decision": "reject", "reason": "This request needs another process."},
    ).status_code == 200

    employee_export = client.get(
        "/tickets/export",
        headers=employee_headers,
        params={"email": "other@example.com"},
    )
    assert employee_export.status_code == 200
    employee_rows = parse_export(employee_export)
    assert employee_rows[0] == EXPORT_HEADERS
    assert {row[2] for row in employee_rows[1:]} == {"employee@example.com"}
    assert {row[0] for row in employee_rows[1:]} == {
        employee_ticket["ticket_code"],
        rejected_ticket["ticket_code"],
    }

    all_agent_rows = parse_export(client.get("/tickets/export", headers=agent_headers))
    assert {row[0] for row in all_agent_rows[1:]} == {
        employee_ticket["ticket_code"],
        other_ticket["ticket_code"],
        rejected_ticket["ticket_code"],
    }
    approved_export = client.get(
        "/tickets/export",
        headers=agent_headers,
        params={"approval_status": "Approved"},
    )
    assert approved_export.status_code == 200
    approved_rows = parse_export(approved_export)
    assert [row[0] for row in approved_rows[1:]] == [other_ticket["ticket_code"]]
    assert "RioDesk_Approved_Tickets_" in approved_export.headers["content-disposition"]

    searched_rows = parse_export(
        client.get(
            "/tickets/export",
            headers=agent_headers,
            params={"search": other_ticket["ticket_code"]},
        )
    )
    assert [row[0] for row in searched_rows[1:]] == [other_ticket["ticket_code"]]

    manager_rows = parse_export(client.get("/tickets/export", headers=manager_headers))
    assert len(manager_rows) == 4
    assert client.get("/tickets/export").status_code == 401


def test_ticket_export_escapes_csv_and_neutralizes_formulas(app_client):
    client, TestingSession = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    ticket = create_ticket(client, employee_headers)
    description = 'Line one, "quoted"\nLine two: café'
    employee_name = '\t=HYPERLINK("https://example.invalid","Employee")'
    subject = '  =1+1, "danger"'

    with TestingSession() as db:
        stored_ticket = db.get(Ticket, ticket["id"])
        stored_ticket.employee_name = employee_name
        stored_ticket.title = subject
        stored_ticket.description = description
        stored_ticket.ai_summary = "=@SUM(1,1)"
        stored_ticket.rejection_reason = " +SUM(1,1)"
        db.commit()

    headers = {
        **employee_headers,
        "Origin": "http://127.0.0.1:5173",
    }
    response = client.get("/tickets/export", headers=headers)

    assert response.status_code == 200
    assert response.headers["content-type"] == "text/csv; charset=utf-8"
    assert response.headers["access-control-expose-headers"] == "Content-Disposition"
    assert response.headers["content-disposition"].startswith('attachment; filename="RioDesk_Tickets_')
    rows = parse_export(response)
    assert rows[0] == EXPORT_HEADERS
    assert len(rows[1]) == len(EXPORT_HEADERS)
    assert rows[1][0] == ticket["ticket_code"]
    assert rows[1][1] == f"'{employee_name}"
    assert rows[1][3] == f"'{subject}"
    assert rows[1][4] == description
    assert rows[1][5] == "'=@SUM(1,1)"
    assert rows[1][12] == "' +SUM(1,1)"
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", rows[1][13])
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", rows[1][14])


def test_empty_ticket_export_contains_headers_only(app_client):
    client, _ = app_client
    other_headers = login(client, "other@example.com", "OtherPass123!")

    response = client.get("/tickets/export", headers=other_headers)

    assert response.status_code == 200
    assert parse_export(response) == [EXPORT_HEADERS]


def test_employee_chatbot_creates_only_after_confirmation_and_scopes_conversations(app_client, monkeypatch):
    client, TestingSession = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    other_headers = login(client, "other@example.com", "OtherPass123!")
    monkeypatch.setattr(main, "AI_ENABLED", True)
    monkeypatch.setattr(
        main,
        "analyze_ticket",
        lambda description, title, impact, urgency: TicketAnalysis(
            suggested_category="Network",
            suggested_priority="Medium",
            summary="Laptop loses its office Wi-Fi connection.",
            confidence=0.95,
            rationale="The request describes a repeated wireless network problem.",
        ),
    )
    monkeypatch.setattr(
        main,
        "interpret_message",
        lambda message, history, role: chatbot_service.ChatIntent(
            intent="create_ticket",
            title="Office Wi-Fi disconnects",
            description=(
                "My laptop disconnects from the office Wi-Fi several times every day. "
                "Only my laptop is affected. It says unable to connect to this network."
            ),
            category_hint="Network",
        ),
    )

    prepared = client.post(
        "/chat/message",
        headers=employee_headers,
        json={"message": "My laptop keeps disconnecting from office Wi-Fi."},
    )

    assert prepared.status_code == 200
    preview = prepared.json()
    assert preview["action_preview"]["title"] == "Office Wi-Fi disconnects"
    assert preview["action_id"]
    with TestingSession() as db:
        assert db.scalar(select(Ticket).where(Ticket.title == "Office Wi-Fi disconnects")) is None

    assert client.post(
        "/chat/confirm",
        headers=other_headers,
        json={
            "conversation_id": preview["conversation_id"],
            "action_id": preview["action_id"],
            "confirm": True,
        },
    ).status_code == 404

    completed = client.post(
        "/chat/confirm",
        headers=employee_headers,
        json={
            "conversation_id": preview["conversation_id"],
            "action_id": preview["action_id"],
            "confirm": True,
        },
    )

    assert completed.status_code == 200
    assert completed.json()["data"]["approval_status"] == "Pending"
    assert completed.json()["data"]["ticket_code"] in completed.json()["message"]
    with TestingSession() as db:
        ticket = db.scalar(select(Ticket).where(Ticket.title == "Office Wi-Fi disconnects"))
        assert ticket is not None
        assert ticket.requester_id == 1
        assert ticket.status == "Pending Manager Approval"
        assert ticket.approval_status == "Pending"

    duplicate = client.post(
        "/chat/confirm",
        headers=employee_headers,
        json={
            "conversation_id": preview["conversation_id"],
            "action_id": preview["action_id"],
            "confirm": True,
        },
    )
    assert duplicate.status_code == 404
    with TestingSession() as db:
        assert len(list(db.scalars(select(Ticket)))) == 1


def test_chatbot_collects_ticket_context_edits_and_cancels_without_creating(app_client, monkeypatch):
    client, TestingSession = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    other_headers = login(client, "other@example.com", "OtherPass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    monkeypatch.setattr(main, "AI_ENABLED", True)
    monkeypatch.setattr(
        main,
        "analyze_ticket",
        lambda description, title, impact, urgency: TicketAnalysis(
            suggested_category="Network",
            suggested_priority="Low",
            summary="Laptop cannot connect to office Wi-Fi.",
            confidence=0.95,
            rationale="The reported issue is a Wi-Fi connection failure.",
        ),
    )
    intents = iter(
        [
            chatbot_service.ChatIntent(
                intent="create_ticket",
                needs_more_details=True,
                missing_fields=["issue_details"],
                clarifying_question="What issue should IT help you with?",
            ),
            chatbot_service.ChatIntent(
                intent="create_ticket",
                title="Laptop cannot connect to Wi-Fi",
                description=(
                    "My laptop cannot connect to office Wi-Fi. "
                    "I already restarted it, but it still does not connect."
                ),
                category_hint="Network",
                affected_service="Company laptop",
                additional_details=["I already restarted it, but it still does not connect."],
                missing_fields=["scope"],
                needs_more_details=True,
                clarifying_question="Is this happening only on your laptop, or are other devices affected?",
            ),
            chatbot_service.ChatIntent(
                intent="provide_details",
                description="Only my laptop. It says unable to connect to this network.",
                category_hint="Network",
                additional_details=[
                    "Only my laptop.",
                    "It says unable to connect to this network.",
                ],
                missing_fields=[],
            ),
        ]
    )
    parser_histories = []

    def parse_intent(message, history, role):
        parser_histories.append(history)
        return next(intents)

    monkeypatch.setattr(main, "interpret_message", parse_intent)

    started = client.post(
        "/chat/message",
        headers=employee_headers,
        json={"message": "I want to raise a ticket."},
    )
    assert started.status_code == 200
    started_data = started.json()
    assert started_data["action_id"] is None
    conversation = chatbot_service.get_conversation(started_data["conversation_id"], 1)
    assert conversation is not None
    assert conversation.ticket_draft is not None
    assert conversation.ticket_draft.asked_questions == ["What issue should IT help you with?"]

    scope_question = client.post(
        "/chat/message",
        headers=employee_headers,
        json={
            "conversation_id": started_data["conversation_id"],
            "message": "My laptop cannot connect to Wi-Fi. I already restarted it, but it still does not connect.",
        },
    )
    assert scope_question.status_code == 200
    assert "only on your laptop" in scope_question.json()["message"].lower()
    assert scope_question.json()["action_id"] is None

    prepared = client.post(
        "/chat/message",
        headers=employee_headers,
        json={
            "conversation_id": started_data["conversation_id"],
            "message": "Only my laptop. It says unable to connect to this network.",
        },
    )
    assert prepared.status_code == 200
    preview = prepared.json()
    assert preview["action_preview"]["category"] == "Network"
    assert preview["action_preview"]["priority"] == "Medium"
    assert preview["action_preview"]["suggested_priority"] == "Low"
    assert "prepared the ticket" in preview["message"].lower()
    assert any("Validated ticket draft state" in item["content"] for item in parser_histories[2])
    conversation = chatbot_service.get_conversation(preview["conversation_id"], 1)
    assert conversation is not None
    assert conversation.ticket_draft is not None
    assert conversation.ticket_draft.ready_for_preview
    assert "I already restarted it, but it still does not connect." in conversation.ticket_draft.additional_details
    assert "Only my laptop." in conversation.ticket_draft.additional_details
    assert "It says unable to connect to this network." in conversation.ticket_draft.additional_details
    assert preview["action_preview"]["description"].count("I already restarted it") == 1
    with TestingSession() as db:
        assert db.scalar(select(Ticket)) is None

    edit_request = {
        "conversation_id": preview["conversation_id"],
        "action_id": preview["action_id"],
        "ticket": {
            "title": "Office Wi-Fi still unavailable",
            "description": "My laptop cannot connect to office Wi-Fi after restarting it.",
            "category_hint": "Network",
            "affected_service": "Company laptop",
            "impact": "Single user",
            "urgency": "High",
            "contact_method": "Email",
        },
    }
    foreign_edit = client.post("/chat/edit", headers=other_headers, json=edit_request)
    assert foreign_edit.status_code == 404
    manager_edit = client.post("/chat/edit", headers=manager_headers, json=edit_request)
    assert manager_edit.status_code == 403

    edited = client.post("/chat/edit", headers=employee_headers, json=edit_request)
    assert edited.status_code == 200
    assert edited.json()["action_id"] == preview["action_id"]
    assert edited.json()["action_preview"]["title"] == "Office Wi-Fi still unavailable"
    assert edited.json()["action_preview"]["priority"] == "High"
    with TestingSession() as db:
        assert db.scalar(select(Ticket)) is None

    cancelled = client.post(
        "/chat/confirm",
        headers=employee_headers,
        json={
            "conversation_id": preview["conversation_id"],
            "action_id": preview["action_id"],
            "confirm": False,
        },
    )
    assert cancelled.status_code == 200
    assert "cancelled" in cancelled.json()["message"].lower()
    conversation = chatbot_service.get_conversation(preview["conversation_id"], 1)
    assert conversation is not None
    assert conversation.ticket_draft is None
    with TestingSession() as db:
        assert db.scalar(select(Ticket)) is None


def test_chatbot_ollama_failure_returns_nontechnical_error(app_client, monkeypatch):
    client, _ = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")

    def fail_parser(message, history, role):
        raise RuntimeError("internal ollama stack details")

    monkeypatch.setattr(main, "interpret_message", fail_parser)
    monkeypatch.setattr(main, "AI_ENABLED", True)

    response = client.post(
        "/chat/message",
        headers=employee_headers,
        json={"message": "Show my tickets"},
    )

    assert response.status_code == 503
    assert "temporarily unavailable" in response.json()["detail"].lower()
    assert "internal ollama stack details" not in response.json()["detail"]


def test_chatbot_manager_rejection_collects_reason_and_requires_confirmation(app_client, monkeypatch):
    client, TestingSession = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    ticket = create_ticket(client, employee_headers)
    monkeypatch.setattr(
        main,
        "interpret_message",
        lambda message, history, role: chatbot_service.ChatIntent(
            intent="reject_ticket",
            ticket_code=ticket["ticket_code"],
        ) if "reject" in message.lower() else chatbot_service.ChatIntent(
            intent="provide_details",
            reason=message,
        ),
    )

    reason_prompt = client.post(
        "/chat/message",
        headers=manager_headers,
        json={"message": f"Reject {ticket['ticket_code']}"},
    )
    assert reason_prompt.status_code == 200
    assert "rejection reason" in reason_prompt.json()["message"].lower()

    prepared = client.post(
        "/chat/message",
        headers=manager_headers,
        json={
            "conversation_id": reason_prompt.json()["conversation_id"],
            "message": "This request needs the approved access process.",
        },
    )
    assert prepared.status_code == 200
    preview = prepared.json()
    assert preview["action_preview"]["reason"] == "This request needs the approved access process."
    with TestingSession() as db:
        assert db.get(Ticket, ticket["id"]).approval_status == "Pending"

    completed = client.post(
        "/chat/confirm",
        headers=manager_headers,
        json={
            "conversation_id": preview["conversation_id"],
            "action_id": preview["action_id"],
            "confirm": True,
        },
    )
    assert completed.status_code == 200
    assert completed.json()["data"]["approval_status"] == "Rejected"
    with TestingSession() as db:
        assert db.get(Ticket, ticket["id"]).rejection_reason == "This request needs the approved access process."


def test_chatbot_it_updates_only_approved_tickets_after_confirmation(app_client, monkeypatch):
    client, TestingSession = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    agent_headers = login(client, "agent@example.com", "AgentPass123!")
    ticket = create_ticket(client, employee_headers)
    approved = approve_ticket(client, ticket["id"])
    monkeypatch.setattr(
        main,
        "interpret_message",
        lambda message, history, role: chatbot_service.ChatIntent(
            intent="update_ticket",
            ticket_code=approved["ticket_code"],
            status="In Progress",
        ),
    )

    prepared = client.post(
        "/chat/message",
        headers=agent_headers,
        json={"message": f"Set {approved['ticket_code']} to In Progress"},
    )
    assert prepared.status_code == 200
    preview = prepared.json()
    with TestingSession() as db:
        assert db.get(Ticket, ticket["id"]).status == "Open"

    completed = client.post(
        "/chat/confirm",
        headers=agent_headers,
        json={
            "conversation_id": preview["conversation_id"],
            "action_id": preview["action_id"],
            "confirm": True,
        },
    )
    assert completed.status_code == 200
    assert completed.json()["data"]["status"] == "In Progress"

    pending = create_ticket(client, employee_headers)
    monkeypatch.setattr(
        main,
        "interpret_message",
        lambda message, history, role: chatbot_service.ChatIntent(
            intent="update_ticket",
            ticket_code=pending["ticket_code"],
            status="In Progress",
        ),
    )
    blocked = client.post(
        "/chat/message",
        headers=agent_headers,
        json={"message": f"Set {pending['ticket_code']} to In Progress"},
    )
    assert blocked.status_code == 200
    assert "approved tickets only" in blocked.json()["message"]
    assert blocked.json()["action_id"] is None


def test_chatbot_ticket_reads_are_scoped_and_mutations_can_be_cancelled(app_client, monkeypatch):
    client, TestingSession = app_client
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    other_headers = login(client, "other@example.com", "OtherPass123!")
    manager_headers = login(client, "manager@example.com", "ManagerPass123!")
    own_ticket = create_ticket(client, employee_headers)
    other_ticket = create_ticket(client, other_headers)
    monkeypatch.setattr(
        main,
        "interpret_message",
        lambda message, history, role: chatbot_service.ChatIntent(intent="list_my_tickets"),
    )

    own_list = client.post("/chat/message", headers=employee_headers, json={"message": "Show my tickets"})
    assert own_list.status_code == 200
    assert [ticket["ticket_code"] for ticket in own_list.json()["data"]] == [own_ticket["ticket_code"]]

    monkeypatch.setattr(
        main,
        "interpret_message",
        lambda message, history, role: chatbot_service.ChatIntent(
            intent="ticket_details",
            ticket_code=other_ticket["ticket_code"],
        ),
    )
    private_detail = client.post(
        "/chat/message",
        headers=employee_headers,
        json={"message": f"Show {other_ticket['ticket_code']}"},
    )
    assert private_detail.status_code == 404

    monkeypatch.setattr(
        main,
        "interpret_message",
        lambda message, history, role: chatbot_service.ChatIntent(
            intent="approve_ticket",
            ticket_code=own_ticket["ticket_code"],
        ),
    )
    denied_approval = client.post(
        "/chat/message",
        headers=employee_headers,
        json={"message": f"Approve {own_ticket['ticket_code']}"},
    )
    assert denied_approval.status_code == 200
    assert denied_approval.json()["action_id"] is None
    assert "only a manager" in denied_approval.json()["message"].lower()

    monkeypatch.setattr(
        main,
        "interpret_message",
        lambda message, history, role: chatbot_service.ChatIntent(
            intent="reject_ticket",
            ticket_code=own_ticket["ticket_code"],
            reason="Duplicate request.",
        ),
    )
    prepared = client.post(
        "/chat/message",
        headers=manager_headers,
        json={"message": f"Reject {own_ticket['ticket_code']} as a duplicate"},
    )
    assert prepared.status_code == 200
    preview = prepared.json()
    cancelled = client.post(
        "/chat/confirm",
        headers=manager_headers,
        json={
            "conversation_id": preview["conversation_id"],
            "action_id": preview["action_id"],
            "confirm": False,
        },
    )
    assert cancelled.status_code == 200
    assert "cancelled" in cancelled.json()["message"].lower()
    with TestingSession() as db:
        assert db.get(Ticket, own_ticket["id"]).approval_status == "Pending"


def test_chatbot_requires_auth_and_enabled_ai_configuration(app_client, monkeypatch):
    client, _ = app_client
    assert client.post("/chat/message", json={"message": "Show my tickets"}).status_code == 401
    employee_headers = login(client, "employee@example.com", "EmployeePass123!")
    monkeypatch.setattr(main, "AI_ENABLED", False)

    response = client.post(
        "/chat/message",
        headers=employee_headers,
        json={"message": "Show my tickets"},
    )

    assert response.status_code == 503
    assert "disabled" in response.json()["detail"].lower()


def test_ticket_approval_migration_preserves_legacy_records():
    legacy_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    with legacy_engine.begin() as connection:
        connection.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY)")
        connection.exec_driver_sql("CREATE TABLE tickets (id INTEGER PRIMARY KEY, title TEXT)")
        connection.exec_driver_sql("INSERT INTO tickets (id, title) VALUES (1, 'Existing ticket')")

    migrate_ticket_approval_schema(legacy_engine)
    migrate_ticket_approval_schema(legacy_engine)
    with legacy_engine.connect() as connection:
        row = connection.exec_driver_sql(
            "SELECT id, title, approval_status, approved_by, approved_at, rejection_reason FROM tickets"
        ).one()
    assert row == (1, "Existing ticket", "Approved", None, None, None)
    legacy_engine.dispose()
