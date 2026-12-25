# RioDesk Functional Documentation

## 1. Project overview

RioDesk is a local IT support portal branded for Mouri Tech. Employees submit support tickets and track their status, IT support agents work approved requests, and managers review every request before IT work can begin. The application records ticket data and workflow events in SQLite. Optional AI analysis provides triage recommendations but does not approve or resolve a ticket.

## 2. Business problem and objectives

Support requests need a consistent intake, a visible approval decision, and a traceable path from submission to resolution. RioDesk provides:

- A structured employee request form instead of unstructured intake.
- Shared visibility for managers and IT support, with manager approval gating IT actions.
- A common ticket register and status history.
- Local AI-assisted categorization and summaries, with manual fallback.
- Database-backed operational counts for managers.

## 3. Scope

### Implemented

- Employee login, ticket submission, own-ticket list, status and approval visibility, rejection reason visibility, public clarification, and resolution confirmation or reopen request.
- All authenticated roles can open their own profile to view the name, email, and role returned for the current user.
- IT support queue, ticket filters, assignment, category and priority overrides, status changes, resolution summary, public replies, internal notes, and history for approved tickets.
- Manager dashboard, separate Pending Approvals and All Tickets routes, approval/rejection, workload statistics, charts, filtering, ticket details, and CSV export.
- CSV export from Employee My Tickets, IT All Tickets/Approved Tickets, and Manager All Tickets. FastAPI scopes results by authenticated role and applies the same filters as ticket retrieval.
- Local Ollama analysis, with structured output and a safe manual-review fallback.
- RioDesk Assistant on authenticated Employee, IT Support, and Manager pages. It uses the configured Ollama model to understand requests, then provides role-scoped ticket lists/details and action previews. Ticket creation, manager decisions, and IT assignment/priority/status changes require confirmation before existing ticket handlers execute.
- Role-based authorization enforced by FastAPI as well as by the frontend.

### Not implemented

- Email, SMS, or push delivery; notifications are displayed in the application only.
- External identity provider/SSO or employee-directory synchronization.
- File attachments or attachment scanning.
- A team-administration interface, business-hours/holiday calendar, or separate administrator/auditor roles.
- Production monitoring, backup/recovery tooling, or a business-calendar SLA engine.
- Persistent chatbot conversations or a notification center. Chat history and pending confirmations are short-lived, in-memory state for the current backend process.

## 4. User roles and responsibilities

| Role | Responsibilities and permitted work |
|---|---|
| Employee | Create tickets, view their own tickets, add public clarifications, confirm a resolution, or request reopening. |
| IT Support Agent (`it_agent`) | View the shared queue. Assign, edit, comment on, and process tickets only after manager approval. May create public replies and internal notes. |
| Manager | View all tickets and statistics; approve or reject pending tickets. A rejection requires a reason. Managers do not perform IT assignment or resolution actions. |

There is no separate administrator, auditor, or team-lead role in the application.

## 5. Workflows

### Ticket submission and approval

1. An employee submits a title and description plus optional category hint, affected service, impact, urgency, and preferred contact method.
2. FastAPI saves the ticket with `approval_status = Pending` and `status = Pending Manager Approval` before starting AI analysis.
3. Managers and IT support can view the ticket. IT support cannot act on it while pending.
4. The manager approves it, making it `Approved` and `Open`, or rejects it with a reason, making it `Rejected`.
5. IT support can process only approved tickets. Employees can see the rejection reason on their ticket.

```mermaid
flowchart LR
    E[Employee raises ticket] --> S[Ticket saved as Pending Manager Approval]
    S --> A[AI analysis runs when enabled]
    S --> M[Manager can review]
    S --> I[IT Support can view, but cannot process]
    M --> D{Manager decision}
    D -->|Approve| O[Approval Approved; status Open]
    D -->|Reject with reason| R[Approval Rejected; status Rejected]
    O --> P[IT Support assigns and processes]
    P --> Z[Ticket resolved]
    R --> V[Employee sees rejection reason]
```

