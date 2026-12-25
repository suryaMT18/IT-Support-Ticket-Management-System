# RioDesk System Architecture

## 1. High-level architecture

RioDesk is a single local web application. The React/Vite frontend communicates with one FastAPI process. FastAPI validates input, verifies the signed bearer token and role, invokes ticket services, and reads/writes the SQLite database through SQLAlchemy. Ticket creation can trigger local AI analysis through LangChain and Ollama.

```mermaid
flowchart LR
    E[Employee] --> FE[React Frontend]
    M[Manager] --> FE
    IT[IT Support] --> FE
    FE --> API[FastAPI Backend]
    API --> AUTH[Authentication and Authorization]
    AUTH --> LOGIC[Ticket Routes and Business Logic]
    LOGIC --> DB[(SQLite via SQLAlchemy)]
    LOGIC --> AIS[AI Service]
    LOGIC --> CHAT[Controlled Chat Functions]
    CHAT --> PARSER[LangChain structured intent parser]
    PARSER --> OLLAMA[Local Ollama qwen2.5:3b]
    OLLAMA --> PARSER
    CHAT --> LOGIC
    AIS --> LC[LangChain ChatOllama]
    LC --> OL[Local Ollama qwen2.5:3b]
    OL --> LC
    LC --> AIS
    AIS --> LOGIC
    DB --> LOGIC
    LOGIC --> API
    API --> FE
```

## 2. Frontend architecture

`main.jsx` composes React Strict Mode, BrowserRouter, AuthProvider, and App. `App.jsx` declares login, protected, and role-guarded routes. The shared protected layout contains the role-aware collapsible sidebar and page outlet.

```mermaid
flowchart TD
    MAIN[main.jsx] --> ROUTER[BrowserRouter]
    MAIN --> AUTHCTX[AuthProvider]
    ROUTER --> APP[App.jsx routes]
    AUTHCTX --> APP
    APP --> PROTECTED[ProtectedLayout]
    PROTECTED --> NAV[Navbar]
    PROTECTED --> PAGES[Page outlet]
    PAGES --> EMP[EmployeePortal and MyTickets]
    EMP --> FORM[TicketForm]
    EMP --> TABLE[TicketTable]
    PAGES --> IT[ITDashboard]
    PAGES --> ITLIST[ITTicketList routes]
    PAGES --> MGR[ManagerDashboard]
    PAGES --> PENDING[ManagerPendingApprovals]
    PAGES --> ALL[ManagerTickets]
    PAGES --> PROFILE[ProfilePage]
    PROTECTED --> CHATUI[RioDeskAssistant]
    IT --> DETAILS[TicketDetails]
    ITLIST --> TABLE
    ITLIST --> DETAILS
    MGR --> QUEUE[ApprovalQueue]
    MGR --> STATS[StatCard and DistributionChart]
    PENDING --> QUEUE
    ALL --> TABLE
    IT --> TABLE
    MGR --> TABLE
    PAGES --> HEAD[BrandPageHeader and BrandedNotice]
    PAGES --> EXPORT[ExportTicketsButton]
    EMP --> EXPORT
    ITLIST --> EXPORT
    ALL --> EXPORT
    EMP --> AXIOS[services/api.js]
    IT --> AXIOS
    MGR --> AXIOS
    PENDING --> AXIOS
    ALL --> AXIOS
```

Axios attaches `it-support-token` from localStorage to requests. On 401 it clears the token and emits an unauthorized event consumed by AuthProvider. `VITE_API_URL` can override the default local FastAPI URL.

The shared `Navbar.jsx` component receives the authenticated role and renders separate role navigation configurations. It owns the desktop collapse state supplied by `ProtectedLayout` and a mobile slide-in menu state. Desktop content margins are selected from the same collapsed state, while mobile uses an overlay and closes after navigation. Notifications and profile/logout remain in the bottom sidebar section, and the bottom collapse control is kept separate from workspace navigation.

`RioDeskAssistant.jsx` lives in the authenticated protected layout, so it is available to all three roles without changing individual route components. It sends messages to the protected chat API, renders structured ticket data and action previews, and sends only the returned conversation/action identifiers when the user confirms or cancels.

## 3. Backend architecture

`main.py` contains the FastAPI application, lifespan startup, CORS, token/role dependencies, ticket endpoints, approval decisions, comments, and manager statistics. It delegates database access to `database.py`, data validation/serialization to `schemas.py`, authentication helpers to `security.py`, and ticket rules/AI persistence/SLA/event functions to `ticket_service.py`.

The chat endpoints use `chatbot_service.py` for LangChain/Ollama structured intent parsing and short-lived conversation/action state. Its closed schema is an intent parser, not an executor. FastAPI's authenticated current user and controlled Python dispatch select existing ticket filters/details, manager stats, ticket creation, approval, and update handlers. The model has no database session or arbitrary SQL capability. Each write preview stores its payload and expected state in server memory, keyed by the authenticated user and conversation; confirmation rechecks the current ticket state and calls the existing handler.

