# RioDesk Technical Documentation

## 1. Technology stack

| Area | Implemented technology |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, Axios, React Router |
| Backend | Python 3.12 (documented runtime), FastAPI, SQLAlchemy 2, Pydantic 2 |
| Database | SQLite by default |
| AI | Ollama, `qwen2.5:3b` by default, LangChain `ChatOllama` structured output |
| Tests/API docs | Pytest, FastAPI TestClient, Swagger UI |

The frontend package versions are declared in `frontend/package.json`; backend version ranges are in `backend/requirements.txt`. The project has one FastAPI application and no separate services, message broker, or frontend test script.

## 2. Project structure

```text
IT_Support_Ticket_Management_System/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── FUNCTIONAL.md
│   ├── TECHNICAL.md
│   └── UI_DESIGN.md
├── backend/
│   ├── ai_service.py
│   ├── chatbot_service.py
│   ├── config.py
│   ├── database.py
│   ├── main.py
│   ├── models.py
│   ├── requirements.txt
│   ├── schemas.py
│   ├── security.py
│   ├── ticket_service.py
│   └── tests/test_api.py
├── frontend/
│   ├── public/
│   │   ├── MOURITech.jpg
│   │   └── mouritech-logo.webp
│   ├── src/
│   │   ├── components/
│   │   │   ├── ApprovalQueue.jsx
│   │   │   ├── BrandPageHeader.jsx
│   │   │   ├── BrandedNotice.jsx
│   │   │   ├── DistributionChart.jsx
│   │   │   ├── ExportTicketsButton.jsx
│   │   │   ├── Navbar.jsx
│   │   │   ├── RioDeskAssistant.jsx
│   │   │   ├── StatCard.jsx
│   │   │   ├── TicketDetails.jsx
│   │   │   ├── TicketBadges.jsx
│   │   │   ├── TicketForm.jsx
│   │   │   └── TicketTable.jsx
│   │   ├── context/AuthContext.jsx
│   │   ├── pages/
│   │   │   ├── EmployeePortal.jsx
│   │   │   ├── ITDashboard.jsx
│   │   │   ├── ITTicketList.jsx
│   │   │   ├── LoginPage.jsx
│   │   │   ├── ManagerDashboard.jsx
│   │   │   ├── ManagerPendingApprovals.jsx
│   │   │   ├── ManagerTickets.jsx
│   │   │   ├── MyTickets.jsx
│   │   │   └── ProfilePage.jsx
│   │   ├── services/api.js
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   ├── tailwind.config.js
│   └── vite.config.js
├── .env.example
├── .gitignore
└── README.md
```

The `frontend/public/mouritech-logo.webp` file is a legacy asset; the current login and sidebar reference `MOURITech.jpg`.

## 3. Frontend architecture

`frontend/src/main.jsx` mounts React under `React.StrictMode`, `BrowserRouter`, and `AuthProvider`. `App.jsx` defines the login route, protected layout, role guards, employee pages, IT dashboard, IT All Tickets and Approved Tickets routes, manager dashboard, Pending Approvals, All Tickets, and authenticated Profile routes. The protected layout hosts the shared role-aware sidebar and synchronizes its collapsed width with the main-content margin. `ITTicketList.jsx` uses shared ticket table/detail components for both IT register routes and requests the Approved filter from the existing API when needed. `ProfilePage.jsx` reads the current user from `AuthContext`; it does not add an authentication flow or profile API.

`AuthContext.jsx` owns the current user, initial session check, sign-in, and sign-out. `services/api.js` is the Axios instance; it uses `VITE_API_URL` or defaults to `http://127.0.0.1:8000`, attaches a stored bearer token, and clears it after HTTP 401. Page components call the API and display request loading/error states.

The common sidebar is implemented by `Navbar.jsx` and is configured by role. Role navigation data keeps the Employee, IT Support, and Manager routes separate while sharing the same branding, bottom user/profile/logout area, notification route, mobile overlay, and collapse state. Desktop collapse changes the sidebar width and main-content margin; the collapse control is rendered in the bottom sidebar area. Mobile uses an overlaid slide-in menu that closes on route selection.

The main role route groups are:

- Employee: `/employee/dashboard`, `/employee/raise`, `/my-tickets`, `/employee/resolved`, `/knowledge`
- IT Support: `/it`, `/it/tickets`, `/it/approved-tickets`, `/it/assigned`, `/it/in-progress`, `/it/resolved`, `/it/reports`
- Manager: `/manager`, `/manager/pending-approvals`, `/manager/tickets`, `/manager/team`, `/manager/reports`, `/manager/sla`, `/manager/approval-history`
- Common: `/notifications`, `/profile`

