# EspoProject Studio

An interactive **Project & Task Management** extension builder, live **EspoCRM REST API** workspace, and installable `.zip` module generator for **EspoCRM 10.x+**.

Built to design, preview, sync, and package custom EspoCRM Project Management modules complete with Kanban & Timeline (Gantt) schedules, milestone tracking, billable time logging, collaborator auto-promotion, and a role- & ACL-aware in-CRM chat and voice assistant.

---

## Features

### 1. Live EspoCRM API Two-Way Sync & Setup Wizard
- **One-Click Setup Wizard**: Connect directly to your EspoCRM instance using an **API Key (`X-Api-Key`)** or Basic Auth (`Espo-Authorization`).
- **Pull Live CRM Data**: Fetch active Projects, Project Tasks, Users, CRM entities (`Account`, `Lead`, `Opportunity`, `Contact`, `Case`), and Stream notes into the interactive Studio workspace.
- **Auto-Push Edits**: Optionally sync creates, status updates, logged hours, and reassignments directly back to your live EspoCRM instance.
- **SSRF Protection**: Validates EspoCRM URLs server-side and blocks private/loopback network ranges before proxying REST calls.

### 2. Project Workspace (`List`, `Kanban`, `Timeline / Gantt`, `By Member`)
- **Timeline / Gantt View**: Interactive date grid showing task duration bars, rotated diamond milestone markers, completion progress, and Today / Launch Date markers.
- **Project Templates**: Launch structured projects (CRM Onboarding, E-Commerce Store Launch, Sprint Delivery) pre-populated with tasks, milestones, and billing defaults.
- **Milestones & Time Tracking**: Track task `startDate`, `isMilestone`, `loggedHours` (with `+0.5h` / `+1h` quick logging), `isBillable`, and `hourlyRate`, with automatic project-level KPI and billable totals.
- **Collaborator Auto-Sync**: Assigning a task automatically promotes the assignee to the Project Collaborators list and logs activity to the project Stream.

### 3. Installable EspoCRM Extension `.zip` Generator
- Generates a complete, EspoCRM-compatible extension package (`manifest.json`, EntityDefs, Layouts, Scopes, Select Filters, PHP Repositories/Controllers/Hooks, Client Views, and Lifecycle scripts).
- **PHP Hook (`UpdateProjectProgress.php`)**: Automatically recalculates `totalTasks`, `openTasks`, `completedTasks`, `overdueTasks`, `totalEstimatedHours`, `progress`, `milestoneCount`, `completedMilestones`, `totalLoggedHours`, and `totalBillableAmount` on every task save/delete.
- **Embedded Task Panels & Native Timeline/Gantt View**: Adds Parent Project Stream and Project Documents panels on `ProjectTask` detail pages, an inline **Add & assign task** bar and **List | Timeline** Gantt toggle inside every `Project`, and a **Timeline** button on `Project` and `ProjectTask` list views with milestones, today line, launch target, and overdue bars.

### 4. Role- & ACL-Aware In-CRM Chat & Voice Assistant (`assistant.js`)
- **Mirrors Signed-In EspoCRM Roles & ACLs**: Reads live metadata & user ACLs to operate across permitted CRM entities while enforcing Read/Create/Edit/Delete/Stream permissions.
- **Built-in NLU + Global Admin Gemini AI Proxy Mode**: Works 100% offline inside EspoCRM using local natural-language parsing, or configure one organization-wide AI Proxy URL under **Administration → CRM Assistant → CRM Assistant AI Proxy** (seeded from Studio on install) so every user gets `/api/crm-assistant/interpret` with automatic local fallback. Admins can optionally allow per-user overrides.
- **Deep CRM Workflows**:
  - Draft/log **Emails** (`"Draft email to ops@acme.com subject Status body Ready for QA"`)
  - Schedule **Meetings** and **Calls** (`"Schedule meeting Q1 Sync tomorrow 14:00"`)
  - Post **Notes** & Stream updates (`"Add note on Livvent: Approved for launch"`)
  - Log **Hours** (`"Log 2.5 hours on task Verify QA"`)
  - Create, inspect, assign, update, complete, link, or delete permitted CRM records
- **Reply Action Chips & Undo**: Every mutation adds inline quick-action buttons (`Undo`, `Open ...`, `Mark Done`, `Calendar`) and pushes to an undo stack—say `"Undo"` or click **Undo** to revert changes or delete newly created records.
- **Voice Conversation & Mobile Drawer Layout**: Continuous voice hands-free mode with post-reply listening, floating launcher icon, custom assistant naming, and responsive full-width mobile drawer sizing (`<= 600px`).

### 5. Connect My WhatsApp (Meta Cloud API & Twilio Sandbox)
- **Chat with the Assistant on WhatsApp**: Bridge either **Meta WhatsApp Cloud API** or **Twilio WhatsApp Sandbox** via `/api/whatsapp/webhook`.
- **Role-Aware Execution**: Links directly to your live EspoCRM REST API (or falls back to the Studio workspace preview) using your configured Acting Role and E.164 sender allowlist.
- **In-CRM WhatsApp Quick-Launch**: Set your WhatsApp Bot Number to add a **Chat on WhatsApp** (`wa.me`) shortcut directly inside the EspoCRM assistant header.

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 20+** and **npm**
- *(Optional)* A **Gemini API Key** if you want to use the Studio AI Copilot, `/api/crm-assistant/interpret`, or the WhatsApp assistant bridge.
- *(Optional)* A live **EspoCRM** instance (`>= 10.0.0` recommended) with an API User Key.

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (never commit `.env` with real secrets):
```bash
cp .env.example .env
```

| Variable | Required | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional | Enables Studio AI Copilot, voice transcription/TTS, `/api/crm-assistant/interpret`, and WhatsApp AI replies |
| `APP_URL` | Optional | Public URL of your Studio deployment |
| `PORT` | Optional | HTTP port (defaults to `3000`) |
| `WHATSAPP_PROVIDER` | Optional | `meta` or `twilio` |
| `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_ACCESS_TOKEN` | Optional | Meta WhatsApp Cloud API credentials |
| `WHATSAPP_VERIFY_TOKEN` / `WHATSAPP_APP_SECRET` | Optional | Meta webhook verify token & HMAC signature secret |
| `WHATSAPP_ALLOWED_NUMBERS` | Optional | Comma-separated E.164 phone numbers allowed to command the CRM |

### 3. Run the Development Server
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

### 4. Production Build & Start
```bash
npm run build
npm start
```

---

## Installing the Generated Extension in EspoCRM
1. Open **EspoProject Studio** and click **Setup Wizard** or customize fields in **Extension Builder**.
2. Click **Download Extension .zip**.
3. Log in to your **EspoCRM** instance as an **Administrator**.
4. Go to **Administration → Extensions**, upload the downloaded `.zip` archive, and click **Install**.
5. Run **Administration → Clear Cache** and **Administration → Rebuild**.
6. *(Optional)* To enable Gemini-powered intent parsing inside EspoCRM's assistant drawer, set your Studio deployment URL in **Setup Wizard → Step 2** (or click the **AI** toggle inside the EspoCRM assistant header).
7. *(Optional)* To chat with your assistant on WhatsApp, open the **Assistant** drawer in Studio and click **WhatsApp** (or click **Connect WhatsApp** inside **Setup Wizard → Step 2**) to copy your `/api/whatsapp/webhook` URL and verify token.

---

## License
MIT
