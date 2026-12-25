# RioDesk | Powered by Mouri Tech

A local, responsive Mouri Tech-branded IT support portal for employees to submit and follow tickets, managers to approve or reject requests, and support agents to triage and resolve approved work. Authenticated pages use a responsive, role-based white sidebar with green active states; the login page and sidebar use the official Mouri Tech logo. Tickets are saved before optional Ollama analysis, so an unavailable model never blocks submission.

## Detailed documentation

- [Functional documentation](docs/FUNCTIONAL.md) - user roles, workflows, permissions, and business rules.
- [Technical documentation](docs/TECHNICAL.md) - implementation, APIs, data models, configuration, and setup.
- [UI/UX documentation](docs/UI_DESIGN.md) - branding, navigation, screens, and reusable components.
- [System architecture](docs/ARCHITECTURE.md) - component and data-flow diagrams, authentication, AI, and ticket lifecycle.

## Technology

- **Frontend:** React 18, Vite, Tailwind CSS, Axios, React Router
- **Backend:** Python 3.12, FastAPI, SQLAlchemy, Pydantic
- **Database:** SQLite
- **AI:** Ollama with `qwen2.5:3b`, LangChain structured output
- **Tests/API docs:** Pytest, FastAPI Swagger UI

## Project layout

```text
IT_Support_Ticket_Management_System/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── FUNCTIONAL.md
│   ├── TECHNICAL.md
│   └── UI_DESIGN.md
├── backend/
│   ├── tests/test_api.py
│   ├── ai_service.py
│   ├── chatbot_service.py
│   ├── config.py
│   ├── database.py            # creates tables and safely adds approval columns
│   ├── main.py
│   ├── models.py
│   ├── requirements.txt
│   ├── schemas.py
│   ├── security.py
│   └── ticket_service.py
├── frontend/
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
│   ├── public/
│   │   ├── MOURITech.jpg
│   │   └── mouritech-logo.webp  # legacy asset
│   ├── package.json
│   ├── tailwind.config.js
│   └── vite.config.js
├── .env.example
├── .gitignore
└── README.md
```

## Included workflows

- RioDesk naming and a consistent white, light-grey, and green palette; official logo on login and in the responsive role-based sidebar; reusable page-heading templates; and transient in-app status/error notices.
- Employee ticket tables use six concise columns (Ticket, Category, Priority, Status, Approval, and Created) and wrap content on smaller screens.
- Employee sign-in, ticket submission, confirmation, own-ticket list, approval status/rejection reason, public clarification, and resolution confirmation/reopen requests.
- CSV export from My Tickets, IT All Tickets/Approved Tickets, and Manager All Tickets. The authenticated backend enforces role scoping and available ticket filters; CSV values are escaped and protected against spreadsheet formula injection.
- Shared sidebar profile link displays the authenticated user's name and opens a profile page with their name, email, and role.
- New tickets are saved as **Pending Manager Approval** before asynchronous AI analysis. Managers see the full request and AI suggestions, then approve it to open the IT workflow or reject it with a reason visible to the employee.
- IT Support has dedicated `/it/tickets` and `/it/approved-tickets` pages. All Tickets includes every approval state; Approved Tickets is filtered by the backend `approval_status` field. Pending and rejected tickets are view-only, while assignment and processing are available only for approved tickets. The API enforces role and approval checks.
- The manager dashboard provides dedicated Pending Approvals and All Tickets routes; the ticket register includes every approval status, and approval cards include requester email and submission time.
- Support queue with search and filters, assignment/reassignment, category and priority overrides with a reason, public replies, internal notes, lifecycle validation, resolution summaries, and ticket history.
- Manager dashboard with approval counts, database-backed status/priority/category/team counts, open workload, separate response/resolution SLA risk and breach counts, overall SLA breach rate, shared filters, ticket drill-down, and filtered CSV export. Managers can approve or reject but cannot perform IT support actions; internal notes are hidden.
- Server-side role and ticket-ownership checks. Passwords are salted and hashed before storage; sessions expire after the configured token lifetime.
- Structured AI suggestions include category, priority, summary, confidence, rationale, clarification, and risk flags. Deterministic impact/urgency policy sets the ticket's actual priority; the model's priority remains a recommendation. Uncertain, security-related, risky, malformed, or unavailable analysis is surfaced for manual review; AI output never bypasses approval.
- RioDesk Assistant is available in all authenticated portals through `POST /chat/message`, `POST /chat/edit`, and `POST /chat/confirm`. The configured local Ollama model classifies messages into a closed intent schema; validated server-side draft state preserves prior details and asked questions so a clear issue is not delayed by repeated generic follow-ups. Employees can edit a validated ticket preview before confirming; cancellation creates no record, and confirmation reuses the existing create-ticket handler and approval workflow. Priority is determined by the existing impact/urgency policy. Manager and IT actions still require explicit confirmation. Conversation/action state is user-bound, in-memory, expires after one hour, and does not add database tables; the model cannot access SQLite or run SQL.
- Ticket history records status, approval/rejection, assignment, override, triage, and comment events. New SQLite tables are created automatically; startup adds approval columns to an existing tickets table without dropping records. Existing tickets default to **Approved** to preserve their prior workflow.

