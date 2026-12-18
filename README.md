# EspoProject Studio

An interactive **Project & Task Management** workspace, **live EspoCRM REST API** connector, and installable **EspoCRM extension (`.zip`) generator** — complete with **Kanban**, **Timeline / Gantt**, **Milestones**, **Billable Time Tracking**, **Collaborator Auto-Sync**, and a **Role- & ACL-Aware Chat & Voice Assistant**.

Designed for **EspoCRM 10.x+** (works on free self-hosted EspoCRM instances).

---

## What It Is

**EspoProject Studio** combines two things in one repo:

1. **A Web Studio (React + Express)** where you preview projects and tasks, sync live data from an EspoCRM instance via API Key, customize entity names/statuses/features, and generate a ready-to-install EspoCRM extension `.zip`.
2. **An Installable EspoCRM Extension Package** containing metadata, layouts, PHP hooks/repositories/controllers, a native **Timeline / Gantt view**, an **inline Add & Assign Task bar**, **global Admin AI Proxy settings**, and an **in-CRM Chat & Voice Assistant** that obeys each user's real EspoCRM roles and ACLs.

---

## Key Features

### Studio Workspace & Live EspoCRM Sync
- **One-Click Setup Wizard**: Connect directly to EspoCRM using an **API Key (`X-Api-Key`)** or Basic Auth (`Espo-Authorization`).
- **Pull Live CRM Records**: Imports active Users, Projects, Project Tasks, Accounts, Leads, Opportunities, Contacts, Cases, and project Stream notes.
- **Optional Two-Way Auto-Push**: Automatically pushes project creates/edits and task creates/edits/deletes (including dates, milestones, hours, and billable rates) back to EspoCRM.
- **4 Workspace Views**: `List`, `Kanban`, `Timeline / Gantt`, and `By Member`.
- **Project Templates**: Start quickly with pre-built templates (e.g., CRM Onboarding, E-Commerce Store Launch, Sprint Delivery).
- **Milestones & Time Tracking**: Track `startDate`, `isMilestone`, `loggedHours` (`+0.5h` / `+1h` quick log), `isBillable`, and `hourlyRate` with automatic totals.

### Generated EspoCRM Extension (`.zip`)
- **Custom Entities & Relationships**: Configurable `Project` and `ProjectTask` entities with Stream, Collaborators, Document attachments, and optional parent linking (`Account`, `Lead`, `Opportunity`, `Contact`, `Case`).
- **Server-Side Rollup Hook (`UpdateProjectProgress.php`)**: Automatically recalculates `totalTasks`, `openTasks`, `completedTasks`, `overdueTasks`, `totalEstimatedHours`, `progress`, milestone counts, logged hours, and billable totals on every task save or delete.
- **Auto-Promoted Collaborators & Activity Stream**: Assigning a user to a task automatically adds them as a Collaborator on the parent Project and logs a concise update to the Project Stream.
- **Inline Task Assignment**: Add and assign tasks right inside any Project's **Project Tasks** panel without switching screens.
- **Embedded Parent Panels**: Shows **Project Stream** and **Project Documents** directly inside every `ProjectTask` detail page.
- **Native Timeline / Gantt View inside EspoCRM**:
  - **List | Timeline** toggle inside every Project's **Project Tasks** panel.
  - **Timeline** button on both the **Projects** and **Project Tasks** list screens (with project filter, hide-completed toggle, and refresh).
  - Displays duration bars, rotated diamond milestone markers, Today dashed line, Launch Target line, overdue highlighting, and clickable links to tasks.

### Role- & ACL-Aware In-CRM Assistant (`assistant.js`)
- **Live Permission Enforcement**: Mirrors the signed-in EspoCRM user's own Roles, Teams, and ACL permissions across enabled CRM entities (does **not** rely on the Studio API key).
- **Built-in Local NLU + Optional Global Admin AI Proxy**:
  - Works 100% offline inside EspoCRM using built-in natural-language parsing.
  - **Global Admin Settings**: Configure one AI Proxy URL once under **Administration → CRM Assistant → CRM Assistant AI Proxy** so every logged-in user automatically gets Gemini-powered intent parsing via `/api/crm-assistant/interpret` (with automatic local fallback). Admins can also run **Test Connection** and choose whether users may override the URL individually.
