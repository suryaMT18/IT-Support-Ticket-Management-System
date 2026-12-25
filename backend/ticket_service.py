import json
import logging
import re
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ai_service import TicketAnalysis, analyze_ticket
from config import AI_CONFIDENCE_THRESHOLD, AI_ENABLED, OLLAMA_MODEL, SLA_PAUSE_ON_HOLD, SLA_TARGETS, TEAM_ROUTING
from database import SessionLocal
from models import Ticket, TicketEvent, User, utc_now
from schemas import TicketOut


logger = logging.getLogger(__name__)

ALLOWED_TRANSITIONS = {
    "Pending Manager Approval": set(),
    "New": {"Human Review", "Open", "Cancelled"},
    "Human Review": {"Open", "Assigned", "Cancelled"},
    "Open": {"Assigned", "In Progress", "On Hold", "Cancelled"},
    "Assigned": {"In Progress", "Open", "On Hold", "Cancelled"},
    "In Progress": {"On Hold", "Resolved", "Open"},
    "On Hold": {"In Progress", "Open", "Cancelled"},
    "Resolved": {"Closed", "Reopened"},
    "Reopened": {"Open", "Assigned", "In Progress"},
    "Closed": {"Reopened"},
    "Cancelled": set(),
    "Rejected": set(),
}

CATEGORIES = [
    "Hardware",
    "Software / Application",
    "Network",
    "Access / Account",
    "Email / Collaboration",
    "Security",
    "Other / Unknown",
]
PRIORITIES = ["Critical", "High", "Medium", "Low"]
STATUSES = list(ALLOWED_TRANSITIONS)
RISK_PATTERNS = {
    "security_concern": re.compile(r"\b(phish(?:ing)?|malware|ransomware|compromised|hacked|data breach)\b", re.I),
    "possible_outage": re.compile(r"\b(everyone|multiple users|whole team|entire department|company-wide|widespread outage)\b", re.I),
    "data_loss": re.compile(r"\b(data loss|lost files|deleted files|missing data|cannot recover)\b", re.I),
    "safety_impact": re.compile(r"\b(safety risk|physical danger|injury|smoke|burning smell)\b", re.I),
}


def determine_priority(impact: str, urgency: str) -> str:
    if impact == "Business-wide" or urgency == "Critical":
        return "Critical"
    if urgency == "High":
        return "High"
    if impact in {"Multiple users", "Team", "Department"} and urgency == "Low":
        return "Medium"
    return urgency


def detect_risks(text: str) -> list[str]:
    return [flag for flag, pattern in RISK_PATTERNS.items() if pattern.search(text)]


def add_event(
    db: Session,
    ticket: Ticket,
    actor: User | None,
    action: str,
    details: str,
    visibility: str = "public",
) -> None:
    db.add(
        TicketEvent(
            ticket_id=ticket.id,
            actor_id=actor.id if actor else None,
            actor_name=actor.name if actor else "System",
            action=action,
            details=details,
            visibility=visibility,
        )
    )


def sla_state(ticket: Ticket, kind: str, now: datetime | None = None) -> str:
    priority_targets = SLA_TARGETS.get(ticket.priority, {})
    target_name = f"{kind}_hours"
    if not isinstance(priority_targets, dict) or target_name not in priority_targets:
        return "Not Started"

    now = now or utc_now()
    due_at = getattr(ticket, f"sla_{kind}_due_at")
    if due_at is None:
        return "Not Started"
    completed_at = ticket.first_response_at if kind == "response" else ticket.resolved_at
    if completed_at:
        return "Met" if completed_at <= due_at else "Breached"
    if SLA_PAUSE_ON_HOLD and ticket.status == "On Hold":
        return "Paused"
    if now >= due_at:
        return "Breached"
    target_seconds = float(priority_targets[target_name]) * 3600
    elapsed = max(0, (now - ticket.created_at).total_seconds())
    return "At Risk" if target_seconds and elapsed / target_seconds >= 0.8 else "On Track"


def ticket_to_out(ticket: Ticket) -> TicketOut:
    data = {
        column.name: getattr(ticket, column.name)
        for column in Ticket.__table__.columns
        if column.name in TicketOut.model_fields
    }
    try:
        risk_flags = json.loads(ticket.ai_risk_flags or "[]")
    except json.JSONDecodeError:
        logger.error("Ticket %s has invalid stored AI risk flags", ticket.ticket_code)
        risk_flags = []
    data["ai_risk_flags"] = risk_flags
    data["response_sla_state"] = sla_state(ticket, "response")
    data["resolution_sla_state"] = sla_state(ticket, "resolution")
    return TicketOut.model_validate(data)


