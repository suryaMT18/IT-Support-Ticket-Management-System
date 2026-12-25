from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


Category = Literal[
    "Hardware",
    "Software / Application",
    "Network",
    "Access / Account",
    "Email / Collaboration",
    "Security",
    "Other / Unknown",
]
Priority = Literal["Critical", "High", "Medium", "Low"]
Impact = Literal["Single user", "Multiple users", "Team", "Department", "Business-wide"]
Urgency = Literal["Critical", "High", "Medium", "Low"]
Status = Literal[
    "Pending Manager Approval",
    "New",
    "Human Review",
    "Open",
    "Assigned",
    "In Progress",
    "On Hold",
    "Resolved",
    "Reopened",
    "Closed",
    "Cancelled",
    "Rejected",
]


class UserOut(BaseModel):
    id: int
    name: str
    email: EmailStr
    role: str
    team: str | None

    model_config = ConfigDict(from_attributes=True)


class UTCModel(BaseModel):
    @field_validator("*", mode="after")
    @classmethod
    def normalize_datetime(cls, value):
        if isinstance(value, datetime):
            if value.tzinfo is None:
                return value.replace(tzinfo=timezone.utc)
            return value.astimezone(timezone.utc)
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class CreateTicket(BaseModel):
    title: str = Field(min_length=5, max_length=150)
    description: str = Field(min_length=10, max_length=5000)
    category_hint: Category | None = None
    affected_service: str | None = Field(default=None, max_length=160)
    impact: Impact = "Single user"
    urgency: Urgency = "Medium"
    contact_method: Literal["Email", "Phone", "Chat"] = "Email"

    @field_validator("title", "description")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("This field cannot be blank.")
        return cleaned


class TicketUpdate(BaseModel):
    category: Category | None = None
    priority: Priority | None = None
    impact: Impact | None = None
    urgency: Urgency | None = None
    assigned_team: str | None = Field(default=None, min_length=2, max_length=120)
    assigned_to: EmailStr | None = None
    status: Status | None = None
    resolution_summary: str | None = Field(default=None, min_length=10, max_length=2000)
    reason: str | None = Field(default=None, max_length=500)


class TicketApproval(BaseModel):
    decision: Literal["approve", "reject"]
    reason: str | None = Field(default=None, max_length=500)

    @field_validator("reason")
    @classmethod
    def strip_reason(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None


class AddComment(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    visibility: Literal["public", "internal"] = "public"

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A comment cannot be blank.")
        return cleaned


class EventOut(UTCModel):
    id: int
    actor_name: str
    action: str
    details: str
    visibility: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TicketOut(UTCModel):
    id: int
    ticket_code: str
    employee_name: str
    employee_email: EmailStr
    title: str
    description: str
    affected_service: str | None
    contact_method: str
    impact: str
    urgency: str
    category: str | None
    priority: str
    suggested_category: str | None
    suggested_priority: str | None
    ai_summary: str | None
    ai_confidence: float | None
    ai_rationale: str | None
    ai_risk_flags: list[str]
    ai_clarification_question: str | None
    ai_status: str
    ai_model: str | None
    assigned_team: str
    assigned_to: str | None
    status: str
    approval_status: str
    approved_by: int | None
    approved_at: datetime | None
    rejection_reason: str | None
    resolution_summary: str | None
    first_response_at: datetime | None
    resolved_at: datetime | None
    sla_response_due_at: datetime | None
    sla_resolution_due_at: datetime | None
    response_sla_state: str
    resolution_sla_state: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TicketDetail(TicketOut):
    history: list[EventOut]


class TicketCommentOut(UTCModel):
    id: int
    actor_name: str
    action: str
    details: str
    visibility: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DashboardStats(UTCModel):
    total: int
    statuses: dict[str, int]
    priorities: dict[str, int]
    approvals: dict[str, int]
    categories: dict[str, int]
    teams: dict[str, int]
    response_sla_breached: int
    resolution_sla_breached: int
    response_sla_at_risk: int
    resolution_sla_at_risk: int
    sla_obligations: int
    sla_breached_total: int
    sla_breach_percentage: float
    generated_at: datetime


class ChatMessageRequest(BaseModel):
    conversation_id: str | None = Field(default=None, min_length=1, max_length=64)
    message: str = Field(min_length=1, max_length=2000)

    @field_validator("message")
    @classmethod
    def strip_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A message cannot be blank.")
        return cleaned


class ChatConfirmRequest(BaseModel):
    conversation_id: str = Field(min_length=1, max_length=64)
    action_id: str = Field(min_length=1, max_length=64)
    confirm: bool


class ChatTicketEditRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    conversation_id: str = Field(min_length=1, max_length=64)
    action_id: str = Field(min_length=1, max_length=64)
    ticket: CreateTicket


class ChatResponse(BaseModel):
    conversation_id: str
    message: str
    data: Any | None = None
    action_id: str | None = None
    action_preview: dict[str, Any] | None = None
