-- SeatSync Stage 5: Initial PostgreSQL Schema
-- Tables: profiles, movies, cinemas, screens, seats, showtimes, bookings, booking_seats, seat_locks, payments

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. PROFILES (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically create a customer profile when a new Supabase Auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), ''),
    'customer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. MOVIES
CREATE TABLE IF NOT EXISTS public.movies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  genres TEXT[] NOT NULL DEFAULT '{}',
  primary_genre TEXT NOT NULL,
  language TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
  formats TEXT[] NOT NULL DEFAULT '{}',
  director TEXT NOT NULL,
  cast_credits JSONB NOT NULL DEFAULT '[]'::jsonb,
  certification TEXT CHECK (certification IN ('G', 'PG', 'PG-13', 'R') OR certification IS NULL),
  release_year INTEGER NOT NULL CHECK (release_year >= 1900),
  poster_url TEXT NOT NULL,
  backdrop_url TEXT NOT NULL,
  acoustic_spec TEXT NOT NULL DEFAULT '',
  is_trending BOOLEAN NOT NULL DEFAULT false,
  is_popular BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_movies_updated_at
  BEFORE UPDATE ON public.movies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_movies_active_slug ON public.movies (slug) WHERE is_active = true;

-- 3. CINEMAS
CREATE TABLE IF NOT EXISTS public.cinemas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT NOT NULL,
  amenities TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_cinemas_updated_at
  BEFORE UPDATE ON public.cinemas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_cinemas_city_active ON public.cinemas (city) WHERE is_active = true;

-- 4. SCREENS (Belongs to a specific cinema)
CREATE TABLE IF NOT EXISTS public.screens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cinema_id UUID NOT NULL REFERENCES public.cinemas(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('IMAX Laser', 'Dolby Cinema', 'Standard')),
  total_rows INTEGER NOT NULL CHECK (total_rows > 0),
  total_cols INTEGER NOT NULL CHECK (total_cols > 0),
  layout_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_screens_cinema_name UNIQUE (cinema_id, name)
);

CREATE TRIGGER trg_screens_updated_at
  BEFORE UPDATE ON public.screens
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_screens_cinema_id ON public.screens (cinema_id);

-- 5. SEATS (Physical seat belongs to a specific screen)
CREATE TABLE IF NOT EXISTS public.seats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  screen_id UUID NOT NULL REFERENCES public.screens(id) ON DELETE CASCADE,
  row_label TEXT NOT NULL,
  seat_number INTEGER NOT NULL CHECK (seat_number > 0),
  seat_code TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('standard', 'premium', 'recliner', 'accessible')),
  base_price_cents INTEGER NOT NULL CHECK (base_price_cents >= 0),
  is_aisle BOOLEAN NOT NULL DEFAULT false,
  is_accessible BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_seats_screen_row_num UNIQUE (screen_id, row_label, seat_number),
  CONSTRAINT uq_seats_screen_code UNIQUE (screen_id, seat_code)
);

CREATE TRIGGER trg_seats_updated_at
  BEFORE UPDATE ON public.seats
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_seats_screen_id ON public.seats (screen_id);

-- 6. SHOWTIMES (References movie and screen)
CREATE TABLE IF NOT EXISTS public.showtimes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  movie_id UUID NOT NULL REFERENCES public.movies(id) ON DELETE RESTRICT,
  screen_id UUID NOT NULL REFERENCES public.screens(id) ON DELETE RESTRICT,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  price_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.00 CHECK (price_multiplier > 0),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_showtime_window CHECK (ends_at > starts_at),
  CONSTRAINT uq_showtimes_screen_start UNIQUE (screen_id, starts_at)
);

CREATE TRIGGER trg_showtimes_updated_at
  BEFORE UPDATE ON public.showtimes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_showtimes_movie_start ON public.showtimes (movie_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_showtimes_screen_start ON public.showtimes (screen_id, starts_at);

-- 7. BOOKINGS (Belongs to authenticated user and showtime)
CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  showtime_id UUID NOT NULL REFERENCES public.showtimes(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired', 'refunded')),
  total_amount_cents INTEGER NOT NULL CHECK (total_amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  confirmed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_bookings_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_bookings_user_created ON public.bookings (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_showtime ON public.bookings (showtime_id);

-- 8. BOOKING SEATS (Prevents double-booking the same seat for the same showtime)
CREATE TABLE IF NOT EXISTS public.booking_seats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  showtime_id UUID NOT NULL REFERENCES public.showtimes(id) ON DELETE RESTRICT,
  seat_id UUID NOT NULL REFERENCES public.seats(id) ON DELETE RESTRICT,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  status TEXT NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'confirmed', 'released')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_booking_seats_booking_seat UNIQUE (booking_id, seat_id)
);

CREATE TRIGGER trg_booking_seats_updated_at
  BEFORE UPDATE ON public.booking_seats
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Partial unique index: a seat cannot have >1 active/reserved/confirmed booking for the same showtime
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_booking_seat_per_showtime
  ON public.booking_seats (showtime_id, seat_id)
  WHERE status IN ('reserved', 'confirmed');

CREATE INDEX IF NOT EXISTS idx_booking_seats_booking_id ON public.booking_seats (booking_id);

-- 9. SEAT LOCKS (Temporary server-authoritative locks per showtime + seat)
CREATE TABLE IF NOT EXISTS public.seat_locks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  showtime_id UUID NOT NULL REFERENCES public.showtimes(id) ON DELETE CASCADE,
  seat_id UUID NOT NULL REFERENCES public.seats(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lock_token UUID NOT NULL DEFAULT gen_random_uuid(),
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'consumed', 'released', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_seat_locks_updated_at
  BEFORE UPDATE ON public.seat_locks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Partial unique index: at most 1 active lock per seat per showtime
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_seat_lock_per_showtime
  ON public.seat_locks (showtime_id, seat_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_seat_locks_showtime_active
  ON public.seat_locks (showtime_id, expires_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_seat_locks_user_active
  ON public.seat_locks (user_id, showtime_id)
  WHERE status = 'active';

-- 10. PAYMENTS (Server-verified payment records; never stores card details)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL,
  provider_order_id TEXT UNIQUE,
  provider_payment_id TEXT UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'pending', 'verified', 'failed', 'refunded')),
  raw_webhook_event_id TEXT UNIQUE,
  verified_at TIMESTAMPTZ,
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON public.payments (booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON public.payments (user_id);

-- Enable Supabase Realtime notifications on lock and booking_seat changes
ALTER PUBLICATION supabase_realtime ADD TABLE public.seat_locks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.booking_seats;