## 4. Backend architecture and endpoints

`backend/main.py` defines the single FastAPI app, startup lifecycle, CORS, authentication dependencies, route authorization, ticket operations, statistics, and the protected chat endpoints. `chatbot_service.py` uses the configured Ollama model for structured intent extraction and keeps short-lived, per-user conversations and unconfirmed actions in memory. It never receives a database connection. `ticket_service.py` contains ticket conversion, priority/risk rules, AI persistence, event recording, and SLA calculations. Pydantic models in `schemas.py` validate inputs and API outputs.

| Method and route | Access | Purpose |
|---|---|---|
| `GET /` | Public | Service status and links to health/docs. |
| `GET /health` | Public | Health status. |
| `POST /auth/login` | Public | Authenticate JSON email/password and return a bearer token and user. |
| `GET /auth/me` | Authenticated | Return the current active user. |
| `POST /tickets` | Employee | Create a ticket; responds HTTP 201. |
| `GET /tickets/my` | Authenticated | Employee UI's ticket list; employee results are ownership-scoped. Supports email, status, priority, category, team, assignee, date, search, and SLA-state filters. |
| `GET /tickets` | Employee, IT agent, manager | List tickets; employee results are ownership-scoped. Supports `status`, `approval_status`, `priority`, `category`, `team`, `assignee`, `date_from`, `date_to`, `search`, and `sla_state`. |
| `GET /tickets/export` | Employee, IT agent, manager | Download a UTF-8 CSV using the same role scoping and filters as `GET /tickets`; includes all 15 export columns. |
| `GET /tickets/{ticket_id}` | Authenticated | Read ticket details and permitted event history. |
| `POST /tickets/{ticket_id}/approval` | Manager | Approve or reject a pending ticket. |
| `PUT /tickets/{ticket_id}` | Employee or IT agent, with field rules | Update allowed employee or support fields. |
| `POST /tickets/{ticket_id}/comments` | Employee or IT agent, with field rules | Add a public comment or an IT internal note. |
| `GET /dashboard/stats` | Manager | Return filtered ticket, approval, status, priority, category, team, and SLA statistics. |
| `POST /chat/message` | Authenticated employee, IT agent, manager | Interpret a request with configured Ollama and dispatch only the supported, role-gated ticket reads or action previews. |
| `POST /chat/edit` | Authenticated employee | Validate edited `CreateTicket` data and replace only that employee's pending ticket preview; does not write a ticket. |
| `POST /chat/confirm` | Authenticated employee, IT agent, manager | Confirm or cancel the user's server-stored pending action. Ticket actions recheck expected status before calling existing ticket handlers. |

Swagger UI is `/docs`; the OpenAPI document is `/openapi.json`.

### API examples

Examples are illustrative and abbreviate response objects; values are not production records.

Login:

```http
POST /auth/login
Content-Type: application/json

{"email":"employee@example.com","password":"<configured-password>"}
```

```json
{
  "access_token": "<signed-token>",
  "token_type": "bearer",
  "user": {"id": 1, "name": "Employee", "email": "employee@example.com", "role": "employee", "team": null}
}
```

Create a ticket:

```http
POST /tickets
Authorization: Bearer <signed-token>
Content-Type: application/json

{
  "title": "Office Wi-Fi disconnects",
  "description": "My laptop disconnects from office Wi-Fi several times each day.",
  "category_hint": "Network",
  "affected_service": "Office Wi-Fi",
  "impact": "Single user",
  "urgency": "High",
  "contact_method": "Email"
}
```

The `TicketOut` response is HTTP 201. Immediately after creation, AI fields can still be pending:

```json
{
  "id": 42,
  "ticket_code": "IT-000042",
  "status": "Pending Manager Approval",
  "approval_status": "Pending",
  "priority": "High",
  "ai_status": "Pending",
  "ai_summary": null
}
```

Read pending approvals and decide:

```http
GET /tickets?approval_status=Pending
Authorization: Bearer <manager-token>
```

```http
POST /tickets/42/approval
Authorization: Bearer <manager-token>
Content-Type: application/json

{"decision":"reject","reason":"Please submit this request using the approved access process."}
```

The response is a `TicketDetail` (a `TicketOut` plus `history`); a rejection includes `approval_status: "Rejected"`, `status: "Rejected"`, and the saved `rejection_reason`. An approval uses `{"decision":"approve"}` and sets status to `Open`, `approved_by`, and `approved_at`.

Update an approved ticket:

