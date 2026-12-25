import csv
import io
import logging
import re
import uuid
from contextlib import asynccontextmanager
from datetime import date, datetime, time, timedelta, timezone

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ai_service import analyze_ticket
from chatbot_service import (
    ChatIntent,
    add_history,
    claim_action,
    discard_action,
    finish_action,
    get_conversation,
    interpret_message,
    new_conversation,
    queue_action,
    revise_action,
    TicketDraftState,
)
from config import AI_ENABLED, CORS_ORIGINS, DEMO_USERS, SLA_PAUSE_ON_HOLD, TEAM_ROUTING
from database import Base, SessionLocal, engine, get_db, migrate_ticket_approval_schema
from models import Ticket, TicketEvent, User, utc_now
from schemas import (
    AddComment,
    ChatConfirmRequest,
    ChatMessageRequest,
    ChatResponse,
    ChatTicketEditRequest,
    CreateTicket,
    DashboardStats,
    EventOut,
    LoginRequest,
    LoginResponse,
    TicketApproval,
    TicketCommentOut,
    TicketDetail,
    TicketOut,
    TicketUpdate,
    UserOut,
)
from security import authenticate, create_access_token, read_access_token, seed_demo_users
from ticket_service import (
    ALLOWED_TRANSITIONS,
    CATEGORIES,
    PRIORITIES,
    STATUSES,
    add_event,
    apply_sla_targets,
    determine_priority,
    process_ai_analysis,
    sla_state,
    ticket_to_out,
)


logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")
TICKET_EXPORT_HEADERS = (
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
)
CSV_FORMULA_PREFIX = re.compile(r"^[\s\x00-\x1f]*[=+\-@]")


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    migrate_ticket_approval_schema(engine)
    db = SessionLocal()
    try:
        seed_demo_users(db, DEMO_USERS)
        if not DEMO_USERS:
            logger.warning("No demo users configured. Add DEMO_USERS_JSON to the backend .env file.")
    finally:
        db.close()
    yield


app = FastAPI(
    title="RioDesk - Powered by Mouri Tech",
    version="1.0.0",
    description="Mouri Tech IT support portal for employee ticketing, manager approvals, and support workflows.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["Content-Disposition"],
)


@app.get("/")
def root():
    return {
        "service": "RioDesk - Powered by Mouri Tech",
        "status": "ok",
        "health": "/health",
        "docs": "/docs",
    }


def current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    user_id = read_access_token(token)
    user = db.get(User, user_id) if user_id is not None else None
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Please sign in again.")
    return user