## Prerequisites

- Windows 10/11 with PowerShell
- Python 3.12
- Node.js 20.19+ (or a current supported Node.js release) and npm
- Ollama with the configured Qwen 2.5 model for RioDesk Assistant and ticket analysis (ticketing remains available when AI is unavailable, but chatbot requests return a visible error)

## Configuration and demo accounts

From PowerShell, set the project path and create a local environment file if needed:

```powershell
$ProjectRoot = "C:\path\to\IT_Support_Ticket_Management_System"
Set-Location $ProjectRoot
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Edit `.env` before use. `SECRET_KEY` must be a random value of at least 32 characters. To generate one after Python setup:

```powershell
& "$ProjectRoot\.venv\Scripts\python.exe" -c "import secrets; print(secrets.token_hex(32))"
```

The supplied local `.env.example` configures three development-only accounts:

| Role | Email | Password |
|---|---|---|
| Employee | `alex@example.com` | `Employee123!` |
| IT support agent | `sam@example.com` | `Support123!` |
| Manager | `morgan@example.com` | `Manager123!` |

Change these credentials for any shared environment. The `DEMO_USERS_JSON` setting seeds local user records; changing it updates those accounts when the backend starts. Do not use demo credentials or the sample secret in production.

AI and routing settings are also in `.env`:

- `AI_ENABLED=true|false`
- `OLLAMA_BASE_URL=http://localhost:11434`
- `OLLAMA_MODEL=qwen2.5:3b`
- `AI_CONFIDENCE_THRESHOLD=0.75`
- `TEAM_ROUTING_JSON` maps approved categories to support teams.
- `SLA_TARGETS_JSON` is empty by default. Add only business-approved response/resolution targets, for example: `{"High":{"response_hours":4,"resolution_hours":24}}`. Those values are examples of the format, **not** contractual targets.
- `SLA_PAUSE_ON_HOLD=false` by default. Set to `true` only if the business policy approves pausing the elapsed-time SLA clock while a ticket is on hold.

The SQLite file is created at `backend\support_tickets.db` when the backend is started from the `backend` folder.

## Ollama setup