```http
PUT /tickets/42
Authorization: Bearer <it-agent-token>
Content-Type: application/json

{
  "assigned_team": "Network Support",
  "assigned_to": "agent@example.com",
  "reason": "Assigned to the network team for investigation."
}
```

Manager dashboard statistics are returned by `GET /dashboard/stats`; the response contains `total`, `statuses`, `priorities`, `approvals`, `categories`, `teams`, response/resolution SLA counts, `sla_breach_percentage`, and `generated_at`.

### CSV ticket export

The Employee My Tickets, IT All Tickets/Approved Tickets, and Manager All Tickets pages use the shared `ExportTicketsButton` and `GET /tickets/export`. The endpoint calls the same ticket filter and authorization logic as `GET /tickets`; employee exports are restricted by the authenticated requester ID, IT Support can export all tickets visible to its role, and managers can export all tickets. The Approved Tickets view sends `approval_status=Approved`. Supported filters are `status`, `approval_status`, `priority`, `category`, `team`, `assignee`, `date_from`, `date_to`, `search`, and `sla_state`.

Example:

```http
GET /tickets/export?approval_status=Approved
Authorization: Bearer <it-agent-token>
```

The response is `text/csv; charset=utf-8` with an attachment filename such as `RioDesk_Approved_Tickets_2026-12-24.csv`. The header row, in order, is `Ticket ID`, `Employee Name`, `Employee Email`, `Subject`, `Description`, `AI Summary`, `Category`, `Priority`, `Approval Status`, `Ticket Status`, `Assigned Team`, `Assigned Agent`, `Rejection Reason`, `Created Date`, and `Updated Date`. Values are serialized with Python's CSV writer, text is guarded against spreadsheet formula injection, timestamps use UTC ISO 8601 with a trailing `Z`, and an empty result produces a header-only CSV. CORS exposes `Content-Disposition` so the frontend can use the server-generated filename. The separate Manager Dashboard register retains its existing client-side filtered export.

## 5. SQLite and SQLAlchemy models

`database.py` builds a SQLAlchemy engine from `DATABASE_URL`, defaulting to `sqlite:///./support_tickets.db`. When started from the documented `backend` working directory, the file is `backend/support_tickets.db`. `main.py` startup calls `Base.metadata.create_all`, then a custom additive approval-schema update. No Alembic migration system is configured.

| Model/table | Stored data |
|---|---|
| `User` / `users` | Identity, unique email, role, optional team, salted password hash, active flag. |
| `Ticket` / `tickets` | Requester and request fields; deterministic priority and category; AI suggestions/results; assignment; workflow and approval status; approval metadata/rejection reason; resolution, timestamps, SLA deadlines/pause state. |
| `TicketEvent` / `ticket_events` | Ticket-linked activity: actor, action, details, visibility, and timestamp. Used for status, approval, triage, assignment, override, and comments/history. |

`Ticket.requester_id` and `Ticket.approved_by` reference `users.id`. `TicketEvent.ticket_id` references `tickets.id`; actor IDs reference users when present. Ticket requester and events are SQLAlchemy relationships. Startup adds `approval_status` (default `Approved`), `approved_by`, `approved_at`, and `rejection_reason` to a legacy `tickets` table when missing and creates an approval-status index. Existing rows are not deleted.

## 6. Pydantic schemas

- `LoginRequest`, `LoginResponse`, and `UserOut` model authentication input/output.
- `CreateTicket` validates title (5-150 characters), description (10-5000), category hint, impact, urgency, contact method, and affected service.
- `TicketUpdate` validates category, priority, impact, urgency, assigned team/agent, status, resolution summary, and reason.
- `TicketApproval` allows `approve` or `reject` and an optional reason; the route requires the reason for rejection.
- `AddComment` validates a nonblank body and `public` or `internal` visibility.
- `TicketOut`, `TicketDetail`, `EventOut`, `TicketCommentOut`, and `DashboardStats` define responses. Datetimes are normalized to UTC by `UTCModel`.
- `ChatMessageRequest`, `ChatTicketEditRequest`, `ChatConfirmRequest`, and `ChatResponse` validate chatbot messages, pending ticket edits, confirmation requests, and structured response data. `ChatIntent` and `TicketDraftState` in `chatbot_service.py` constrain model output and retained employee draft state.

### Chat API example

All chat requests use the existing signed bearer token. The server creates a random conversation ID and returns a proposed action without changing the database:

```http
POST /chat/message
Authorization: Bearer <signed-token>
Content-Type: application/json

{"message":"My laptop keeps disconnecting from office Wi-Fi."}
```

