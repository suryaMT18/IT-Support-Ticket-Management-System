from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(30), nullable=False)
    team: Mapped[str | None] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class Ticket(Base):
    __tablename__ = "tickets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    ticket_code: Mapped[str | None] = mapped_column(String(24), unique=True, index=True)
    requester_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    employee_name: Mapped[str] = mapped_column(String(120), nullable=False)
    employee_email: Mapped[str] = mapped_column(String(254), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    affected_service: Mapped[str | None] = mapped_column(String(160))
    contact_method: Mapped[str] = mapped_column(String(40), default="Email", nullable=False)
    impact: Mapped[str] = mapped_column(String(30), default="Single user", nullable=False)
    urgency: Mapped[str] = mapped_column(String(20), default="Medium", nullable=False)
    category: Mapped[str | None] = mapped_column(String(60))
    priority: Mapped[str] = mapped_column(String(20), default="Medium", nullable=False)
    suggested_category: Mapped[str | None] = mapped_column(String(60))
    suggested_priority: Mapped[str | None] = mapped_column(String(20))
    ai_summary: Mapped[str | None] = mapped_column(String(300))
    ai_confidence: Mapped[float | None]
    ai_rationale: Mapped[str | None] = mapped_column(String(500))
    ai_risk_flags: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    ai_clarification_question: Mapped[str | None] = mapped_column(String(500))
    ai_status: Mapped[str] = mapped_column(String(20), default="Pending", nullable=False)
    ai_model: Mapped[str | None] = mapped_column(String(100))
    assigned_team: Mapped[str] = mapped_column(
        String(120), default="General IT / Human Review", nullable=False, index=True
    )
    assigned_to: Mapped[str | None] = mapped_column(String(254))
    status: Mapped[str] = mapped_column(String(30), default="New", nullable=False, index=True)
    approval_status: Mapped[str] = mapped_column(String(20), default="Approved", nullable=False, index=True)
    approved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime)
    rejection_reason: Mapped[str | None] = mapped_column(Text)
    resolution_summary: Mapped[str | None] = mapped_column(Text)
    first_response_at: Mapped[datetime | None] = mapped_column(DateTime)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime)
    sla_response_due_at: Mapped[datetime | None] = mapped_column(DateTime)
    sla_resolution_due_at: Mapped[datetime | None] = mapped_column(DateTime)
    sla_paused_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=utc_now, onupdate=utc_now, nullable=False
    )

    requester: Mapped[User] = relationship(foreign_keys=[requester_id])
    events: Mapped[list["TicketEvent"]] = relationship(
        back_populates="ticket", order_by="TicketEvent.created_at"
    )


class TicketEvent(Base):
    __tablename__ = "ticket_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey("tickets.id"), nullable=False, index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(120), nullable=False)
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    details: Mapped[str] = mapped_column(Text, default="", nullable=False)
    visibility: Mapped[str] = mapped_column(String(20), default="public", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)

    ticket: Mapped[Ticket] = relationship(back_populates="events")