Startup creates mapped tables and applies an additive ticket-approval schema update. The backend has no separate worker service: AI analysis uses FastAPI `BackgroundTasks` in the same application process.

## 4. Database architecture

The configured default is `sqlite:///./support_tickets.db`. SQLAlchemy models map to:

- `users`: login identity, role, team, password hash, active state.
- `tickets`: requester, request, AI, assignment, workflow/approval, resolution, and SLA data.
- `ticket_events`: history and public/internal comments.

Foreign keys link tickets to requester/approver users, and events to tickets/actors. Ticket events provide the history shown in ticket detail. Startup uses `create_all` and a small additive update for approval columns; no Alembic or versioned migration framework is present.

## 5. AI integration architecture

Ticket creation commits the ticket before scheduling `process_ai_analysis(ticket_id)`. The service loads the saved ticket, checks `AI_ENABLED`, calls `analyze_ticket`, and persists structured fields and a triage event. `analyze_ticket` uses LangChain prompt composition and `ChatOllama` with JSON-schema output validated by `TicketAnalysis`.

Rule-based risk patterns supplement model risk flags. Deterministic impact/urgency logic controls actual priority. AI output is stored as recommendation metadata; approval remains a separate manager decision. Disabled/unavailable/invalid analysis is logged and the ticket remains pending approval for manual review.

## 6. Authentication and authorization architecture

1. `POST /auth/login` verifies the email/password against a database `User`.
2. Passwords are salted and hashed with scrypt.
3. `itsdangerous.URLSafeTimedSerializer` issues a signed timed token. It is not a JWT.
4. Frontend stores the token and sends it as a bearer token.
5. `OAuth2PasswordBearer` extracts it; `current_user` verifies the signature and expiry, then loads an active user from SQLite.
6. `require_roles` enforces role restrictions. Ticket ownership and approval checks are applied in route/service logic.

Managers alone can approve/reject and read manager statistics. Employees are constrained to their tickets. IT agents can view the queue but assignment, updates, and comments are blocked unless approval state is Approved.

## 7. Ticket lifecycle and manager approval

Workflow status and approval state are separate fields. New submissions start with workflow `Pending Manager Approval` and approval `Pending`. Manager approval sets approval to `Approved`, records manager ID/time, and opens the ticket. Rejection sets approval and workflow status to `Rejected` and stores its reason. IT action checks use approval status.

```mermaid
stateDiagram-v2
    [*] --> PendingManagerApproval: ticket created
    PendingManagerApproval --> Open: manager approves
    PendingManagerApproval --> Rejected: manager rejects with reason
    Open --> Assigned
    Open --> InProgress
    Open --> OnHold
    Open --> Cancelled
    Assigned --> InProgress
    Assigned --> Open
    Assigned --> OnHold
    Assigned --> Cancelled
    InProgress --> OnHold
    InProgress --> Resolved
    InProgress --> Open
    OnHold --> InProgress
    OnHold --> Open
    OnHold --> Cancelled
    Resolved --> Closed
    Resolved --> Reopened
    Closed --> Reopened
    Reopened --> Open
    Reopened --> Assigned
    Reopened --> InProgress
    New --> HumanReview
    New --> Open
    New --> Cancelled
    HumanReview --> Open
    HumanReview --> Assigned
    HumanReview --> Cancelled
```

`New` and `Human Review` are supported secondary workflow states. They are not the initial state of newly submitted tickets. `Rejected`, `Pending Manager Approval`, and `Cancelled` have no IT workflow transitions in `ALLOWED_TRANSITIONS`.

### Ticket submission sequence

```mermaid
sequenceDiagram
    actor Employee
    participant UI as React Employee Portal
    participant API as FastAPI
    participant Auth as Auth/RBAC
    participant DB as SQLite
    participant Task as Background task
    participant AI as LangChain AI service
    participant Ollama as Local Ollama

    Employee->>UI: Submit request
    UI->>API: POST /tickets with bearer token
    API->>Auth: Verify active employee
    Auth-->>API: Authorized user
    API->>DB: Insert pending ticket and created event
    DB-->>API: Ticket ID
    API-->>UI: 201 TicketOut (analysis may be Pending)
    API->>Task: Schedule process_ai_analysis(ticket ID)
    Task->>DB: Load ticket
    alt AI enabled
        Task->>AI: Analyze title, description, impact, urgency
        AI->>Ollama: Structured analysis request
        Ollama-->>AI: JSON result
        AI-->>Task: Validated TicketAnalysis
        Task->>DB: Save suggestions and triage event
    else AI disabled or unavailable
        Task->>DB: Mark analysis Unavailable; retain ticket for manual review
    end
```