```json
{
  "conversation_id":"<server-generated-id>",
  "message":"I’ve prepared the ticket. Review the details and confirm to submit it for manager approval.",
  "data":null,
  "action_id":"<server-generated-action-id>",
  "action_preview":{
    "type":"create_ticket",
    "title":"Office Wi-Fi disconnects",
    "description":"My laptop keeps disconnecting from office Wi-Fi.",
    "category":"Network",
    "priority":"Medium",
    "ai_summary":"The laptop repeatedly loses its office Wi-Fi connection.",
    "approval_status":"Pending after submission"
  }
}
```

Confirmation accepts only a server-issued action ID; no ticket payload is accepted. To edit a preview, the employee sends the action ID and a validated `CreateTicket` payload. The backend verifies the same authenticated user's conversation and pending create action, updates the server-stored preview, and still requires confirmation:

```http
POST /chat/edit
Authorization: Bearer <signed-token>
Content-Type: application/json

{"conversation_id":"<server-generated-id>","action_id":"<server-generated-action-id>","ticket":{"title":"Office Wi-Fi disconnects","description":"My laptop cannot connect to office Wi-Fi.","category_hint":"Network","impact":"Single user","urgency":"Medium","contact_method":"Email"}}
```

```http
POST /chat/confirm
Authorization: Bearer <signed-token>
Content-Type: application/json

{"conversation_id":"<server-generated-id>","action_id":"<server-generated-action-id>","confirm":true}
```

The response contains the created ticket code and its pending manager-approval state. `confirm:false` discards the pending action without changing ticket data. Confirmation is claimed under the conversation lock so concurrent/repeated submissions cannot create the same action twice. Message or confirmation requests without a valid session return 401; expired/foreign conversations return 404; stale actions return 409. When `AI_ENABLED=false` or configured Ollama cannot produce valid structured intent, the message endpoint returns a visible 503 error. No success-shaped mock response is substituted.

Supported user intents include role-scoped ticket lists/search/details; employee ticket preparation; manager approval/rejection; IT assignment, priority, and status change previews; and manager statistics. Python uses existing ticket filters and route handlers for database reads and writes. Each employee turn receives the server-validated ticket draft as context, including existing details and asked questions. The parser's optional error/scope/troubleshooting fields do not block preview when the issue is already understandable; required ticket fields are validated by `CreateTicket`. The model cannot submit SQL or call arbitrary functions.

## 7. Authentication and authorization

Passwords are salted and hashed with `hashlib.scrypt`; comparison uses `hmac.compare_digest`. A login token is created with `itsdangerous.URLSafeTimedSerializer` and a configured maximum age (`TOKEN_TTL_SECONDS`, default 28,800 seconds). This is a signed, timed token, **not a JWT**. The frontend stores it in `localStorage` and sends it as `Authorization: Bearer ...`.

`OAuth2PasswordBearer` extracts the bearer token. `current_user` validates it, loads the active user from SQLite, and `require_roles` enforces role gates. Role checks use the current database user. Employees are restricted to their own tickets by requester ID; ticket detail access for another employee is reported as 404. IT updates/comments additionally require an approved ticket. Managers can approve/reject but cannot call IT support updates or comments.

Chat endpoints also require `current_user`; role, requester ownership, and current approval state are enforced in Python using the authenticated database user, never model-supplied identity or status. Employee ticket reads use the same requester-scoped query and detail-access check. IT updates require an approved ticket, and manager decisions require a pending ticket and rejection reason. All mutating actions are stored server-side with the user and conversation, and execute only after explicit confirmation. The action record includes the expected ticket status/approval state, which is rechecked immediately before invoking the existing ticket handler. In-memory chat/action records expire after one hour, are bounded in count/history, and are lost on process restart; there is no chat-history table or database migration.

## 8. AI and priority implementation

`ai_service.py` defines the Pydantic `TicketAnalysis` output and uses LangChain `ChatPromptTemplate` with `ChatOllama`, temperature 0, JSON mode, JSON-schema structured output, and a 12-second timeout. `chatbot_service.py` uses the same configured `OLLAMA_MODEL` and `OLLAMA_BASE_URL` to parse chat intents into the closed `ChatIntent` schema, with a 20-second timeout. The system prompt treats user text and history as untrusted content. The model only classifies intent; Python code performs all ticket retrieval, authorization, validation, and mutations.

`process_ai_analysis` runs as a FastAPI background task after ticket persistence. Successful analysis stores suggested category/priority, summary, confidence, rationale, clarification, risk flags, model name, and a triage event. Rule-based regex checks supplement LLM risk flags. `determine_priority` uses requester impact/urgency for the ticket's actual priority:

