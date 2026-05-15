# Resort Admin Dashboard

A Next.js admin dashboard for resort management, built with TypeScript and Supabase.

## Features

- Guest (hóspede) management with notes and tags
- Room (quarto) and reservation (reserva) management
- Payment tracking with reporting and KPI dashboards
- Automated WhatsApp integration via n8n
- Role-based authentication (admin / operator)

## Tech Stack

- **Framework**: Next.js 16 (App Router)
- **Language**: TypeScript
- **Backend**: Supabase (PostgreSQL + Auth)
- **UI**: Radix UI + Tailwind CSS
- **Forms**: React Hook Form + Zod
- **Charts**: Recharts

## Getting Started

```bash
npm install
cp .env.example .env.local
# Fill in your Supabase credentials
npm run dev
```

## Running Tests

```bash
npm test
```

Tests cover the pure business-logic layer (`lib/reports-utils.ts`) and can run without a live Supabase instance.

## Database

Apply `supabase/resort_schema.sql` in your Supabase project's SQL editor to create all tables.

## License

MIT
