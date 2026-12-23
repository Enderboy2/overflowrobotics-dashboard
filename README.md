# Overflow Dashboard

Internal dashboard for Overflow Robotics: tasks, projects, calendar, people, finance, and inventory, all in one place. It lives at `dashboard.overflowrobotics.com`.

## What's inside

Overflow runs three parts: the **ROV team** (Mechanical, Hardware, Software), **Tech in Schools (TIS)**, and **Industry**. **Media** serves all three. Everything shares one task system, one calendar and one set of books.

| Area | What it does |
|---|---|
| **Home** | Your focus list, your TIS sessions and reports due, approvals waiting on you, team pulse, upcoming events. |
| **Tasks** | List, Board, Calendar and Timeline views across every unit and project. You get filters, grouping, saved views, bulk edit, CSV export, subtasks, dependencies, time tracking, comments and attachments. |
| **ROV team** | A page per unit, plus ROV projects with progress, budget and linked spending. |
| **TIS** | Schools, each with its own payment plan, a lead instructor and assistants. Instructors can work at several schools, each with their own hourly rate there. Also includes the curriculum (lessons with duration, objectives, materials and a content link) and classes (student *counts* only). There's weekly scheduling that follows the curriculum, and session reports. **Marking a session delivered books each instructor's pay and the school's charge.** The CFO pays instructors from **Payroll**. Instructors see their own earnings. |
| **Certificates** | Issue a class's certificates in one go and print them or save as PDF. Each one has a unique code and QR code. Anyone can verify it at `/verify` without logging in. Student names are never stored, only a salted fingerprint that can confirm a name. |
| **Industry** | Clients (factories) and a project pipeline with phases you can rename. Each project has a brainstorm board (ideas scored on feasibility and impact, with votes, that can be turned into tasks), site visit and decision notes, deployed devices with service dates, tasks, and payment milestones tied to phases. |
| **Meetings** | Schedule meetings with a Meet or Zoom link, invite people or whole groups, and collect RSVPs. Each meeting has an agenda, shared notes, attendance and action items. Repeating series are supported. Invites and reminders arrive in the dashboard, as push notifications and by email (with a calendar invite). |
| **Media coverage** | Leads request coverage for any event or TIS session. Media members say "I can / maybe / can't". The Media head assigns from the people who can, and anyone assigned can drop out with a reason, which re-opens the slot and alerts the head. |
| **Availability** | Everyone can say "can't attend" on calendar events. TIS instructors can say "I can't make it" on a session, which alerts their school lead and the TIS heads so they can find a replacement. |
| **Partnerships (TIS PR)** | A pipeline of schools you want to work with: Lead → Contacted → Meeting → Proposal → Negotiating → Partner / Lost. Each school has an owner, follow-up dates (with overdue alerts), a contact log (calls, visits, emails), meetings with the school, and expected students and value. Winning a school makes it an active TIS school and tells the TIS heads to set it up. |
| **Finance** | Money is tagged by division (ROV, TIS, Industry, Media, General), so each part has its own income, spending, net and budget. Includes accounts (bank, cash box, InstaPay) with balances, and transfers between accounts or divisions. **Expected income** covers school charges, industry milestones and sponsor installments, with "mark received". There's a forecast for the coming months, purchase requests (head → CEO/CFO/Operations → ordered, which books the expense → received, which can add the items to inventory), reimbursements, budgets and income targets per division, and sponsors. |
| **Inventory, People, Calendar, Inbox, Admin** | As before. Admin now sets executive roles, subhead titles and teaching rates. |

Press `⌘K` / `Ctrl+K` anywhere to search or jump. Press `C` to create a task.

## Roles

- **Member** can see tasks, work on what's assigned to them, request purchases, and see their own sessions, earnings and reimbursements.
- **Head / Subhead** (per unit; subheads can carry a title like "Control" or "Vision") manages their unit's tasks and inventory, gives first approval on purchases, and sees their division's money. They can also enroll people into units they lead (**Add person** on the unit page or People), as members or, in TIS, as PR. Making someone a head or subhead, or giving finance access, stays with admins and executives. TIS heads manage schools, curriculum and schedules. A school's **lead instructor** can schedule and deliver sessions at that school. Industry heads manage clients and projects, and a project's lead can move it through phases.
- **Media head** assigns coverage for any event or TIS session.
- **PR** (a TIS role set in Admin) manages the school partnerships pipeline. PR can't see payroll or change billing.
- **CEO, CFO, Operations** can manage everything, give the final approval on purchases, see all money, and pay instructors. They also manage accounts on the Admin page.
- **Site admin** is the same as above, plus the ability to grant admin to others.

## Deploy (about 15 minutes)

1. **Push this folder to a private GitHub repo**, for example `Enderboy2/overflow-dashboard`.
2. **Create the Vercel project.** Go to [vercel.com](https://vercel.com) → *Add New → Project* → import the repo. Don't deploy yet.
3. **Add a database.** In the project → *Storage* → *Create Database* → **Neon** (free tier) → connect it to the project. This sets `DATABASE_URL` for you.
4. **Add environment variables** (*Settings → Environment Variables*):
   - `ADMIN_EMAIL`: your email
   - `ADMIN_NAME`: your name
   - `ADMIN_PASSWORD`: a strong password you'll use for the first login
5. **Deploy.** The build runs the database migrations, creates the four subteams, and creates your admin account.
6. **Connect the subdomain.** In Vercel go to *Settings → Domains* → add `dashboard.overflowrobotics.com`. Vercel shows a **CNAME** record. Add it wherever `overflowrobotics.com`'s DNS is managed (if it's Netlify DNS: *Domains → overflowrobotics.com → DNS settings → Add new record*):
   - Type `CNAME`, name `dashboard`, value: the target Vercel shows you (usually `cname.vercel-dns.com`)
   - HTTPS is issued automatically within a few minutes.
7. **Sign in**, then open **Admin → Add member** for each person. Each new account gets a temporary password and a ready-to-paste message to send them. They choose their own password on first login.

After the first deploy you can delete `ADMIN_PASSWORD` from Vercel. The admin is only created when it doesn't already exist.

## Local development

```bash
npm install
npm run dev
```

Without `DATABASE_URL`, the app runs on an embedded in-memory Postgres (PGlite) seeded with demo data. The data resets when the server restarts.

Demo logins (local only): `admin@overflowrobotics.com` / `overflow-dev`. Members such as `omar@overflowrobotics.com` (Software head) or `karim@overflowrobotics.com` (member) use `member-dev`.

To work against the real database, put `DATABASE_URL` in `.env.local`.

## Changing the schema

Edit `src/db/schema.ts`, then run `npm run db:generate` and commit the new file in `drizzle/`. The next deploy applies it automatically.

## Stack

Next.js 15 (App Router, server actions), Postgres with Drizzle ORM, Tailwind CSS v4, Radix primitives, and lucide icons. Sessions are httpOnly cookies backed by the database, and passwords are hashed with bcrypt. Files and receipts (up to 5 MB) are stored in Postgres, so there is no extra storage service to set up.