1. Business-wide impact or Critical urgency -> Critical.
2. High urgency -> High.
3. Multiple users/team/department with Low urgency -> Medium.
4. Otherwise, use the reported urgency.

AI review conditions affect suggested team/risk handling; they do not bypass the approval gate. Disabled, failed, invalid, or unpersistable AI analysis is logged and marked unavailable where possible, with the ticket retained for manual review.

## 9. Configuration and dependencies

`backend/config.py` loads the project-root `.env` and reads:

| Variable | Purpose |
|---|---|
| `SECRET_KEY` | Required random signing key; at least 32 characters. |
| `DATABASE_URL` | SQLAlchemy URL; default SQLite URL. |
| `AI_ENABLED` | Enables/disables ticket analysis and the RioDesk Assistant endpoint. |
| `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | Local Ollama endpoint and model. |
| `AI_CONFIDENCE_THRESHOLD` | Confidence threshold for human-review routing. |
| `TOKEN_TTL_SECONDS` | Maximum token age. |
| `CORS_ORIGINS` | Allowed frontend origins. |
| `DEMO_USERS_JSON` | Local user seed/update configuration. |
| `TEAM_ROUTING_JSON` | Category-to-team mappings. |
| `SLA_TARGETS_JSON` | Per-priority response/resolution hour targets; empty by default. |
| `SLA_PAUSE_ON_HOLD` | Whether configured elapsed-hour SLA clocks pause while On Hold. |

Backend packages are declared in `backend/requirements.txt`: FastAPI, Uvicorn, SQLAlchemy, Pydantic/email validation, python-dotenv, itsdangerous, LangChain, langchain-ollama, Pytest, and HTTPX. Frontend packages are in `frontend/package.json`: React, React DOM, React Router, Axios, Vite, Tailwind CSS, PostCSS, Autoprefixer, and the Vite React plugin.

## 10. Error handling and testing

FastAPI/Pydantic validation errors use HTTP 422; invalid credentials or tokens use 401; role/approval denials use 403; missing tickets use 404; an approval decision on a nonpending ticket uses 409. Domain validation rejects invalid status transitions, missing change reasons, invalid assignees/teams, and short resolution summaries.

The Axios response interceptor clears stored authentication after 401 and emits an unauthorized event. API errors are surfaced through `errorMessage`; pages render error states rather than treating request errors as successful empty data. AI failures are handled in the ticket service and preserve the ticket.

`backend/tests/test_api.py` uses FastAPI `TestClient`, an in-memory SQLite database, and dependency overrides. It covers authentication, creation/read/ownership, role permissions, approval and rejection, IT gating, AI fallback/structured analysis, statistics, validation, history privacy, migrations, SLA pause behavior, CSV export role scoping, filters, escaping, formula-injection protection, headers, and empty results, plus chatbot authentication, employee data isolation, action confirmation/cancellation, rejection-reason collection, and approved-only IT processing. The live LLM intent parser can be replaced with a typed test double; no external service is required to run the unit/API suite. Run:

```powershell
$ProjectRoot = "C:\path\to\IT_Support_Ticket_Management_System"
Set-Location "$ProjectRoot\backend"
& "$ProjectRoot\.venv\Scripts\python.exe" -m pytest -q
```

## 11. Development setup

Prerequisites documented by the project: Windows PowerShell, Python 3.12, Node.js 20.19+ and npm. Ollama is optional at runtime; without it tickets remain available for manual review.

Create the project-root `.env` from `.env.example`, set a random `SECRET_KEY` of at least 32 characters, and install/run the backend:

```powershell
$ProjectRoot = "C:\path\to\IT_Support_Ticket_Management_System"
Set-Location $ProjectRoot
py -3.12 -m venv .venv
& "$ProjectRoot\.venv\Scripts\python.exe" -m pip install -r "$ProjectRoot\backend\requirements.txt"
Set-Location "$ProjectRoot\backend"
& "$ProjectRoot\.venv\Scripts\python.exe" -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Optional local AI setup:

```powershell
ollama pull qwen2.5:3b
ollama list
```

In a second PowerShell terminal:

```powershell
$ProjectRoot = "C:\path\to\IT_Support_Ticket_Management_System"
Set-Location "$ProjectRoot\frontend"
npm install
npm run dev
```

The API runs at `http://127.0.0.1:8000`; Swagger UI is `http://127.0.0.1:8000/docs`. The Vite server is configured for `http://127.0.0.1:5173`.