### IT Support workflow

1. An IT agent opens the support queue and may filter it by status, priority, category, team, assignee, dates, SLA state, or search term.
2. The agent can inspect descriptions, AI suggestions, approval state, and activity.
3. Only tickets whose approval state is `Approved` expose support actions. Category, priority, team, and assignee changes require a reason when changed.
4. The agent records status changes and, when resolving a ticket, provides a resolution summary.
5. Replies may be public or internal. Internal notes are not shown to employees or managers.

### Manager workflow

1. The Manager Dashboard loads database-backed statistics, the ticket register, and pending approvals.
2. **Pending Approvals** lists tickets filtered by `approval_status=Pending`, with the requester, issue, AI suggestions, and decision controls.
3. Approve opens the ticket for IT support. Reject requires a reason and prevents IT processing.
4. **All Tickets** retrieves the unfiltered ticket list, including pending, approved, and rejected tickets.
5. Managers can review the filtered ticket register, charts, SLA metrics, and export the current register as CSV.

## 6. AI ticket analysis

When `AI_ENABLED=true`, the backend schedules analysis after it saves the ticket. LangChain calls the locally configured Ollama model (default `qwen2.5:3b`) for a structured category, suggested priority, concise summary, confidence, rationale, clarification question, and risk flags.

- The output is validated against the Pydantic `TicketAnalysis` schema.
- Impact and urgency determine the ticket's actual priority using deterministic policy. The model's priority remains a suggestion.
- The suggested category is recorded and a configured category-to-team mapping is used when appropriate.
- Low confidence, a security/unknown category, risk flags, requested clarification, non-single-user impact, or missing routing leads to a human-review team.
- AI output never bypasses manager approval.
- If AI is disabled, unavailable, malformed, or cannot be persisted, the saved ticket remains pending approval and is available for manual review.

## 6.1 RioDesk Assistant

The floating RioDesk Assistant is available while an authenticated user is in any portal. It uses the configured local Ollama model to classify messages and extract ticket details into a fixed, validated intent. Employee ticket drafts keep structured subject, description, category hint, affected service, impact, urgency, additional details, missing fields, and already-asked questions on the server. The assistant preserves existing facts, asks a focused follow-up only when essential information is unclear, and does not block a clear issue for optional troubleshooting details. Once ready, it shows an editable preview; edits are revalidated and stored against the same user-owned pending action. Confirm submits once through the existing ticket handler, and Cancel removes the draft without creating a record. The priority shown in the preview follows deterministic impact/urgency policy; AI priority remains a suggestion. The LLM cannot connect to SQLite, issue SQL, choose an identity, or directly change a record. If `AI_ENABLED=false` or Ollama is unavailable, the chatbot shows a friendly unavailable error; ticketing outside the chatbot continues to use its existing fallback behavior.

| Role | Supported assistant work |
|---|---|
| Employee | Conversationally create and edit a ticket draft, view own tickets by approval/status, search own tickets, and view own ticket details/status. A new ticket is only submitted after confirmation and enters the existing Pending Manager Approval workflow. |
| IT Support | List/search all visible tickets, filter to approved or pending work, view ticket details, and prepare assignment, priority, or status changes for approved tickets. The existing backend update rules still validate assignees, transition rules, resolution summaries, and change reasons. |
| Manager | List/search tickets, view pending approvals and details, view statistics, and prepare approval/rejection. Rejection requires a reason and explicit confirmation. The existing manager approval handler performs the decision. |

Each conversation and pending action is tied to the authenticated user. Ticket confirmation uses an opaque action ID; edits are accepted only for an employee's own pending ticket action and validated using the existing `CreateTicket` schema before replacing its server-side payload. Ticket approval/status snapshots are rechecked when a confirmation arrives, and stale actions are rejected. Repeated confirmation cannot submit the same pending action twice. Conversation state has a one-hour in-memory lifetime and is not retained across backend restarts.

