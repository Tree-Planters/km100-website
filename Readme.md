# KM100 Website

Official website, online pre-registration portal, and admin dashboard for KM100 Skills and Training Center, Inc., built with Next.js, TypeScript, Tailwind CSS, and Prisma (PostgreSQL).

## Prerequisites

- Node.js (v20 or later recommended) and npm
- A PostgreSQL database (such as Supabase)

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and fill in your values (database URLs, SMTP email credentials, public URLs, and admin login settings):

   ```bash
   cp .env.example .env
   ```

3. Push the Prisma schema to your database:

   ```bash
   npm run db:push
   ```

## Running the App

Start the development server at `http://localhost:3000`:

```bash
npm run dev
```

Build and run for production:

```bash
npm run build
npm run start
```

## Useful Commands

- `npm run lint` — Run Next.js linting
- `npm run db:generate` — Regenerate the Prisma client
- `npm run db:migrate` — Run database migrations in development
- `npm run db:studio` — Open Prisma Studio to view and manage database records