### Manager approval sequence

```mermaid
sequenceDiagram
    actor Manager
    participant UI as Manager Portal
    participant API as FastAPI
    participant Auth as Auth/RBAC
    participant DB as SQLite
    participant EmployeeUI as Employee Portal

    Manager->>UI: Open Pending Approvals
    UI->>API: GET /tickets?approval_status=Pending
    API->>Auth: Verify manager role
    Auth-->>API: Authorized
    API->>DB: Select pending approvals
    DB-->>API: TicketOut list
    API-->>UI: Pending tickets and AI suggestions
    Manager->>UI: Approve or reject
    UI->>API: POST /tickets/{id}/approval
    API->>Auth: Verify manager role
    API->>DB: Verify Pending and persist decision/event
    alt Approved
        DB->>DB: approval_status=Approved; status=Open; save approver/time
    else Rejected
        DB->>DB: approval_status=Rejected; status=Rejected; save reason
    end
    API-->>UI: TicketDetail
    UI->>API: Reload pending queue
    opt Employee later views rejected ticket
        EmployeeUI->>API: GET /tickets/{id}
        API-->>EmployeeUI: Rejection reason and status
    end
```

### RioDesk Assistant sequence

```mermaid
sequenceDiagram
    actor User
    participant UI as Authenticated React Portal
    participant API as FastAPI Chat API
    participant Auth as Auth/RBAC
    participant Parser as LangChain Intent Parser
    participant Ollama as Local Ollama
    participant Logic as Existing Ticket Handlers
    participant DB as SQLite

    User->>UI: Send message
    UI->>API: POST /chat/message with bearer token
    API->>Auth: Verify identity and role
    Auth-->>API: Authenticated user
    API->>Parser: Classify message and bounded history
    Parser->>Ollama: Structured intent request
    Ollama-->>Parser: Validated intent
    Parser-->>API: Intent (no database access)
    API->>Logic: Role-scoped read or action preparation
    Logic->>DB: Read authorized records
    DB-->>Logic: Ticket data
    Logic-->>API: Result or server-stored action preview
    API-->>UI: Message, result, and opaque action ID
    opt Employee edits a ticket preview
        User->>UI: Edit subject or issue details
        UI->>API: POST /chat/edit with conversation/action IDs and validated ticket fields
        API->>Auth: Verify employee and conversation ownership
        API->>API: Validate CreateTicket and replace pending server payload
        API-->>UI: Updated preview; no database write
    end
    opt User confirms a prepared change
        User->>UI: Click Confirm
        UI->>API: POST /chat/confirm with conversation/action IDs
        API->>Auth: Verify same authenticated user
        API->>Logic: Recheck expected ticket state; call existing handler
        Logic->>DB: Apply authorized change and record event
        DB-->>Logic: Updated record
        Logic-->>API: Updated result
        API-->>UI: Confirmation result
    end
```

## 8. API communication flow

The browser sends JSON over HTTP to the configured API origin. CORS allows configured origins (default local Vite origins). Authentication dependencies run before protected route logic. Pydantic validates request/response shapes; SQLAlchemy sessions are provided by `get_db` and closed after the request. The frontend maps API detail/validation/network errors to visible page messages.

Ticket-list CSV downloads use `GET /tickets/export` with the same query filters as `GET /tickets`. The endpoint applies authenticated role and ownership scoping before serializing rows, then returns a UTF-8 `text/csv` attachment. CORS exposes the `Content-Disposition` filename to the frontend. Python's CSV writer handles quoting and multiline fields; formula-like text is neutralized and dates are normalized to UTC ISO 8601. The shared download control reports progress and errors. Employees cannot export other requesters' ticket data, IT Support can export tickets visible to the role, and managers can export all tickets. The dedicated IT Approved Tickets view includes the server-side `approval_status=Approved` filter in its export request.

## 9. Error handling and fallback

- Authentication failures return 401; role and approval denials return 403.
- Missing ticket and non-pending approval decisions return 404 and 409 respectively.
- Pydantic and business validation errors return 422.
- AI exceptions are logged, mark AI analysis unavailable when possible, and leave the ticket in the manager approval process.
- Dashboard/list API errors are shown in the UI; empty states are used for successful empty results, not as substitutes for a failed request.
- No external notification or AI provider is used by the configured default implementation.
- Chat requests return 503 when AI is disabled or structured intent parsing fails; the UI shows a friendly error instead of raw exceptions. Employee ticket draft state tracks validated fields, missing information, additional details, and previously asked questions. The assistant asks only when issue essentials are unclear; optional troubleshooting details do not delay a preview. Edits pass through `POST /chat/edit`, are Pydantic-validated, and replace only a user-owned pending action. Conversations and prepared actions are user-bound, expire after one hour, and are lost at process restart.