## 7. Ticket status and approval

Approval is stored separately from workflow status:

- Approval values: `Pending`, `Approved`, `Rejected`.
- New-ticket workflow status: `Pending Manager Approval`.
- Approve: workflow status becomes `Open`.
- Reject: workflow status becomes `Rejected`; a reason is saved.

Other supported workflow statuses are `New`, `Human Review`, `Open`, `Assigned`, `In Progress`, `On Hold`, `Resolved`, `Reopened`, `Closed`, and `Cancelled`. FastAPI validates transitions; for example, `In Progress` can move to `On Hold`, `Resolved`, or `Open`, while `Resolved` can move to `Closed` or `Reopened`. Pending approval and rejected tickets have no IT workflow transitions.

## 8. Role-based permissions

| Capability | Employee | IT Support | Manager |
|---|---:|---:|---:|
| Submit a ticket | Yes | No | No |
| View tickets | Own tickets | All tickets | All tickets |
| Approve or reject | No | No | Pending tickets only |
| Assign or change support fields | No | Approved tickets only | No |
| Change workflow status | Close/reopen own resolved ticket only | Approved tickets, valid transitions | No |
| Add ticket comment | Public, own eligible tickets | Approved tickets; public or internal | No |
| View internal notes | No | Yes | No |
| View manager statistics | No | No | Yes |

The API returns authorization errors for disallowed actions; hiding frontend controls is not the only enforcement.

## 9. Dashboards and notifications

- **Employee Portal (`/`)**: ticket form, submission confirmation, and up to five recent tickets.
- **My Tickets (`/my-tickets`)**: all of the employee's tickets, approval state, status, and details.
- **IT Support Dashboard (`/it`)**: ticket queue, filters, counts, ticket details, AI suggestions, and assignment/processing controls for approved tickets.
- **All Tickets (`/it/tickets`)**: IT-visible ticket register across pending, approved, and rejected approvals.
- **Approved Tickets (`/it/approved-tickets`)**: approved-only register where IT can open ticket details and use existing processing actions.
- **Manager Dashboard (`/manager`)**: approval queue, ticket filters/register, counts, charts, SLA metrics, details, and filtered CSV export.
- **Pending Approvals (`/manager/pending-approvals`)** and **All Tickets (`/manager/tickets`)**: dedicated manager views.

`BrandedNotice` provides in-app success, information, warning, and error messages. No outbound notification provider is configured.
`RioDeskAssistant` is a floating, responsive chat panel in the protected layout. It includes a welcome message, local conversation transcript, ticket result cards, action previews with Confirm/Cancel, a loading state, and visible API/model errors.

## 10. Business rules

- A ticket is committed before optional AI analysis is scheduled.
- All new tickets require manager approval, including tickets whose AI analysis is unavailable.
- Rejection requires a nonblank reason; only a manager can decide approval.
- IT assignment, comments, and processing require `approval_status = Approved`.
- Chatbot writes require an explicit confirmation; manager decisions and IT updates are delegated to the same backend handlers as the regular UI.
- Chatbot identity and data scope always come from the authenticated session. Employee chatbot reads are ownership-scoped; IT cannot approve/reject or process pending/rejected tickets; managers cannot perform IT processing through chat.
- Employees can only access their own ticket details and can only close or request reopening of eligible tickets.
- CSV exports apply the same ownership and role permissions as ticket lists: employees receive only their own tickets, IT support can export tickets it is authorized to view, and managers can export all tickets. Optional API filters also apply to the exported records.
- Category, priority, team, and assignee changes require a reason when changed.
- An assigned agent must be active and belong to the selected team, unless configured as a team-wide agent.
- A resolution summary of at least 10 characters is required when moving a ticket to `Resolved`.
- Existing tickets receive `Approved` as the default when the additive approval-schema update adds the field.
- SLA targets are configuration-driven and empty by default. Without targets, SLA state is `Not Started`.