def apply_sla_targets(ticket: Ticket, force: bool = False) -> None:
    targets = SLA_TARGETS.get(ticket.priority, {})
    if force:
        ticket.sla_response_due_at = None
        ticket.sla_resolution_due_at = None
    if not isinstance(targets, dict):
        return
    created_at = ticket.created_at or utc_now()
    for kind in ("response", "resolution"):
        hours = targets.get(f"{kind}_hours")
        if hours is not None and (force or getattr(ticket, f"sla_{kind}_due_at") is None):
            setattr(ticket, f"sla_{kind}_due_at", created_at + timedelta(hours=float(hours)))


def _should_review(analysis: TicketAnalysis, risk_flags: list[str], impact: str) -> bool:
    return (
        analysis.confidence < AI_CONFIDENCE_THRESHOLD
        or analysis.suggested_category == "Other / Unknown"
        or analysis.suggested_category == "Security"
        or analysis.clarification_needed
        or bool(risk_flags)
        or impact != "Single user"
        or not TEAM_ROUTING.get(analysis.suggested_category)
    )


def process_ai_analysis(ticket_id: int) -> None:
    db = SessionLocal()
    try:
        ticket = db.scalar(select(Ticket).where(Ticket.id == ticket_id))
        if ticket is None or ticket.ai_status != "Pending":
            return
        if not AI_ENABLED:
            ticket.ai_status = "Unavailable"
            ticket.assigned_team = "General IT / Human Review"
            add_event(
                db,
                ticket,
                None,
                "triage",
                "AI analysis is disabled; manager approval is required before support can begin.",
            )
            db.commit()
            return

        try:
            analysis = analyze_ticket(ticket.description, ticket.title, ticket.impact, ticket.urgency)
        except Exception:
            logger.exception("AI analysis failed for ticket %s; retaining it for manual triage", ticket.ticket_code)
            ticket.ai_status = "Unavailable"
            ticket.assigned_team = "General IT / Human Review"
            add_event(
                db,
                ticket,
                None,
                "triage",
                "AI analysis was unavailable or invalid; manager approval is required before support can begin.",
            )
            db.commit()
            return

        _save_analysis(db, ticket, analysis)
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Could not persist AI analysis for ticket %s", ticket_id)
        try:
            ticket = db.scalar(select(Ticket).where(Ticket.id == ticket_id))
            if ticket is not None:
                ticket.ai_status = "Unavailable"
                ticket.assigned_team = "General IT / Human Review"
                add_event(
                    db,
                    ticket,
                    None,
                    "triage",
                    "AI results could not be saved; manager approval is required before support can begin.",
                )
                db.commit()
        except Exception:
            db.rollback()
            logger.exception("Could not mark ticket %s for manual review", ticket_id)
    finally:
        db.close()


def _save_analysis(db: Session, ticket: Ticket, analysis: TicketAnalysis) -> None:
    risk_flags = sorted(set(analysis.risk_flags + detect_risks(f"{ticket.title}\n{ticket.description}")))
    ticket.suggested_category = analysis.suggested_category
    ticket.suggested_priority = analysis.suggested_priority
    ticket.ai_summary = analysis.summary
    ticket.ai_confidence = analysis.confidence
    ticket.ai_rationale = analysis.rationale
    ticket.ai_risk_flags = json.dumps(risk_flags)
    ticket.ai_clarification_question = analysis.clarification_question
    ticket.ai_model = OLLAMA_MODEL
    ticket.ai_status = "Complete"
    ticket.priority = determine_priority(ticket.impact, ticket.urgency)

    review_required = _should_review(analysis, risk_flags, ticket.impact)
    if review_required:
        ticket.category = analysis.suggested_category
        ticket.assigned_team = (
            "Security Operations / Human Review"
            if "security_concern" in risk_flags or analysis.suggested_category == "Security"
            else "General IT / Human Review"
        )
    else:
        ticket.category = analysis.suggested_category
        ticket.assigned_team = TEAM_ROUTING.get(analysis.suggested_category, "General IT / Human Review")

    apply_sla_targets(ticket, force=True)
    ticket.updated_at = utc_now()
    reason = (
        "AI triage completed; human review is recommended. Manager approval is required before support can begin."
        if review_required
        else "AI triage completed and a support team was suggested. Manager approval is required before support can begin."
    )
    if analysis.clarification_needed and analysis.clarification_question:
        reason += f" Clarification suggested: {analysis.clarification_question}"
    add_event(db, ticket, None, "triage", reason)
