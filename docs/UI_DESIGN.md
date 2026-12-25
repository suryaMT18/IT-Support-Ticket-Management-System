# RioDesk UI/UX Documentation

## 1. Branding and visual system

RioDesk is the product identity; Mouri Tech is the company brand. The application uses the official horizontal Mouri Tech artwork from `frontend/public/MOURITech.jpg`. The login page and expanded sidebar display the complete image with `object-contain`; the white sidebar provides a seamless logo background without an extra image card or border. The sidebar also retains the text **RioDesk** and **Powered by Mouri Tech**. No generated or substituted logo is used.

The Tailwind theme defines:

| Token | Value | Typical use |
|---|---|---|
| Primary text | `#243447` | Headings, labels, and primary content. |
| Secondary text | `#64748B` | Supporting descriptions, metadata, and table labels. |
| Sidebar / cards | `#FFFFFF` | Navigation rail, cards, forms, and logo background. |
| Main background | `#F5F7F9` | Authenticated page canvas. |
| Primary accent | `#176B57` | Success and meaningful accent actions. |
| Navy action | `#172F4F` | Primary buttons and important navigation text. |
| Active navigation | `#EAF0F5` | Selected navigation background and subtle highlights. |
| Border | `#E2E8F0` | Card, form, and table separators. |
| Success | `#16865B` | Approved/resolved states and success notices. |
| Warning | `#D69E36` | Pending approval and at-risk states. |
| Error | `#D9534F` | Rejected/cancelled states and error notices. |

Typography uses an Inter-first system stack: Inter, UI sans-serif, system UI, Apple system fonts, and Segoe UI. No external font service is imported.

## 2. Shared layout and responsive navigation

Authenticated pages use `ProtectedLayout` in `App.jsx`: the reusable white `Navbar` sidebar and a light-grey main content outlet. Cards use consistent rounded corners, subtle borders/shadows, and a clean, low-contrast surface.

- Expanded desktop/tablet sidebar width is 256px; collapsed width is 80px. A width transition is paired with the main content's margin transition so the content uses the freed space.
- Expanded mode shows the Mouri Tech logo, RioDesk and IT Support Portal branding, a WORKSPACE label, role-specific links with icons and labels, notifications, the authenticated user's name/role, profile, logout, and a bottom collapse control. The active link uses the neutral `#EAF0F5` surface and navy icon/text.
- Collapsed mode hides the branding and text labels at the medium breakpoint and centers the navigation icons. Native title tooltips and accessible labels identify each item. User name/role are hidden; sign-out remains an icon button with an accessible name and tooltip.
- On mobile, a header menu button opens the sidebar as a drawer over a dimming overlay. Navigation labels remain visible and selecting a link closes the drawer. The collapse toggle is desktop/tablet only.
- The desktop collapse control is bottom-positioned and uses `<<` when expanded and `>>` when collapsed.
- Navigation is role-based: employees see Dashboard/Raise a Ticket/My Tickets/Resolved Tickets/Knowledge Base; IT agents see Dashboard/All Tickets/Approved Tickets/My Assigned Tickets/In Progress/Resolved Tickets/Performance Reports; managers see Dashboard/Pending Approvals/All Tickets/Team Overview/Reports & Analytics/SLA Monitoring/Approval History.

The layout uses fixed-width content limits, responsive grids, spacing, and overflow handling. Full ticket registers can scroll horizontally; compact employee tables use six columns.

## 3. Screens and their purpose