Install Ollama for Windows from [ollama.com/download](https://ollama.com/download), then in a PowerShell terminal:

```powershell
ollama pull qwen2.5:3b
ollama list
```

Ollama normally runs in the background after installation. If needed, start it in a separate terminal:

```powershell
ollama serve
```

Keep Ollama running while using AI triage and RioDesk Assistant. If it is stopped or the model is unavailable, tickets are still created and placed in the manager approval queue for manual review; chatbot requests display an explicit unavailable error. To disable AI intentionally, set `AI_ENABLED=false` in `.env` and restart the backend.

## Backend setup and run

From PowerShell:

```powershell
$ProjectRoot = "C:\path\to\IT_Support_Ticket_Management_System"
Set-Location $ProjectRoot
py -3.12 -m venv .venv
& "$ProjectRoot\.venv\Scripts\python.exe" -m pip install --upgrade pip
& "$ProjectRoot\.venv\Scripts\python.exe" -m pip install -r "$ProjectRoot\backend\requirements.txt"
Set-Location "$ProjectRoot\backend"
& "$ProjectRoot\.venv\Scripts\python.exe" -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

API documentation is available at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs). OpenAPI JSON is at `/openapi.json`.
The backend root (`http://127.0.0.1:8000/`) returns service status and links to the health check and API documentation.

## Frontend setup and run

In a second PowerShell terminal:

```powershell
$ProjectRoot = "C:\path\to\IT_Support_Ticket_Management_System"
Set-Location "$ProjectRoot\frontend"
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) and sign in with one of the demo accounts above. To use another backend URL, create `frontend\.env.local` with `VITE_API_URL=http://127.0.0.1:8000`.

## Tests and production build

```powershell
$ProjectRoot = "C:\path\to\IT_Support_Ticket_Management_System"
Set-Location "$ProjectRoot\backend"
& "$ProjectRoot\.venv\Scripts\python.exe" -m pytest -q
Set-Location "$ProjectRoot\frontend"
npm run build
```

The tests cover authenticated ticket creation/retrieval, requester isolation, IT all-ticket and approved-only list filtering, approval/rejection permissions and transitions, IT action blocking before approval, the approved assignment-to-resolution workflow, rejection reason visibility, CSV role scoping/filtering/escaping/formula protection/empty exports, chatbot role/ownership scoping, structured conversational draft retention, ticket preview editing/cancellation, confirmation idempotency, Ollama failure handling, safe legacy database migration, input validation, ticket updates, role permissions, database-backed filtered statistics, internal-note privacy, structured triage/routing, security-risk escalation, AI outage fallback, and SLA pause/resume behavior.

## Development scope and production readiness

This is a single-process local development release. The identity provider, employee directory, outbound email/notification service, attachment storage/scanning, team administration UI, business-hours/holiday calendar, and production monitoring/backup are not integrated. Branded notifications are shown in the app; email delivery is not configured. The demo roles are Employee, IT Support Agent, and Manager (approval/rejection only, no support actions); team leads, administrators, and auditors are not separate demo roles.

SLA calculations are disabled until approved targets are configured. When enabled, targets use elapsed hours and UTC timestamps; an approved business calendar and holiday schedule are not implemented. `SLA_PAUSE_ON_HOLD` makes the On Hold policy explicit and, when enabled, adjusts the due timestamps on resume.

Before production, replace demo authentication with the organisation's identity provider, provision authorised teams and users, approve routing/priority/SLA policy, and complete the BRD's security, accessibility, load, backup/recovery, notification, and UAT sign-offs. Do not send confidential ticket data to an external AI provider; this setup points to local Ollama.

## Troubleshooting

- **Login fails:** confirm that `DEMO_USERS_JSON` in the project-root `.env` contains valid email addresses/passwords and restart the backend.
- **Frontend cannot reach the API:** keep the backend on port 8000, the Vite app on port 5173, and ensure `CORS_ORIGINS` includes the frontend origin you opened (`http://localhost:5173` or `http://127.0.0.1:5173`).
- **AI analysis falls back to manual review:** check `ollama list`, run `ollama pull qwen2.5:3b`, verify `OLLAMA_BASE_URL`, and review backend logs. Ticket creation continues and the manager approval gate remains in place.
- **A ticket is not visible:** employees can only see tickets they submitted; managers and IT support can view all tickets. IT support can process a ticket only after manager approval.
- **SLA fields show “Not Started”:** configure approved response/resolution hour targets in `SLA_TARGETS_JSON` and restart the backend. No targets are invented by default.
- **SQLite startup/schema issue:** stop the backend before moving the database. This development project does not include migrations; back up `backend\support_tickets.db` before replacing or recreating it.