- **CRM Workflows**:
  - Draft/log **Emails**, schedule **Meetings** and **Calls**, post **Notes** & Stream updates, and **log hours** on tasks.
  - Create, search, inspect, assign, update, complete, link, or delete (with confirmation) permitted records.
  - **Reply Quick-Action Chips & Undo Stack**: Every action includes inline buttons (`Undo`, `Open ...`, etc.).
- **Voice & Mobile Support**: Hands-free continuous voice loop (listens back after replying), floating launcher icon, custom assistant naming, natural greeting/filler handling, and responsive mobile drawer layout (`<= 600px`).

### Optional WhatsApp Bridge
- Supports connecting **Meta WhatsApp Cloud API** or **Twilio WhatsApp Sandbox** via `/api/whatsapp/webhook` with sender allowlisting and optional `wa.me` quick-launch button inside EspoCRM.

---

## Quick Start (Run Studio Locally)

### Prerequisites
- **Node.js 20+** and **npm**
- *(Optional)* A **Gemini API Key** for Studio Copilot, `/api/crm-assistant/interpret`, and WhatsApp AI replies
- *(Optional)* A self-hosted **EspoCRM** instance (`>= 10.0.0` recommended)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (never commit real secrets):
```bash
cp .env.example .env
```

| Variable | Required | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional | Enables Studio AI Copilot, `/api/crm-assistant/interpret`, and WhatsApp AI replies |
| `APP_URL` | Optional | Public URL of your deployed Studio server |
| `PORT` | Optional | HTTP port (default: `3000`) |
| `WHATSAPP_PROVIDER` | Optional | `meta` or `twilio` |
| `WHATSAPP_PHONE_NUMBER_ID` | Optional | Meta Cloud API Phone Number ID |
| `WHATSAPP_ACCESS_TOKEN` | Optional | Meta Cloud API access token |
| `WHATSAPP_VERIFY_TOKEN` | Optional | Meta webhook verify token |
| `WHATSAPP_APP_SECRET` | Optional | Meta webhook HMAC signing secret |
| `WHATSAPP_DISPLAY_NUMBER` | Optional | WhatsApp bot phone number shown for quick-launch links |
| `WHATSAPP_ALLOWED_NUMBERS` | Optional | Comma-separated E.164 phone numbers allowed to send commands |
| `WHATSAPP_TWILIO_ACCOUNT_SID` | Optional | Twilio Account SID (if using Twilio Sandbox) |
| `WHATSAPP_TWILIO_AUTH_TOKEN` | Optional | Twilio Auth Token |
| `WHATSAPP_TWILIO_FROM` | Optional | Twilio WhatsApp sender (e.g. `whatsapp:+14155238886`) |
| `ESPOCRM_BASE_URL` | Optional | Live EspoCRM base URL for the WhatsApp bridge |
| `ESPOCRM_API_KEY` | Optional | Live EspoCRM API key for the WhatsApp bridge |

### 3. Run in Development Mode
```bash
npm run dev
```
Open `http://localhost:3000`.

### 4. Production Build & Start
```bash
npm run build
npm start
```

---

## How to Use It with EspoCRM

### Step 1: Create an API User in EspoCRM (for Live Studio Sync)
1. In **EspoCRM**, go to **Administration → API Users → Create API User**.
2. Choose **Authentication Method: API Key**.
3. Assign a **Role** and **Teams** covering the entities you want Studio to read/write (e.g., Projects, Project Tasks, Users, Accounts, Leads, Opportunities, Contacts, Cases, Notes).
4. Save and copy the generated **API Key**.

> **Important:** Studio cannot install extensions, upload PHP files, run Clear Cache, or trigger Rebuild over an API key. Uploading the generated `.zip` is always a one-time manual step inside EspoCRM Administration.

