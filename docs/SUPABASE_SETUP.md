# SeatSync — Supabase Backend & Python Architecture Setup

This document explains how SeatSync connects pure HTML, CSS, and JavaScript on the client with the Python backend (`backend/app.py` + `backend/seat_engine.py`) and Supabase PostgreSQL.

## 1. Environment Variables

Copy `.env.example` to `.env` (or configure environment variables on the host):

- `VITE_SUPABASE_URL` (or `SUPABASE_URL`) — Your Supabase Project URL (`https://<project-ref>.supabase.co`).
- `VITE_SUPABASE_ANON_KEY` (or `VITE_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_ANON_KEY`) — Your Supabase public `anon` / publishable key.

> **Security Rule**: Never place `SUPABASE_SERVICE_ROLE_KEY` in frontend JavaScript or public `/api/config` responses. SeatSync keeps RLS strictly intact.

## 2. Database Migrations

Run the SQL migrations inside the **Supabase SQL Editor** (`supabase/migrations/`):

1. `supabase/migrations/202612030001_initial_schema.sql`
   - Creates `profiles`, `movies`, `cinemas`, `screens`, `seats`, `showtimes`, `bookings`, `booking_seats`, `seat_locks`, and `payments`.
   - Enforces unique constraints (`uq_active_booking_seat_per_showtime`, `uq_active_seat_lock_per_showtime`) and enables Supabase Realtime for `seat_locks` and `booking_seats`.
2. `supabase/migrations/202612030002_rls_and_rpcs.sql`
   - Enables Row Level Security on all 10 tables.
   - Allows anonymous/public reads on catalog/showtimes and `get_showtime_seat_availability`.
   - Enforces `auth.uid()` checks inside write RPCs (`acquire_seat_locks`, `release_seat_locks`, `create_booking_from_locks`, `get_my_bookings`).

## 3. Current Guest Mode & Auth Limitation

Authentication screens (`/auth`, `/account`, login, signup, password reset, and OAuth) have been removed for now per project instructions:
- Movie catalog, movie details, showtime inspection, seat availability reads, and Python group seat recommendations work without login.
- PostgreSQL write RPCs (`acquire_seat_locks`, `release_seat_locks`, `create_booking_from_locks`, and `get_my_bookings`) continue to enforce `auth.uid() IS NOT NULL` and are not bypassed.

## 4. Running the Python Application Server

Run `npm run dev` (or `python3 backend/app.py`), which serves:
- Pure HTML, CSS, JavaScript, vendor Supabase UMD bundle, and images from `public/` on port `3000`.
- Python seat recommendation endpoints (`/api/seats/recommend`, `/api/seats/recommend-for-showtime`).
- Revalidated booking bridge endpoints (`/api/bookings/lock`, `/api/bookings/release`, `/api/bookings/confirm`).