| Screen | Route | Purpose and main UI |
|---|---|---|
| Login | `/login` | Navy Mouri Tech/RioDesk hero with the official logo, sign-in form, busy state, and authentication error. |
| Employee Dashboard | `/employee/dashboard` | Database-backed ticket counts and recent employee activity. |
| Raise a Ticket | `/employee/raise` | Ticket submission form and recent-ticket context; confirmation appears after submission. |
| My Tickets / Resolved Tickets | `/my-tickets`, `/employee/resolved` | Searchable employee ticket registers with filters, details, approval state, rejection reason, and activity. |
| Knowledge Base | `/knowledge` | Searchable static troubleshooting articles for common support categories. |
| IT Support Dashboard | `/it` | Support queue with search/filters, count cards, ticket register, AI details, assignment/status controls for approved tickets, and activity. |
| All Tickets | `/it/tickets` | IT-visible register across pending, approved, and rejected approvals, with CSV export, refresh, loading/error/empty states, and ticket details. |
| Approved Tickets | `/it/approved-tickets` | Backend-filtered approved register with CSV export and the existing IT assignment and processing controls in ticket details. |
| Profile | `/profile` | Authenticated users see their name, email, and role from the current session. The sidebar username and user icon link here. |
| RioDesk Assistant | Floating in authenticated portal | A bottom-right responsive chat panel with role-aware help, aligned message bubbles, ticket result cards, loading feedback, and friendly errors. Employee ticket previews are separate bordered cards with category/priority badges, an inline edit form, Confirm & Submit, and Cancel; other role-based actions retain explicit confirmation. The panel can be minimized or closed. |
| Manager Dashboard | `/manager` | Approval queue, shared filters, database-backed cards, distribution charts, ticket register, detail drill-down, and CSV export. |
| Pending Approvals | `/manager/pending-approvals` | Pending-only list, requester and issue details, AI summary/suggestions, and Approve/Reject controls with required rejection reason. |
| All Tickets | `/manager/tickets` | Unfiltered manager ticket register across pending, approved, and rejected states, with CSV export; selecting a row opens read-only details. |

## 4. Forms, tables, and reusable components

- **`TicketForm`** collects subject/title, description, optional category hint and affected service, impact, urgency, and preferred contact. Required lengths and select options match the backend schema.
- **`TicketTable`** displays ticket code/title, requester where applicable, category, priority, team/assignee, status, approval, SLA state, and timestamps. Compact employee mode has Ticket, Category, Priority, Status, Approval, and Created columns.
- **`TicketDetails`** shows description, approval and SLA indicators, AI analysis, history, and role-appropriate actions. It shows rejection reasons to employees. IT support actions are rendered only for approved tickets.
- **`TicketBadges`** supplies shared priority, workflow-status, and approval badges to ticket tables and detail views.
- **`ApprovalQueue`** presents employee details, AI summary/category/priority, a rejection-reason field, and approve/reject controls.
- **`StatCard`** presents numeric dashboard measures. **`DistributionChart`** draws clickable horizontal bars using the API statistics; it is a simple in-house component, not a charting dependency.
- **`BrandPageHeader`** standardizes page headings. **`BrandedNotice`** displays in-app success, information, warning, and error messages.
- **`ExportTicketsButton`** downloads the server-generated CSV for the current ticket view. It shows an exporting state, reports download success or errors, and is disabled while loading or when the view has no tickets. The employee, IT, and manager ticket-list pages use this control; IT Approved Tickets passes the approval filter to the API.
- **`RioDeskAssistant`** provides the authenticated chat panel on Employee, IT Support, and Manager routes. Read responses show structured ticket cards. Employee ticket previews are visually distinct from message bubbles and include category/priority badges, editable subject/description/routing inputs, a submission loading state, Confirm & Submit, and Cancel. The input stays at the panel bottom, Enter sends, and Shift+Enter inserts a newline. Backend errors are translated to user-facing messages; duplicate confirmation controls are removed after a completed action. The transcript is local to the page session and is not restored after reload.

## 5. Status and priority indicators

Priority pills distinguish Critical, High, Medium, and Low with rose, orange, amber, and slate tones. Workflow status pills use distinct colors for pending approval, open, assigned, in-progress, resolved, rejected, and other supported statuses. Approval badges separately display Pending, Approved, or Rejected; approval is not inferred from workflow status.

SLA badges display Not Started, On Track, At Risk, Breached, Met, or Paused. With the default empty `SLA_TARGETS_JSON`, SLA values are Not Started.

## 6. Loading, error, and empty states

- Data screens show explicit loading text while requests are pending.
- Request failures are shown as alert messages with the API's detail or a readable request error.
- Ticket lists, approval queues, charts, and activity histories have empty-state messages.
- Forms disable submission during requests and show success/error messages.
- Export buttons show progress and a success or error message and are disabled when their displayed ticket list is empty.
- The frontend's Axios interceptor clears the session after HTTP 401 so protected content is not left in a stale authenticated state.
- Notifications remain transient in-app success/error/information notices; a persistent notification center is not implemented.

## 7. UI scope limits

Notifications are in-app only; no email or push service is connected. No attachment control, external identity-provider login, dark-mode toggle, or separate administration UI is implemented.