### Step 2: Connect Studio via the Setup Wizard
1. Open Studio and click **Setup Wizard**.
2. Enter your EspoCRM URL and **API Key**, then click **Test Connection**.
3. Click **Pull Live CRM Data Now** to load your live records into Studio.
4. *(Optional)* Enable **Two-way auto-push edits back to EspoCRM**.
5. *(Optional)* Set your **Global Admin AI Proxy URL** (and whether users may override it). This value seeds EspoCRM's global setting on first install.

### Step 3: Download & Install the Extension in EspoCRM
1. Click **Download Extension .zip** in Studio.
2. Log in to **EspoCRM** as an **Administrator**.
3. Go to **Administration → Extensions → Upload**, select the `.zip`, and click **Install**.
   *(The built-in `AfterInstall.php` script automatically registers navigation tabs, seeds default AI Proxy settings if not already configured, and triggers a rebuild.)*
4. Run **Administration → Clear Cache** and **Administration → Rebuild**.
5. Hard-refresh your browser (`Ctrl + F5` / `Cmd + Shift + R`).

### Step 4: Configure Global AI Proxy for All Users (Optional)
1. In EspoCRM, go to **Administration → CRM Assistant → CRM Assistant AI Proxy**.
2. Toggle **Enable AI Proxy Mode for All Users** on and enter your Studio server URL (e.g. `https://your-studio-host.example`).
3. Click **Test Connection** to verify connectivity and confirm `GEMINI_API_KEY` is active on that server.
4. Leave **Allow individual users to override this URL** unchecked so your whole team shares one centrally managed setup, then click **Save for All Users**.
   *(Admins can also open this panel directly from the assistant drawer by clicking **Configure global AI Proxy for all users** or saying **"AI settings"**.)*

### Step 5: Open the Timeline / Gantt View
Inside EspoCRM:
- Open any **Project**, scroll to **Project Tasks**, and switch **List | Timeline**.
- Or open the **Projects** or **Project Tasks** list screen and click **Timeline** in the top menu bar.
- Or ask the in-CRM assistant: *"Open timeline"*.

---

## Live API Sync Scope

| Action in Studio | Synced Automatically to Live EspoCRM? |
| :--- | :--- |
| Test connection & detect entities | Yes (read-only) |
| Pull Users, Projects, Tasks, Accounts, Leads, Opportunities, Contacts, Cases, Stream Notes | Yes (read-only) |
| Create or edit a Project *(auto-push enabled)* | Yes (`POST` / `PUT`) |
| Create, edit, or delete a Task *(auto-push enabled)* | Yes (`POST` / `PUT` / `DELETE`) |
| Delete a Project | No (local Studio state only) |
| Add / remove Project Collaborators | No (local Studio state only) |
| Post Project Stream updates | No (local Studio state only) |
| Add / delete Project Documents | No (local Studio state only) |
| Add Team Members | No (local Studio state only) |
| Create standalone Accounts / Leads / Opportunities / Contacts / Cases | No (local Studio state only) |

---

## Example In-CRM Assistant Commands

- **Access & Help**: `"Show my roles and permissions"`, `"Help"`, `"AI settings"` (admin only)
- **Navigation**: `"Open Kanban"`, `"Open timeline"`, `"Open Calendar"`, `"Open Account Acme"`
- **Queries**: `"Any pending tasks for me?"`, `"Show overdue tasks"`, `"Show active projects"`, `"Is Livvent complete?"`
- **Project & Task Actions**: `"Create project Website Redesign"`, `"Create task Verify QA in Livvent"`, `"Complete task Verify QA"`, `"Assign task Verify QA to Marcus"`, `"Log 2.5 hours on task Verify QA"`
- **CRM Workflows**: `"Create lead Acme Corp email ops@acme.com"`, `"Update opportunity Acme amount to 45000"`, `"Draft email to ops@acme.com subject Status body Ready for QA"`, `"Schedule meeting Q1 Sync tomorrow 14:00"`, `"Add note on Livvent: Approved for launch"`
- **Safety**: `"Delete project Test"` (always asks confirmation), `"Undo"` (reverts the last supported change)