## 11. Error and exception scenarios

- Invalid request data returns FastAPI/Pydantic validation errors (HTTP 422).
- Missing/expired authentication returns HTTP 401; forbidden roles/actions return HTTP 403.
- A missing ticket returns HTTP 404. A decision on a ticket no longer pending returns HTTP 409.
- Failed AI analysis is logged and handled as manual review; the ticket is retained.
- Frontend pages show loading, error, and empty states for ticket lists and queues.
- Unhandled server or database errors use FastAPI's standard error handling; no separate notification delivery exists.

## 12. Functional requirements

| ID | Requirement |
|---|---|
| FR-01 | Authenticate configured users and identify the employee, IT agent, or manager role. |
| FR-02 | Allow an employee to submit a validated support request and view their own tickets. |
| FR-03 | Persist tickets before optional analysis and expose AI suggestions as recommendations. |
| FR-04 | Let managers list all tickets and filter pending approvals by approval state. |
| FR-05 | Let managers approve a pending ticket or reject it with a reason. |
| FR-06 | Prevent IT support actions on pending and rejected tickets in the API. |
| FR-07 | Let IT support update approved tickets with valid transitions and audit reasons. |
| FR-08 | Record ticket events and enforce public/internal visibility rules. |
| FR-09 | Calculate manager counts and SLA metrics from database records and configured targets. |
| FR-10 | Provide responsive role-aware pages with visible loading, error, and empty states. |
| FR-11 | Export ticket records as CSV with server-enforced role scoping and ticket-list filters. |

## 13. Use cases

| Use case | Actor | Result |
|---|---|---|
| Submit an issue | Employee | Ticket is saved pending approval; AI analysis may complete asynchronously. |
| Review a request | Manager | Manager sees the description and AI suggestions before deciding. |
| Approve a request | Manager | Approval metadata is saved and workflow status becomes Open. |
| Reject a request | Manager | Reason is saved and made visible to the employee; IT processing remains blocked. |
| Resolve approved work | IT Support | Assignment, valid status updates, resolution summary, and history are recorded. |
| Review workload | Manager | Filterable statistics, charts, and ticket register reflect database records. |
| Export tickets | Employee, IT Support, Manager | Download a CSV of records authorized for the current role and selected view. |

## 14. Acceptance criteria

- An employee can submit a valid ticket and see it in their own ticket list.
- A new ticket is saved with pending approval even if Ollama is unavailable.
- Manager views include all approval states; Pending Approvals includes only pending approvals.
- Approval opens the ticket; rejection requires and exposes a reason.
- IT cannot assign, comment on, or process a pending/rejected ticket and can process an approved ticket.
- Invalid status transitions, missing change reasons, and insufficient resolution summaries are rejected.
- Dashboard statistics are derived from stored tickets and configured SLA targets.
- CSV downloads contain the documented ticket fields, respect role and filter rules, and do not expose other employees' records to an employee.
- Notifications are in-app; documentation does not imply email delivery.

## 15. Role-based navigation

The protected React layout provides a shared role-aware sidebar. Employee navigation includes Dashboard, Raise a Ticket, My Tickets, Resolved Tickets, and Knowledge Base. IT Support navigation includes Dashboard, All Tickets, Approved Tickets, My Assigned Tickets, In Progress, Resolved Tickets, and Performance Reports. Manager navigation includes Dashboard, Pending Approvals, All Tickets, Team Overview, Reports & Analytics, SLA Monitoring, and Approval History. Notifications and Profile are shared bottom-navigation destinations for every role.

The expanded sidebar shows the Mouri Tech logo, RioDesk name, workspace labels, user name and role, notifications, profile, logout, and the bottom collapse control. The compact sidebar preserves icon navigation and tooltips. On mobile it becomes a slide-in sidebar with an overlay and closes after navigation. Route guards enforce role access in the frontend and every restricted backend API still enforces its own authorization.