def require_roles(*roles: str):
    def dependency(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this action.")
        return user

    return dependency


def _check_ticket_access(ticket: Ticket, user: User) -> None:
    if user.role == "employee" and ticket.requester_id != user.id:
        logger.warning("Denied ticket access for user_id=%s ticket_id=%s", user.id, ticket.id)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found.")


def _get_ticket_or_404(db: Session, ticket_id: int, user: User) -> Ticket:
    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found.")
    _check_ticket_access(ticket, user)
    return ticket


def _filters(
    db: Session,
    user: User,
    status_filter: str | None,
    priority: str | None,
    category: str | None,
    team: str | None,
    assignee: str | None,
    date_from: date | None,
    date_to: date | None,
    search: str | None,
    email: str | None = None,
    sla_state_filter: str | None = None,
    approval_status_filter: str | None = None,
) -> list[Ticket]:
    statement = select(Ticket)
    if user.role == "employee":
        statement = statement.where(Ticket.requester_id == user.id)
    if email:
        statement = statement.where(Ticket.employee_email == email.lower())
    if status_filter:
        statuses = [value.strip() for value in status_filter.split(",")]
        statement = statement.where(Ticket.status.in_(statuses))
    if approval_status_filter:
        statement = statement.where(Ticket.approval_status == approval_status_filter)
    if priority:
        statement = statement.where(Ticket.priority == priority)
    if category:
        if category == "Other / Unknown":
            statement = statement.where(
                (Ticket.category == category) | Ticket.category.is_(None)
            )
        else:
            statement = statement.where(Ticket.category == category)
    if team:
        statement = statement.where(Ticket.assigned_team == team)
    if assignee:
        statement = statement.where(Ticket.assigned_to == assignee.lower())
    if date_from:
        statement = statement.where(Ticket.created_at >= datetime.combine(date_from, time.min))
    if date_to:
        statement = statement.where(
            Ticket.created_at < datetime.combine(date_to + timedelta(days=1), time.min)
        )
    if search:
        term = f"%{search.strip()}%"
        statement = statement.where(
            Ticket.ticket_code.ilike(term)
            | Ticket.title.ilike(term)
            | Ticket.employee_name.ilike(term)
            | Ticket.employee_email.ilike(term)
        )
    tickets = list(db.scalars(statement.order_by(Ticket.created_at.desc())).all())
    if sla_state_filter:
        tickets = [
            ticket
            for ticket in tickets
            if sla_state(ticket, "response") == sla_state_filter
            or sla_state(ticket, "resolution") == sla_state_filter
        ]
    return tickets


def _event_history(ticket: Ticket, user: User) -> list[EventOut]:
    events = [
        event
        for event in ticket.events
        if (user.role != "employee" or event.visibility == "public")
        and (user.role != "manager" or event.action != "internal_note")
    ]
    return [EventOut.model_validate(event) for event in events]


def _ticket_detail(ticket: Ticket, user: User) -> TicketDetail:
    base = ticket_to_out(ticket).model_dump()
    base["history"] = _event_history(ticket, user)
    return TicketDetail.model_validate(base)


def _validate_filter_values(
    status_filter: str | None,
    priority: str | None,
    category: str | None,
    sla_state_filter: str | None = None,
    approval_status_filter: str | None = None,
) -> None:
    if status_filter:
        invalid_statuses = [
            value.strip() for value in status_filter.split(",") if value.strip() not in STATUSES
        ]
        if invalid_statuses:
            raise HTTPException(status_code=422, detail=f"Status must be one of: {', '.join(STATUSES)}.")
    if priority and priority not in PRIORITIES:
        raise HTTPException(status_code=422, detail=f"Priority must be one of: {', '.join(PRIORITIES)}.")
    if category and category not in CATEGORIES:
        raise HTTPException(status_code=422, detail=f"Category must be one of: {', '.join(CATEGORIES)}.")
    if sla_state_filter and sla_state_filter not in {"Not Started", "On Track", "At Risk", "Breached", "Met", "Paused"}:
        raise HTTPException(status_code=422, detail="Choose a supported SLA state.")
    if approval_status_filter and approval_status_filter not in {"Pending", "Approved", "Rejected"}:
        raise HTTPException(status_code=422, detail="Choose a supported approval status.")


def _filtered_tickets(
    db: Session,
    user: User,
    status_filter: str | None,
    priority: str | None,
    category: str | None,
    team: str | None,
    assignee: str | None,
    date_from: date | None,
    date_to: date | None,
    search: str | None,
    sla_state_filter: str | None,
    approval_status_filter: str | None,
) -> list[Ticket]:
    _validate_filter_values(status_filter, priority, category, sla_state_filter, approval_status_filter)
    return _filters(
        db,
        user,
        status_filter,
        priority,
        category,
        team,
        assignee,
        date_from,
        date_to,
        search,
        sla_state_filter=sla_state_filter,
        approval_status_filter=approval_status_filter,
    )


def _csv_value(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        timestamp = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return timestamp.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    text = str(value)
    return f"'{text}" if CSV_FORMULA_PREFIX.match(text) else text


def _tickets_csv(tickets: list[Ticket]) -> bytes:
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\r\n")
    writer.writerow(TICKET_EXPORT_HEADERS)
    for ticket in tickets:
        writer.writerow(
            _csv_value(value)
            for value in (
                ticket.ticket_code or ticket.id,
                ticket.employee_name,
                ticket.employee_email,
                ticket.title,
                ticket.description,
                ticket.ai_summary,
                ticket.category,
                ticket.priority,
                ticket.approval_status,
                ticket.status,
                ticket.assigned_team,
                ticket.assigned_to,
                ticket.rejection_reason,
                ticket.created_at,
                ticket.updated_at,
            )
        )
    return output.getvalue().encode("utf-8")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = authenticate(db, str(payload.email), payload.password)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Email or password is incorrect.")
    return LoginResponse(access_token=create_access_token(user), user=UserOut.model_validate(user))


@app.get("/auth/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@app.post("/tickets", response_model=TicketOut, status_code=status.HTTP_201_CREATED)
def create_ticket(
    payload: CreateTicket,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("employee")),
):
    now = utc_now()
    ticket = Ticket(
        requester_id=user.id,
        employee_name=user.name,
        employee_email=user.email,
        title=payload.title,
        description=payload.description,
        affected_service=payload.affected_service,
        contact_method=payload.contact_method,
        impact=payload.impact,
        urgency=payload.urgency,
        category=payload.category_hint,
        priority=determine_priority(payload.impact, payload.urgency),
        assigned_team="General IT / Human Review",
        status="Pending Manager Approval",
        approval_status="Pending",
        created_at=now,
        updated_at=now,
    )
    db.add(ticket)
    db.flush()
    ticket.ticket_code = f"IT-{ticket.id:06d}"
    apply_sla_targets(ticket)
    add_event(db, ticket, user, "created", "Ticket submitted.")
    db.commit()
    db.refresh(ticket)
    background_tasks.add_task(process_ai_analysis, ticket.id)
    return ticket_to_out(ticket)


@app.get("/tickets/my", response_model=list[TicketOut])
def my_tickets(
    email: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    priority: str | None = None,
    category: str | None = None,
    team: str | None = None,
    assignee: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = None,
    sla_state_filter: str | None = Query(default=None, alias="sla_state"),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    if user.role == "employee" and email and email.lower() != user.email.lower():
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only view your own tickets.")
    _validate_filter_values(status_filter, priority, category, sla_state_filter)
    return [
        ticket_to_out(ticket)
        for ticket in _filters(
            db,
            user,
            status_filter,
            priority,
            category,
            team,
            assignee,
            date_from,
            date_to,
            search,
            email,
            sla_state_filter,
        )
    ]


@app.get("/tickets", response_model=list[TicketOut])
def list_tickets(
    status_filter: str | None = Query(default=None, alias="status"),
    priority: str | None = None,
    category: str | None = None,
    team: str | None = None,
    assignee: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = None,
    sla_state_filter: str | None = Query(default=None, alias="sla_state"),
    approval_status_filter: str | None = Query(default=None, alias="approval_status"),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("employee", "it_agent", "manager")),
):
    return [
        ticket_to_out(ticket)
        for ticket in _filtered_tickets(
            db,
            user,
            status_filter,
            priority,
            category,
            team,
            assignee,
            date_from,
            date_to,
            search,
            sla_state_filter,
            approval_status_filter,
        )
    ]


@app.get("/tickets/export")
def export_tickets(
    status_filter: str | None = Query(default=None, alias="status"),
    priority: str | None = None,
    category: str | None = None,
    team: str | None = None,
    assignee: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = None,
    sla_state_filter: str | None = Query(default=None, alias="sla_state"),
    approval_status_filter: str | None = Query(default=None, alias="approval_status"),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("employee", "it_agent", "manager")),
):
    tickets = _filtered_tickets(
        db,
        user,
        status_filter,
        priority,
        category,
        team,
        assignee,
        date_from,
        date_to,
        search,
        sla_state_filter,
        approval_status_filter,
    )
    export_date = datetime.now(timezone.utc).date().isoformat()
    prefix = "RioDesk_Approved_Tickets" if approval_status_filter == "Approved" else "RioDesk_Tickets"
    filename = f"{prefix}_{export_date}.csv"
    return StreamingResponse(
        iter([_tickets_csv(tickets)]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@app.get("/tickets/{ticket_id}", response_model=TicketDetail)
def get_ticket(
    ticket_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    return _ticket_detail(_get_ticket_or_404(db, ticket_id, user), user)


@app.post("/tickets/{ticket_id}/approval", response_model=TicketDetail)
def decide_ticket_approval(
    ticket_id: int,
    payload: TicketApproval,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("manager")),
):
    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found.")
    if ticket.approval_status != "Pending":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This ticket is no longer awaiting approval.")

    decided_at = utc_now()
    if payload.decision == "reject":
        if not payload.reason:
            raise HTTPException(status_code=422, detail="Provide a reason when rejecting a ticket.")
        ticket.approval_status = "Rejected"
        ticket.status = "Rejected"
        ticket.rejection_reason = payload.reason
        details = f"Ticket rejected. Reason: {payload.reason}"
    else:
        ticket.approval_status = "Approved"
        ticket.approved_by = user.id
        ticket.approved_at = decided_at
        ticket.status = "Open"
        ticket.assigned_team = TEAM_ROUTING.get(ticket.category or "", "General IT / Human Review")
        details = f"Ticket approved and opened for IT support by {user.name}."
    ticket.updated_at = decided_at
    add_event(db, ticket, user, "approval", details)
    db.commit()
    db.refresh(ticket)
    return _ticket_detail(ticket, user)


@app.put("/tickets/{ticket_id}", response_model=TicketDetail)
def update_ticket(
    ticket_id: int,
    payload: TicketUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    ticket = _get_ticket_or_404(db, ticket_id, user)
    if user.role == "it_agent" and ticket.approval_status != "Approved":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="IT support actions are available only after manager approval.",
        )
    changes = payload.model_dump(exclude_unset=True)
    reason = (changes.pop("reason", None) or "").strip()

    if user.role == "employee":
        if set(changes) != {"status"} or changes["status"] not in {"Closed", "Reopened"}:
            raise HTTPException(status_code=403, detail="Employees may only confirm or request reopening a resolved ticket.")
        if changes["status"] == "Reopened" and not reason:
            raise HTTPException(status_code=422, detail="Provide a reason when requesting a reopen.")
    elif user.role != "it_agent":
        raise HTTPException(status_code=403, detail="You do not have access to this action.")

    if "category" in changes and changes["category"] != ticket.category and not reason:
        raise HTTPException(status_code=422, detail="Provide a reason when overriding the ticket category.")
    if "priority" in changes and changes["priority"] != ticket.priority and not reason:
        raise HTTPException(status_code=422, detail="Provide a reason when overriding ticket priority.")
    if "assigned_team" in changes and changes["assigned_team"] != ticket.assigned_team and not reason:
        raise HTTPException(status_code=422, detail="Provide a reason when changing the assigned team.")
    if "assigned_to" in changes and changes["assigned_to"] != ticket.assigned_to and not reason:
        raise HTTPException(status_code=422, detail="Provide a reason when changing the assignee.")

    if "assigned_team" in changes:
        known_teams = set(TEAM_ROUTING.values()) | {"General IT / Human Review"}
        if changes["assigned_team"] not in known_teams:
            raise HTTPException(status_code=422, detail="Choose a team configured in the routing map.")
    if changes.get("assigned_to"):
        assignee = db.scalar(
            select(User).where(
                User.email == str(changes["assigned_to"]).lower(),
                User.role == "it_agent",
                User.is_active.is_(True),
            )
        )
        if assignee is None:
            raise HTTPException(status_code=422, detail="The selected assignee is not an active IT agent.")
        target_team = changes.get("assigned_team", ticket.assigned_team)
        if assignee.team not in {None, "", "All Teams", target_team}:
            raise HTTPException(status_code=422, detail="The selected agent does not belong to the assigned team.")

    old_status = ticket.status
    old_team, old_assignee = ticket.assigned_team, ticket.assigned_to
    old_category, old_priority = ticket.category, ticket.priority
    new_status = changes.get("status")
    if new_status and new_status not in ALLOWED_TRANSITIONS[ticket.status]:
        allowed = ", ".join(sorted(ALLOWED_TRANSITIONS[ticket.status])) or "none"
        raise HTTPException(
            status_code=422,
            detail=f"Cannot move a ticket from {ticket.status} to {new_status}. Allowed next statuses: {allowed}.",
        )
    if new_status == "Resolved":
        resolution = changes.get("resolution_summary", ticket.resolution_summary)
        if not resolution or len(resolution.strip()) < 10:
            raise HTTPException(status_code=422, detail="Enter a resolution summary of at least 10 characters.")

    for key in ("category", "priority", "impact", "urgency", "assigned_team", "assigned_to", "resolution_summary"):
        if key in changes:
            value = changes[key]
            setattr(ticket, key, str(value).lower() if key == "assigned_to" and value else value)

    if "category" in changes and ticket.category != old_category and "assigned_team" not in changes:
        ticket.assigned_team = TEAM_ROUTING.get(ticket.category, "General IT / Human Review")
    if "impact" in changes or "urgency" in changes:
        ticket.priority = determine_priority(ticket.impact, ticket.urgency)
    if new_status:
        changed_at = utc_now()
        if SLA_PAUSE_ON_HOLD and new_status == "On Hold":
            ticket.sla_paused_at = changed_at
        elif SLA_PAUSE_ON_HOLD and old_status == "On Hold" and ticket.sla_paused_at:
            paused_for = changed_at - ticket.sla_paused_at
            if ticket.sla_response_due_at:
                ticket.sla_response_due_at += paused_for
            if ticket.sla_resolution_due_at:
                ticket.sla_resolution_due_at += paused_for
            ticket.sla_paused_at = None
        ticket.status = new_status
        if new_status == "Resolved":
            ticket.resolved_at = changed_at
    if ticket.priority != old_priority or ticket.category != old_category:
        add_event(
            db,
            ticket,
            user,
            "override",
            f"Category: {old_category or 'Unclassified'} → {ticket.category or 'Unclassified'}; "
            f"priority: {old_priority} → {ticket.priority}. Reason: {reason or 'Policy update.'}",
            "internal",
        )
    if ticket.assigned_team != old_team or ticket.assigned_to != old_assignee:
        add_event(
            db,
            ticket,
            user,
            "assignment",
            f"Reassigned from {old_team}"
            + (f" ({old_assignee})" if old_assignee else "")
            + f" to {ticket.assigned_team}"
            + (f" ({ticket.assigned_to})" if ticket.assigned_to else "")
            + f". Reason: {reason or 'Assignment updated.'}",
        )
    if new_status:
        add_event(
            db,
            ticket,
            user,
            "status",
            f"Status changed from {old_status} to {new_status}."
            + (" SLA clock paused." if SLA_PAUSE_ON_HOLD and new_status == "On Hold" else "")
            + (" SLA clock resumed." if SLA_PAUSE_ON_HOLD and old_status == "On Hold" and new_status != "On Hold" else "")
            + (f" {reason}" if reason else ""),
        )
    ticket.updated_at = utc_now()
    apply_sla_targets(ticket, force=ticket.priority != old_priority)
    db.commit()
    db.refresh(ticket)
    return _ticket_detail(ticket, user)


@app.post("/tickets/{ticket_id}/comments", response_model=TicketCommentOut, status_code=201)
def add_comment(
    ticket_id: int,
    payload: AddComment,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    ticket = _get_ticket_or_404(db, ticket_id, user)
    if user.role == "it_agent" and ticket.approval_status != "Approved":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="IT support actions are available only after manager approval.",
        )
    if user.role == "employee":
        if payload.visibility != "public" or ticket.status in {"Closed", "Cancelled"}:
            raise HTTPException(status_code=403, detail="This ticket cannot accept that comment.")
    elif user.role != "it_agent":
        raise HTTPException(status_code=403, detail="You do not have access to this action.")
    action = "internal_note" if payload.visibility == "internal" else "comment"
    event = TicketEvent(
        ticket_id=ticket.id,
        actor_id=user.id,
        actor_name=user.name,
        action=action,
        details=payload.body,
        visibility=payload.visibility,
    )
    db.add(event)
    if payload.visibility == "public" and user.role == "it_agent" and not ticket.first_response_at:
        ticket.first_response_at = utc_now()
    ticket.updated_at = utc_now()
    db.commit()
    db.refresh(event)
    return TicketCommentOut.model_validate(event)


@app.get("/dashboard/stats", response_model=DashboardStats)
def dashboard_stats(
    status_filter: str | None = Query(default=None, alias="status"),
    priority: str | None = None,
    category: str | None = None,
    team: str | None = None,
    assignee: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = None,
    sla_state_filter: str | None = Query(default=None, alias="sla_state"),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("manager")),
):
    _validate_filter_values(status_filter, priority, category, sla_state_filter)
    tickets = _filters(
        db,
        user,
        status_filter,
        priority,
        category,
        team,
        assignee,
        date_from,
        date_to,
        search,
        sla_state_filter=sla_state_filter,
    )
    statuses = {value: 0 for value in STATUSES}
    priorities = {value: 0 for value in PRIORITIES}
    approvals = {"Pending": 0, "Approved": 0, "Rejected": 0}
    categories = {value: 0 for value in CATEGORIES}
    teams: dict[str, int] = {}
    response_sla_breached = 0
    resolution_sla_breached = 0
    response_sla_at_risk = 0
    resolution_sla_at_risk = 0
    sla_obligations = 0
    for ticket in tickets:
        statuses[ticket.status] = statuses.get(ticket.status, 0) + 1
        priorities[ticket.priority] = priorities.get(ticket.priority, 0) + 1
        approvals[ticket.approval_status] = approvals.get(ticket.approval_status, 0) + 1
        category = ticket.category or "Other / Unknown"
        categories[category] = categories.get(category, 0) + 1
        if ticket.status in {"Open", "In Progress"}:
            teams[ticket.assigned_team] = teams.get(ticket.assigned_team, 0) + 1
        response_state = sla_state(ticket, "response")
        resolution_state = sla_state(ticket, "resolution")
        response_sla_breached += int(response_state == "Breached")
        resolution_sla_breached += int(resolution_state == "Breached")
        response_sla_at_risk += int(response_state == "At Risk")
        resolution_sla_at_risk += int(resolution_state == "At Risk")
        sla_obligations += int(response_state != "Not Started")
        sla_obligations += int(resolution_state != "Not Started")
    sla_breached_total = response_sla_breached + resolution_sla_breached
    return DashboardStats(
        total=len(tickets),
        statuses=statuses,
        priorities=priorities,
        approvals=approvals,
        categories=categories,
        teams=teams,
        response_sla_breached=response_sla_breached,
        resolution_sla_breached=resolution_sla_breached,
        response_sla_at_risk=response_sla_at_risk,
        resolution_sla_at_risk=resolution_sla_at_risk,
        sla_obligations=sla_obligations,
        sla_breached_total=sla_breached_total,
        sla_breach_percentage=(
            round(sla_breached_total / sla_obligations * 100, 1)
            if sla_obligations
            else 0.0
        ),
        generated_at=datetime.now(timezone.utc),
    )


def _chat_result(
    conversation_id: str,
    message: str,
    data=None,
    action_id: str | None = None,
    action_preview: dict | None = None,
) -> ChatResponse:
    return ChatResponse(
        conversation_id=conversation_id,
        message=message,
        data=data,
        action_id=action_id,
        action_preview=action_preview,
    )


def _chat_ticket_summary(ticket: Ticket) -> dict:
    return {
        "ticket_code": ticket.ticket_code or f"IT-{ticket.id:06d}",
        "title": ticket.title,
        "employee_name": ticket.employee_name,
        "employee_email": ticket.employee_email,
        "category": ticket.category,
        "priority": ticket.priority,
        "approval_status": ticket.approval_status,
        "status": ticket.status,
        "assigned_team": ticket.assigned_team,
        "assigned_to": ticket.assigned_to,
        "created_at": ticket.created_at,
        "updated_at": ticket.updated_at,
    }


def _chat_ticket_details(ticket: Ticket, user: User) -> dict:
    detail = _ticket_detail(ticket, user).model_dump(mode="json")
    return {
        key: detail[key]
        for key in (
            "ticket_code",
            "employee_name",
            "employee_email",
            "title",
            "description",
            "ai_summary",
            "category",
            "priority",
            "approval_status",
            "status",
            "assigned_team",
            "assigned_to",
            "created_at",
            "updated_at",
            "history",
        )
    }


def _chat_find_ticket(db: Session, code: str | None, user: User) -> Ticket | None:
    if not code:
        return None
    normalized = code.strip().upper()
    ticket = db.scalar(select(Ticket).where(Ticket.ticket_code.ilike(normalized)))
    if ticket is None and normalized.isdigit():
        ticket = db.get(Ticket, int(normalized))
    if ticket is not None:
        _check_ticket_access(ticket, user)
    return ticket


def _chat_ticket_list(
    db: Session,
    user: User,
    *,
    approval_status: str | None = None,
    ticket_status: str | None = None,
    search: str | None = None,
) -> list[Ticket]:
    return _filtered_tickets(
        db,
        user,
        ticket_status,
        None,
        None,
        None,
        None,
        None,
        None,
        search,
        None,
        approval_status,
    )


def _chat_action_preview(conversation_id: str, conversation, action: dict, preview: dict, text: str) -> ChatResponse:
    if conversation.pending_action is not None:
        return _chat_result(
            conversation_id,
            "Please confirm or cancel the action already waiting in this conversation first.",
            action_id=conversation.pending_action["id"],
            action_preview=conversation.pending_action["preview"],
        )
    action_id = queue_action(conversation, {**action, "preview": preview})
    if action_id is None:
        return _chat_result(
            conversation_id,
            "Please confirm or cancel the action already waiting in this conversation first.",
            action_id=conversation.pending_action["id"],
            action_preview=conversation.pending_action["preview"],
        )
    return _chat_result(
        conversation_id,
        text,
        action_id=action_id,
        action_preview=preview,
    )


def _chat_ticket_preview(payload: CreateTicket, analysis) -> dict:
    return {
        "type": "create_ticket",
        "title": payload.title,
        "description": payload.description,
        "category": analysis.suggested_category if analysis else payload.category_hint,
        "category_hint": payload.category_hint,
        "priority": determine_priority(payload.impact, payload.urgency),
        "suggested_priority": analysis.suggested_priority if analysis else None,
        "ai_summary": analysis.summary if analysis else None,
        "affected_service": payload.affected_service,
        "impact": payload.impact,
        "urgency": payload.urgency,
        "contact_method": payload.contact_method,
        "approval_status": "Pending after submission",
    }


def _chat_prepare_employee_ticket(
    intent: ChatIntent,
    latest_message: str,
    conversation_id: str,
    conversation,
) -> ChatResponse:
    draft_data = (conversation.ticket_draft or TicketDraftState()).model_dump(mode="python")
    previous_description = (draft_data.get("description") or "").strip()
    extracted_description = (intent.description or "").strip()
    latest_detail = latest_message.strip()

    if extracted_description and not previous_description:
        description = extracted_description
    elif extracted_description and previous_description.casefold() in extracted_description.casefold():
        description = extracted_description
    elif extracted_description and extracted_description.casefold() in previous_description.casefold():
        description = previous_description
    elif previous_description and intent.intent == "provide_details" and latest_detail.casefold() not in previous_description.casefold():
        description = f"{previous_description}\n\nAdditional details: {latest_detail}".strip()
    elif intent.intent == "provide_details" and not previous_description:
        description = extracted_description or latest_detail
    elif previous_description:
        description = previous_description
    else:
        description = extracted_description

    for detail in intent.additional_details:
        cleaned_detail = detail.strip()
        if (
            cleaned_detail
            and cleaned_detail.casefold() not in description.casefold()
            and cleaned_detail.casefold() not in previous_description.casefold()
        ):
            description = f"{description}\n\nAdditional details: {cleaned_detail}".strip()

    draft_data["description"] = description or None
    for key in ("title", "category_hint", "affected_service", "impact", "urgency", "contact_method"):
        value = getattr(intent, key)
        if value is not None:
            draft_data[key] = value

    details = list(draft_data.get("additional_details") or [])
    for detail in intent.additional_details + ([latest_detail] if intent.intent == "provide_details" else []):
        normalized = detail.strip()
        if normalized and normalized.casefold() not in {item.casefold() for item in details}:
            details.append(normalized)
    draft_data["additional_details"] = details[-12:]
    draft_data["missing_fields"] = intent.missing_fields

    description = str(draft_data.get("description") or "").strip()
    title = str(draft_data.get("title") or "").strip()
    if not title and description:
        title = re.split(r"(?<=[.!?])\s+", description, maxsplit=1)[0][:150].strip()
        if len(title) < 5:
            title = "IT support request"
        draft_data["title"] = title

    try:
        draft = TicketDraftState.model_validate(draft_data)
    except ValueError:
        return _chat_result(
            conversation_id,
            "That description is too long for a ticket. Please shorten it and send the details again.",
        )

    combined_text = f"{title} {description}".lower()
    if draft.category_hint is None:
        inferred_category = None
        if any(word in combined_text for word in ("wifi", "wi-fi", "network", "vpn")):
            inferred_category = "Network"
        elif any(word in combined_text for word in ("password", "login", "log in", "account", "access denied")):
            inferred_category = "Access / Account"
        elif any(word in combined_text for word in ("printer", "laptop", "hardware", "device", "screen", "battery")):
            inferred_category = "Hardware"
        elif any(word in combined_text for word in ("software", "application", "app ", "email", "crash")):
            inferred_category = "Software / Application"
        if inferred_category:
            draft_data["category_hint"] = inferred_category
            draft = TicketDraftState.model_validate(draft_data)

    lower_description = description.lower()
    unknown_answer = any(
        phrase in lower_description
        for phrase in ("don't know", "do not know", "dont know", "not sure", "unknown", "no error")
    )
    missing = set(draft.missing_fields)
    if draft.category_hint == "Network":
        scope_answered = any(
            phrase in lower_description
            for phrase in ("only my", "only mine", "only this", "multiple", "other devices", "other users", "everyone", "whole team")
        )
        error_answered = "unable to connect" in lower_description or "error" in lower_description or unknown_answer
        if not scope_answered:
            missing.add("scope")
        if scope_answered and not error_answered:
            missing.discard("scope")
            missing.add("error_message")
        if error_answered:
            missing.discard("scope")
            missing.discard("error_message")
    elif draft.category_hint == "Hardware" and draft.affected_service is None and draft.clarification_count == 0:
        missing.add("affected_device_or_app")
    elif draft.category_hint in {"Software / Application", "Email / Collaboration"} and not draft.affected_service:
        missing.add("affected_device_or_app")
    elif draft.category_hint == "Access / Account" and draft.affected_service is None:
        missing.add("affected_device_or_app")

    draft_data["missing_fields"] = sorted(missing)
    draft = TicketDraftState.model_validate(draft_data)
    essential_missing = set(draft.missing_fields) & {
        "issue_details",
        "affected_device_or_app",
        "scope",
        "error_message",
    }
    required_details_missing = len(description) < 10 or len(title) < 5
    if required_details_missing or essential_missing:
        if len(description) > 5000:
            return _chat_result(
                conversation_id,
                "That description is too long for a ticket. Please shorten it and send the details again.",
            )
        question = (intent.clarifying_question or "").strip()
        if not question:
            if "scope" in essential_missing:
                question = "Is this happening only on your laptop, or are other devices or users also affected?"
            elif "error_message" in essential_missing:
                question = "Are you seeing an error message when you try to connect?"
            elif "affected_device_or_app" in essential_missing:
                if draft.category_hint == "Software / Application":
                    question = "Which application is affected, and when did the problem start?"
                elif draft.category_hint == "Hardware":
                    question = "Which hardware device is affected, and what exactly is happening?"
                elif draft.category_hint == "Access / Account":
                    question = "Which account or application are you unable to access?"
                else:
                    question = "Which device or application is affected?"
            else:
                question = "What issue are you experiencing? Tell me what happened on the affected device or service."
        normalized_question = re.sub(r"\W+", " ", question.casefold()).strip()
        asked = {
            re.sub(r"\W+", " ", item.casefold()).strip()
            for item in draft.asked_questions
        }
        if normalized_question not in asked and draft.clarification_count < 2:
            draft_data = draft.model_dump(mode="python")
            draft_data["asked_questions"] = [*draft.asked_questions, question][-2:]
            draft_data["clarification_count"] = draft.clarification_count + 1
            draft_data["ready_for_preview"] = False
            conversation.ticket_draft = TicketDraftState.model_validate(draft_data)
            return _chat_result(conversation_id, question)
        if required_details_missing:
            return _chat_result(
                conversation_id,
                "I still need a subject and a description of the issue before I can prepare the ticket.",
            )

    try:
        payload = CreateTicket.model_validate(
            {
                "title": draft.title,
                "description": description,
                "category_hint": draft.category_hint,
                "affected_service": draft.affected_service,
                "impact": draft.impact,
                "urgency": draft.urgency,
                "contact_method": draft.contact_method,
            }
        )
    except ValueError:
        return _chat_result(
            conversation_id,
            "I need a valid subject and at least 10 characters describing the issue before I can prepare the ticket.",
        )

    analysis = None
    if AI_ENABLED:
        try:
            analysis = analyze_ticket(
                payload.description,
                payload.title,
                payload.impact,
                payload.urgency,
            )
        except Exception:
            logger.exception("Chatbot preview analysis unavailable; continuing with manual review")

    preview = _chat_ticket_preview(payload, analysis)
    draft_data = draft.model_dump(mode="python")
    draft_data["ready_for_preview"] = True
    draft_data["missing_fields"] = []
    conversation.ticket_draft = TicketDraftState.model_validate(draft_data)
    return _chat_action_preview(
        conversation_id,
        conversation,
        {
            "type": "create_ticket",
            "payload": payload.model_dump(mode="json"),
        },
        preview,
        "I have prepared the ticket. Review the details and confirm to submit it for manager approval.",
    )


def _chat_dispatch(
    intent: ChatIntent,
    latest_message: str,
    conversation_id: str,
    conversation,
    db: Session,
    user: User,
) -> ChatResponse:
    role = user.role
    if intent.intent == "cancel_action":
        conversation.ticket_draft = None
        conversation.action_draft = None
        if conversation.pending_action:
            discard_action(conversation, conversation.pending_action["id"])
        return _chat_result(conversation_id, "The pending action was cancelled.")

    if intent.intent in {"create_ticket", "provide_details"}:
        if role != "employee":
            return _chat_result(conversation_id, "Only employees can create support tickets.")
        if intent.intent == "provide_details":
            if conversation.action_draft:
                action_draft = conversation.action_draft
                conversation.action_draft = None
                intent = ChatIntent.model_validate(
                    {
                        **action_draft,
                        "reason": intent.reason or latest_message,
                        "resolution_summary": intent.resolution_summary or latest_message,
                    }
                )
                return _chat_dispatch(intent, latest_message, conversation_id, conversation, db, user)
            if conversation.ticket_draft is None:
                return _chat_result(conversation_id, "Tell me what IT issue you need help with, and I can prepare a ticket.")
        return _chat_prepare_employee_ticket(intent, latest_message, conversation_id, conversation)

    if intent.intent == "help":
        if role == "employee":
            text = "I can help you prepare a ticket, show your tickets, check a ticket’s status, or look up one of your ticket details."
        elif role == "it_agent":
            text = "I can list or search tickets, show approved or pending work, open ticket details, and prepare assignment, priority, or status changes for confirmation."
        else:
            text = "I can show pending approvals, all tickets, ticket details, search results, and manager statistics, or prepare an approval/rejection for confirmation."
        return _chat_result(conversation_id, text)

    if intent.intent == "list_my_tickets":
        if role != "employee":
            return _chat_result(conversation_id, "For privacy, the personal ticket list is available to employee accounts.")
        tickets = _chat_ticket_list(db, user)
    elif intent.intent == "list_all_tickets":
        if role == "employee":
            tickets = _chat_ticket_list(db, user)
            text = "I can only show tickets submitted by your account. Here they are:"
            return _chat_result(conversation_id, text, [_chat_ticket_summary(ticket) for ticket in tickets])
        tickets = _chat_ticket_list(db, user)
    elif intent.intent == "list_approved_tickets":
        tickets = _chat_ticket_list(db, user, approval_status="Approved")
    elif intent.intent == "list_pending_approvals":
        tickets = _chat_ticket_list(db, user, approval_status="Pending")
    elif intent.intent == "list_resolved_tickets":
        tickets = _chat_ticket_list(db, user, ticket_status="Resolved")
    elif intent.intent == "search_tickets":
        query = intent.search_query or intent.ticket_code
        if not query:
            return _chat_result(conversation_id, "What ticket ID or subject should I search for?")
        tickets = _chat_ticket_list(db, user, search=query)
    elif intent.intent == "ticket_details":
        if not intent.ticket_code:
            return _chat_result(conversation_id, "Please include the ticket ID, such as IT-000123.")
        ticket = _chat_find_ticket(db, intent.ticket_code, user)
        if ticket is None:
            return _chat_result(conversation_id, f"I couldn’t find ticket {intent.ticket_code}.")
        return _chat_result(
            conversation_id,
            f"Here are the current details for {ticket.ticket_code}.",
            _chat_ticket_details(ticket, user),
        )
    elif intent.intent == "ticket_statistics":
        if role != "manager":
            return _chat_result(conversation_id, "Ticket statistics are available to managers.")
        stats = dashboard_stats(db=db, user=user)
        return _chat_result(
            conversation_id,
            f"There are {stats.total} tickets: {stats.approvals['Pending']} pending approval, "
            f"{stats.approvals['Approved']} approved, and {stats.approvals['Rejected']} rejected.",
            stats.model_dump(mode="json"),
        )
    elif intent.intent in {"approve_ticket", "reject_ticket"}:
        if role != "manager":
            return _chat_result(conversation_id, "Only a manager can approve or reject tickets.")
        if not intent.ticket_code:
            return _chat_result(conversation_id, "Please include the ticket ID you want to decide.")
        ticket = _chat_find_ticket(db, intent.ticket_code, user)
        if ticket is None:
            return _chat_result(conversation_id, f"I couldn’t find ticket {intent.ticket_code}.")
        if ticket.approval_status != "Pending":
            return _chat_result(conversation_id, f"{ticket.ticket_code} is {ticket.approval_status}, not pending approval.")
        if intent.intent == "reject_ticket" and not (intent.reason or "").strip():
            conversation.action_draft = {
                "intent": "reject_ticket",
                "ticket_code": ticket.ticket_code,
            }
            return _chat_result(conversation_id, f"Please provide a rejection reason for {ticket.ticket_code}.")
        decision = "approve" if intent.intent == "approve_ticket" else "reject"
        preview = {
            "type": f"{decision}_ticket",
            "ticket_code": ticket.ticket_code,
            "title": ticket.title,
            "reason": intent.reason if decision == "reject" else None,
            "expected_approval_status": ticket.approval_status,
        }
        return _chat_action_preview(
            conversation_id,
            conversation,
            {
                "type": "approval",
                "ticket_id": ticket.id,
                "decision": decision,
                "reason": intent.reason,
                "expected_approval_status": ticket.approval_status,
                "expected_status": ticket.status,
            },
            preview,
            f"Please review and confirm that you want to {decision} {ticket.ticket_code}.",
        )
    elif intent.intent == "update_ticket":
        if role != "it_agent":
            return _chat_result(conversation_id, "Only IT Support can assign or update ticket processing fields.")
        if not intent.ticket_code:
            return _chat_result(conversation_id, "Please include the ticket ID you want to update.")
        ticket = _chat_find_ticket(db, intent.ticket_code, user)
        if ticket is None:
            return _chat_result(conversation_id, f"I couldn’t find ticket {intent.ticket_code}.")
        if ticket.approval_status != "Approved":
            return _chat_result(
                conversation_id,
                f"{ticket.ticket_code} is {ticket.approval_status}. IT Support can process approved tickets only.",
            )
        changes = {
            key: getattr(intent, key)
            for key in ("status", "priority", "assigned_team", "assigned_to", "resolution_summary")
            if getattr(intent, key) is not None
        }
        if not changes:
            return _chat_result(conversation_id, "Tell me the status, priority, or assignment change you want to make.")
        if any(key in changes for key in ("priority", "assigned_team", "assigned_to")) and not (intent.reason or "").strip():
            conversation.action_draft = {
                "intent": "update_ticket",
                "ticket_code": ticket.ticket_code,
                **changes,
            }
            return _chat_result(conversation_id, f"Please provide a reason for the requested change to {ticket.ticket_code}.")
        if changes.get("status") == "Resolved" and not changes.get("resolution_summary"):
            conversation.action_draft = {
                "intent": "update_ticket",
                "ticket_code": ticket.ticket_code,
                **changes,
            }
            return _chat_result(conversation_id, f"Please provide a resolution summary for {ticket.ticket_code}.")
        target_status = changes.get("status")
        if target_status and target_status not in ALLOWED_TRANSITIONS.get(ticket.status, set()):
            return _chat_result(
                conversation_id,
                f"{ticket.ticket_code} cannot move from {ticket.status} to {target_status}. "
                f"Allowed next statuses: {', '.join(sorted(ALLOWED_TRANSITIONS.get(ticket.status, set()))) or 'none'}.",
            )
        changes["reason"] = intent.reason
        try:
            payload = TicketUpdate.model_validate(changes)
        except Exception as exc:
            logger.warning("Invalid chatbot support update: %s", exc)
            return _chat_result(conversation_id, "I need a valid assignment, priority, status, or resolution value to prepare this update.")
        preview = {
            "type": "update_ticket",
            "ticket_code": ticket.ticket_code,
            "title": ticket.title,
            "current_status": ticket.status,
            "current_priority": ticket.priority,
            "current_team": ticket.assigned_team,
            "current_assignee": ticket.assigned_to,
            "changes": payload.model_dump(exclude_unset=True, mode="json"),
            "expected_approval_status": ticket.approval_status,
        }
        return _chat_action_preview(
            conversation_id,
            conversation,
            {
                "type": "ticket_update",
                "ticket_id": ticket.id,
                "payload": payload.model_dump(exclude_unset=True, mode="json"),
                "expected_approval_status": ticket.approval_status,
                "expected_status": ticket.status,
            },
            preview,
            f"Review the requested change to {ticket.ticket_code}; it will not be applied until you confirm.",
        )
    else:
        return _chat_result(conversation_id, "I couldn’t match that to a supported RioDesk action. Ask for help to see what I can do.")

    summaries = [_chat_ticket_summary(ticket) for ticket in tickets]
    if not summaries:
        return _chat_result(conversation_id, "No matching tickets were found.", summaries)
    return _chat_result(conversation_id, f"Here are {len(summaries)} matching tickets.", summaries)


@app.post("/chat/message", response_model=ChatResponse)
async def chat_message(
    payload: ChatMessageRequest,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    if not AI_ENABLED:
        raise HTTPException(status_code=503, detail="RioDesk Assistant is disabled in the current AI configuration.")
    if payload.conversation_id:
        conversation_id = payload.conversation_id
        conversation = get_conversation(conversation_id, user.id)
        if conversation is None:
            raise HTTPException(status_code=404, detail="Chat conversation not found or expired.")
    else:
        conversation_id, conversation = new_conversation(user.id)

    if conversation.pending_action is not None:
        return _chat_result(
            conversation_id,
            "Confirm or cancel the action below before starting another request.",
            action_id=conversation.pending_action["id"],
            action_preview=conversation.pending_action["preview"],
        )

    add_history(conversation, "user", payload.message)
    try:
        history = conversation.messages[:-1]
        if user.role == "employee" and conversation.ticket_draft is not None:
            history = [
                *history,
                {
                    "role": "assistant",
                    "content": (
                        "Validated ticket draft state (JSON data; preserve existing facts): "
                        + conversation.ticket_draft.model_dump_json()
                    ),
                },
            ]
        intent = await run_in_threadpool(
            interpret_message,
            payload.message,
            history,
            user.role,
        )
    except Exception as exc:
        logger.exception("RioDesk Assistant could not reach or validate its configured Ollama model")
        raise HTTPException(
            status_code=503,
            detail="RioDesk Assistant is temporarily unavailable. Check the configured Ollama model and try again.",
        ) from exc

    if (
        user.role == "employee"
        and conversation.ticket_draft is not None
        and intent.intent == "create_ticket"
    ):
        intent = ChatIntent.model_validate(
            {**intent.model_dump(mode="python"), "intent": "provide_details"}
        )

    if conversation.action_draft and intent.intent == "provide_details":
        action_draft = conversation.action_draft
        conversation.action_draft = None
        intent = ChatIntent.model_validate(
            {
                **action_draft,
                "reason": intent.reason
                or (
                    payload.message
                    if action_draft["intent"] == "reject_ticket"
                    or any(key in action_draft for key in ("priority", "assigned_team", "assigned_to"))
                    else None
                ),
                "resolution_summary": intent.resolution_summary
                or (payload.message if action_draft["intent"] == "update_ticket" and action_draft.get("status") == "Resolved" else None),
            }
        )

    try:
        response = _chat_dispatch(
            intent,
            payload.message,
            conversation_id,
            conversation,
            db,
            user,
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("RioDesk Assistant request failed for user_id=%s", user.id)
        raise HTTPException(status_code=500, detail="The assistant could not complete that request. Please try again.") from exc

    add_history(conversation, "assistant", response.message)
    return response


@app.post("/chat/edit", response_model=ChatResponse)
async def chat_edit_ticket(
    payload: ChatTicketEditRequest,
    user: User = Depends(current_user),
):
    if user.role != "employee":
        raise HTTPException(status_code=403, detail="Only employees can edit ticket submissions.")
    conversation = get_conversation(payload.conversation_id, user.id)
    if conversation is None:
        raise HTTPException(status_code=404, detail="Chat conversation not found or expired.")
    action = conversation.pending_action
    if action is None or action["id"] != payload.action_id or action["type"] != "create_ticket":
        raise HTTPException(status_code=404, detail="This ticket preview is no longer available.")
    if action["confirming"]:
        raise HTTPException(status_code=409, detail="This ticket is already being submitted.")

    ticket_payload = payload.ticket.model_dump(mode="json")
    analysis = None
    if AI_ENABLED:
        try:
            analysis = await run_in_threadpool(
                analyze_ticket,
                payload.ticket.description,
                payload.ticket.title,
                payload.ticket.impact,
                payload.ticket.urgency,
            )
        except Exception:
            logger.exception("Chatbot edit preview analysis unavailable; continuing with manual review")

    preview = _chat_ticket_preview(payload.ticket, analysis)
    if not revise_action(
        conversation,
        payload.action_id,
        {"payload": ticket_payload, "preview": preview},
    ):
        raise HTTPException(status_code=409, detail="This ticket preview is already being processed.")

    draft_data = (conversation.ticket_draft or TicketDraftState()).model_dump(mode="python")
    draft_data.update(ticket_payload)
    draft_data["missing_fields"] = []
    draft_data["ready_for_preview"] = True
    conversation.ticket_draft = TicketDraftState.model_validate(draft_data)
    message = "Ticket details updated. Review the revised preview before submission."
    add_history(conversation, "assistant", message)
    return _chat_result(
        payload.conversation_id,
        message,
        action_id=payload.action_id,
        action_preview=preview,
    )


@app.post("/chat/confirm", response_model=ChatResponse)
async def chat_confirm(
    payload: ChatConfirmRequest,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    conversation = get_conversation(payload.conversation_id, user.id)
    if conversation is None:
        raise HTTPException(status_code=404, detail="Chat conversation not found or expired.")
    action = conversation.pending_action
    if action is None or action["id"] != payload.action_id:
        raise HTTPException(status_code=404, detail="This action is no longer waiting for confirmation.")

    if not payload.confirm:
        if not discard_action(conversation, payload.action_id):
            raise HTTPException(status_code=409, detail="This action is already being confirmed.")
        if action["type"] == "create_ticket":
            conversation.ticket_draft = None
        message = "The action was cancelled; no ticket changes were made."
        add_history(conversation, "assistant", message)
        return _chat_result(payload.conversation_id, message)

    claimed_action = claim_action(conversation, payload.action_id)
    if claimed_action is None:
        raise HTTPException(status_code=409, detail="This action is already being confirmed or is no longer available.")

    try:
        action_type = claimed_action["type"]
        if action_type == "create_ticket":
            if user.role != "employee":
                raise HTTPException(status_code=403, detail="Only employees can create tickets.")
            background_tasks = BackgroundTasks()
            created = create_ticket(
                CreateTicket.model_validate(claimed_action["payload"]),
                background_tasks,
                db,
                user,
            )
            await background_tasks()
            result = ticket_to_out(db.get(Ticket, created.id))
            response_data = {
                "ticket_code": result.ticket_code,
                "title": result.title,
                "approval_status": result.approval_status,
                "status": result.status,
                "category": result.category,
                "priority": result.priority,
                "ai_summary": result.ai_summary,
            }
            conversation.ticket_draft = None
            message = (
                "Your ticket has been submitted successfully!\n"
                f"Ticket ID: {result.ticket_code}\n"
                f"Approval Status: {result.approval_status}\n"
                "Your request has been forwarded for manager approval."
            )
        elif action_type == "approval":
            if user.role != "manager":
                raise HTTPException(status_code=403, detail="Only a manager can approve or reject tickets.")
            ticket = db.get(Ticket, claimed_action["ticket_id"])
            if ticket is None:
                raise HTTPException(status_code=404, detail="Ticket not found.")
            if (
                ticket.approval_status != claimed_action["expected_approval_status"]
                or ticket.status != claimed_action["expected_status"]
            ):
                raise HTTPException(status_code=409, detail="The ticket changed after the preview. Review it again before deciding.")
            updated = decide_ticket_approval(
                ticket.id,
                TicketApproval(
                    decision=claimed_action["decision"],
                    reason=claimed_action["reason"],
                ),
                db,
                user,
            )
            response_data = {
                "ticket_code": updated.ticket_code,
                "title": updated.title,
                "approval_status": updated.approval_status,
                "status": updated.status,
                "rejection_reason": updated.rejection_reason,
            }
            outcome = "approved" if claimed_action["decision"] == "approve" else "rejected"
            message = f"{updated.ticket_code} was {outcome}."
        elif action_type == "ticket_update":
            if user.role != "it_agent":
                raise HTTPException(status_code=403, detail="Only IT Support can process tickets.")
            ticket = db.get(Ticket, claimed_action["ticket_id"])
            if ticket is None:
                raise HTTPException(status_code=404, detail="Ticket not found.")
            if (
                ticket.approval_status != "Approved"
                or ticket.approval_status != claimed_action["expected_approval_status"]
                or ticket.status != claimed_action["expected_status"]
            ):
                raise HTTPException(
                    status_code=409,
                    detail="The ticket is no longer in the approved state shown in the preview. Review it again.",
                )
            updated = update_ticket(
                ticket.id,
                TicketUpdate.model_validate(claimed_action["payload"]),
                db,
                user,
            )
            response_data = {
                "ticket_code": updated.ticket_code,
                "title": updated.title,
                "approval_status": updated.approval_status,
                "status": updated.status,
                "priority": updated.priority,
                "assigned_team": updated.assigned_team,
                "assigned_to": updated.assigned_to,
            }
            message = f"The approved ticket {updated.ticket_code} was updated."
        else:
            raise HTTPException(status_code=400, detail="Unsupported pending action.")
    except HTTPException as exc:
        finish_action(conversation, payload.action_id, succeeded=exc.status_code in {403, 404, 409, 422})
        raise
    except Exception as exc:
        finish_action(conversation, payload.action_id, succeeded=False)
        logger.exception("RioDesk Assistant confirmation failed for user_id=%s", user.id)
        raise HTTPException(status_code=500, detail="The confirmed action could not be completed. Please try again.") from exc

    finish_action(conversation, payload.action_id, succeeded=True)
    add_history(conversation, "assistant", message)
    return _chat_result(payload.conversation_id, message, response_data)