---

## Server API Endpoints

| Method & Path | Purpose |
| :--- | :--- |
| `POST /api/espocrm/test` | Verifies EspoCRM URL/API key and auto-detects entity keys |
| `POST /api/espocrm/pull` | Pulls live EspoCRM records into the Studio workspace |
| `POST /api/espocrm/push` | Pushes Project/Task creates, updates, and task deletes to EspoCRM |
| `GET /api/crm-assistant/health` | Lightweight CORS-enabled health check for Admin AI Proxy **Test Connection** |
| `POST /api/crm-assistant/interpret` | Optional Gemini-powered intent parser for the installed EspoCRM assistant |
| `POST /api/assistant/chat` | Studio AI Copilot endpoint |
| `GET / POST /api/whatsapp/webhook` | Optional Meta Cloud API / Twilio WhatsApp webhook |

---

## Project Structure

```text
.
├── server.ts                         # Express proxy server (EspoCRM API, AI Proxy, WhatsApp webhooks)
├── .env.example                      # Environment variable template (no real secrets)
├── src/
│   ├── App.tsx                       # Main app shell, state, live sync orchestration
│   ├── components/
│   │   ├── LiveWorkspace.tsx         # List, Kanban, Timeline/Gantt, and By Member views
│   │   ├── ExtensionConfigPanel.tsx  # Customize entities, statuses, AI Proxy, and feature flags
│   │   ├── PackageInspector.tsx      # Browse every generated extension file before downloading
│   │   ├── SetupWizardModal.tsx      # 3-step live EspoCRM API & export wizard
│   │   ├── AssistantDrawer.tsx       # Studio chat & voice assistant drawer
│   │   ├── WhatsAppConnectModal.tsx  # Optional WhatsApp bridge setup modal
│   │   ├── InstallGuide.tsx          # In-app EspoCRM installation instructions
│   │   └── Avatar.tsx                # User avatar helper
│   ├── data/
│   │   └── initialWorkspace.ts       # Default config, templates, and sample workspace records
│   ├── types/
│   │   └── espo.ts                   # Shared TypeScript interfaces
│   └── utils/
│       └── espoExtensionBuilder.ts   # Generates all 70+ extension files and exports the .zip
└── README.md
```

---

## Security Notes
- **SSRF Protection**: EspoCRM URLs are normalized and checked against private/loopback IP ranges server-side, with redirects disabled and request timeouts enforced.
- **Credentials**: Your EspoCRM API key is stored in browser `localStorage` and proxied per request through the backend; Basic Auth passwords are never persisted to `localStorage`.
- **Admin-Only Global Settings**: Custom `Settings` fields (`crmAssistantAiEnabled`, `crmAssistantAiProxyUrl`, `crmAssistantAllowUserOverride`) use EspoCRM's `default` visibility level so all logged-in users can read them while only **Administrators** can modify them.
- **In-CRM ACL Enforcement**: All actions taken by the EspoCRM assistant execute under the signed-in user's own session and EspoCRM permissions.

---

## Troubleshooting

- **Timeline button or panel doesn't appear after upgrading the extension:**
  Run **EspoCRM → Administration → Clear Cache**, then **Administration → Rebuild**, and do a hard browser refresh (`Ctrl + F5`).
- **AI Proxy "Test Connection" fails:**
  Verify the URL starts with `https://` (or `http://`), points to your running Studio server without a trailing path, and that `GEMINI_API_KEY` is set on the server.
- **Live sync returns 403 / empty records:**
  Check the **Role** and **Teams** assigned to your EspoCRM API User and ensure it has Read (and Create/Edit/Delete for auto-push) permissions on `Project` and `ProjectTask`.
- **Extension upload fails:**
  Confirm your EspoCRM version matches the minimum version configured in **Extension Builder** (default `>=10.0.0`, PHP `>=8.3`).

---

## Contributing
Issues and pull requests are welcome! Please run `npm run lint` and `npm run build` before opening a PR.

## License
MIT
