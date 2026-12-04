-- SeatSync Stage 5: Row Level Security Policies & Atomic Booking RPC Functions

-- ------------------------------------------------------------------------------
-- Helper: Server-trusted Admin Role Check
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;

-- Prevent non-admin users from escalating their own role column on profiles
CREATE OR REPLACE FUNCTION public.guard_profile_role_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE_CHANGE: Only administrators can modify account roles.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_role ON public.profiles;
CREATE TRIGGER trg_guard_profile_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_role_update();

-- ------------------------------------------------------------------------------
-- Enable Row Level Security on all tables
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cinemas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showtimes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seat_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- RLS Policies: Profiles
-- ------------------------------------------------------------------------------
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- ------------------------------------------------------------------------------
-- RLS Policies: Public Catalogue (movies, cinemas, screens, seats, showtimes)
-- Read-only for public/authenticated users; writes strictly restricted to admin.
-- ------------------------------------------------------------------------------
CREATE POLICY "movies_select_active"
  ON public.movies FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_admin());

CREATE POLICY "movies_admin_write"
  ON public.movies FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "cinemas_select_active"
  ON public.cinemas FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_admin());

CREATE POLICY "cinemas_admin_write"
  ON public.cinemas FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "screens_select_active"
  ON public.screens FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_admin());

CREATE POLICY "screens_admin_write"
  ON public.screens FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "seats_select_active"
  ON public.seats FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_admin());

CREATE POLICY "seats_admin_write"
  ON public.seats FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "showtimes_select_scheduled"
  ON public.showtimes FOR SELECT
  TO anon, authenticated
  USING (status = 'scheduled' OR public.is_admin());

CREATE POLICY "showtimes_admin_write"
  ON public.showtimes FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ------------------------------------------------------------------------------
-- RLS Policies: Bookings, Booking Seats, Seat Locks, Payments
-- Users can ONLY read their own records. Direct client INSERT/UPDATE/DELETE is
-- denied so users cannot forge prices, mark seats booked, or alter payments.
-- ------------------------------------------------------------------------------
CREATE POLICY "bookings_select_own_or_admin"
  ON public.bookings FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "booking_seats_select_own_or_admin"
  ON public.booking_seats FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_seats.booking_id
        AND (b.user_id = auth.uid() OR public.is_admin())
    )
  );

-- Note: seat_locks SELECT policy only exposes a user's own locks directly;
-- aggregated seat availability for a showtime is served safely via RPC below
-- without exposing other users' user_id values.
CREATE POLICY "seat_locks_select_own_or_admin"
  ON public.seat_locks FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "payments_select_own_or_admin"
  ON public.payments FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- ------------------------------------------------------------------------------
-- RPC 1: Authoritative Showtime Seat Availability
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_showtime_seat_availability(p_showtime_id UUID)
RETURNS TABLE (
  seat_id UUID,
  row_label TEXT,
  seat_number INTEGER,
  seat_code TEXT,
  tier TEXT,
  base_price_cents INTEGER,
  effective_price_cents INTEGER,
  is_aisle BOOLEAN,
  is_accessible BOOLEAN,
  availability_status TEXT,
  locked_by_current_user BOOLEAN,
  lock_expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_screen_id UUID;
  v_multiplier NUMERIC(4,2);
  v_uid UUID := auth.uid();
BEGIN
  SELECT s.screen_id, s.price_multiplier
  INTO v_screen_id, v_multiplier
  FROM public.showtimes s
  WHERE s.id = p_showtime_id
    AND s.status = 'scheduled';

  IF v_screen_id IS NULL THEN
    RAISE EXCEPTION 'SHOWTIME_NOT_FOUND: Scheduled showtime does not exist.';
  END IF;

  RETURN QUERY
  SELECT
    st.id AS seat_id,
    st.row_label,
    st.seat_number,
    st.seat_code,
    st.tier,
    st.base_price_cents,
    ROUND(st.base_price_cents * v_multiplier)::INTEGER AS effective_price_cents,
    st.is_aisle,
    st.is_accessible,
    CASE
      WHEN EXISTS (
        SELECT 1
        FROM public.booking_seats bs
        WHERE bs.showtime_id = p_showtime_id
          AND bs.seat_id = st.id
          AND bs.status IN ('reserved', 'confirmed')
      ) THEN 'booked'
      WHEN EXISTS (
        SELECT 1
        FROM public.seat_locks sl
        WHERE sl.showtime_id = p_showtime_id
          AND sl.seat_id = st.id
          AND sl.status = 'active'
          AND sl.expires_at > now()
      ) THEN 'locked'
      ELSE 'available'
    END AS availability_status,
    COALESCE((
      SELECT (sl.user_id = v_uid)
      FROM public.seat_locks sl
      WHERE sl.showtime_id = p_showtime_id
        AND sl.seat_id = st.id
        AND sl.status = 'active'
        AND sl.expires_at > now()
      LIMIT 1
    ), false) AS locked_by_current_user,
    (
      SELECT sl.expires_at
      FROM public.seat_locks sl
      WHERE sl.showtime_id = p_showtime_id
        AND sl.seat_id = st.id
        AND sl.status = 'active'
        AND sl.expires_at > now()
      LIMIT 1
    ) AS lock_expires_at
  FROM public.seats st
  WHERE st.screen_id = v_screen_id
    AND st.is_active = true
  ORDER BY st.row_label, st.seat_number;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_showtime_seat_availability(UUID) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- RPC 2: Atomic Temporary Seat Locking
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.acquire_seat_locks(
  p_showtime_id UUID,
  p_seat_ids UUID[],
  p_ttl_seconds INTEGER DEFAULT 480
)
RETURNS TABLE (
  lock_id UUID,
  seat_id UUID,
  lock_token UUID,
  expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_screen_id UUID;
  v_starts_at TIMESTAMPTZ;
  v_sorted_seat_ids UUID[];
  v_valid_count INTEGER;
  v_lock_token UUID := gen_random_uuid();
  v_expires_at TIMESTAMPTZ;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required to lock seats.';
  END IF;

  IF p_ttl_seconds < 60 OR p_ttl_seconds > 900 THEN
    RAISE EXCEPTION 'INVALID_TTL: Lock duration must be between 60 and 900 seconds.';
  END IF;

  SELECT array_agg(DISTINCT sid ORDER BY sid)
  INTO v_sorted_seat_ids
  FROM unnest(p_seat_ids) AS sid;

  IF v_sorted_seat_ids IS NULL OR array_length(v_sorted_seat_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'EMPTY_SEATS: At least one seat must be selected.';
  END IF;

  IF array_length(v_sorted_seat_ids, 1) > 10 THEN
    RAISE EXCEPTION 'SEAT_LIMIT_EXCEEDED: Cannot lock more than 10 seats per transaction.';
  END IF;

  SELECT s.screen_id, s.starts_at
  INTO v_screen_id, v_starts_at
  FROM public.showtimes s
  WHERE s.id = p_showtime_id
    AND s.status = 'scheduled'
  FOR SHARE;

  IF v_screen_id IS NULL THEN
    RAISE EXCEPTION 'SHOWTIME_NOT_FOUND: Scheduled showtime does not exist.';
  END IF;

  IF v_starts_at <= now() THEN
    RAISE EXCEPTION 'SHOWTIME_STARTED: Seat locking is closed because the showtime has started.';
  END IF;

  -- Lock seat rows in deterministic sorted order to prevent deadlocks
  SELECT COUNT(*)
  INTO v_valid_count
  FROM (
    SELECT st.id
    FROM public.seats st
    WHERE st.id = ANY(v_sorted_seat_ids)
      AND st.screen_id = v_screen_id
      AND st.is_active = true
    ORDER BY st.id
    FOR UPDATE
  ) locked_seats;

  IF v_valid_count <> array_length(v_sorted_seat_ids, 1) THEN
    RAISE EXCEPTION 'INVALID_SEATS: One or more seats do not belong to this screen or are inactive.';
  END IF;

  -- Reject if any requested seat is already reserved or confirmed in booking_seats
  IF EXISTS (
    SELECT 1
    FROM public.booking_seats bs
    WHERE bs.showtime_id = p_showtime_id
      AND bs.seat_id = ANY(v_sorted_seat_ids)
      AND bs.status IN ('reserved', 'confirmed')
  ) THEN
    RAISE EXCEPTION 'SEAT_ALREADY_BOOKED: One or more selected seats are already booked.';
  END IF;

  -- Expire any stale locks on requested seats so expired locks never block new bookings
  UPDATE public.seat_locks sl
  SET status = 'expired',
      updated_at = now()
  WHERE sl.showtime_id = p_showtime_id
    AND sl.seat_id = ANY(v_sorted_seat_ids)
    AND sl.status = 'active'
    AND sl.expires_at <= now();

  -- Reject if any active non-expired lock belongs to another user
  IF EXISTS (
    SELECT 1
    FROM public.seat_locks sl
    WHERE sl.showtime_id = p_showtime_id
      AND sl.seat_id = ANY(v_sorted_seat_ids)
      AND sl.status = 'active'
      AND sl.expires_at > now()
      AND sl.user_id <> v_user_id
  ) THEN
    RAISE EXCEPTION 'SEAT_LOCKED_BY_OTHER: One or more selected seats are temporarily locked by another guest.';
  END IF;

  -- Release current user's existing active locks for this showtime on these seats before inserting fresh lock
  UPDATE public.seat_locks sl
  SET status = 'released',
      updated_at = now()
  WHERE sl.showtime_id = p_showtime_id
    AND sl.seat_id = ANY(v_sorted_seat_ids)
    AND sl.status = 'active'
    AND sl.user_id = v_user_id;

  v_expires_at := now() + make_interval(secs => p_ttl_seconds);

  RETURN QUERY
  INSERT INTO public.seat_locks (showtime_id, seat_id, user_id, lock_token, expires_at, status)
  SELECT p_showtime_id, sid, v_user_id, v_lock_token, v_expires_at, 'active'
  FROM unnest(v_sorted_seat_ids) AS sid
  RETURNING id AS lock_id, seat_locks.seat_id, seat_locks.lock_token, seat_locks.expires_at;
END;
$$;

GRANT EXECUTE ON FUNCTION public.acquire_seat_locks(UUID, UUID[], INTEGER) TO authenticated;

-- ------------------------------------------------------------------------------
-- RPC 3: Release Current User's Seat Locks
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_seat_locks(
  p_showtime_id UUID,
  p_seat_ids UUID[] DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_released_count INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.';
  END IF;

  UPDATE public.seat_locks
  SET status = 'released',
      updated_at = now()
  WHERE showtime_id = p_showtime_id
    AND user_id = v_user_id
    AND status = 'active'
    AND (p_seat_ids IS NULL OR seat_id = ANY(p_seat_ids));

  GET DIAGNOSTICS v_released_count = ROW_COUNT;
  RETURN v_released_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.release_seat_locks(UUID, UUID[]) TO authenticated;

-- ------------------------------------------------------------------------------
-- RPC 4: Atomic Booking Creation From Active Verified Locks
-- Creates pending_payment booking + booking_seats using trusted DB prices.
-- Confirmed status is only granted after server-side payment verification.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_booking_from_locks(
  p_showtime_id UUID,
  p_seat_ids UUID[],
  p_lock_token UUID DEFAULT NULL
)
RETURNS TABLE (
  booking_id UUID,
  booking_reference TEXT,
  total_amount_cents INTEGER,
  currency TEXT,
  status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_screen_id UUID;
  v_starts_at TIMESTAMPTZ;
  v_multiplier NUMERIC(4,2);
  v_sorted_seat_ids UUID[];
  v_valid_seat_count INTEGER;
  v_active_lock_count INTEGER;
  v_total_cents INTEGER;
  v_booking_id UUID;
  v_booking_ref TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required to create a booking.';
  END IF;

  SELECT array_agg(DISTINCT sid ORDER BY sid)
  INTO v_sorted_seat_ids
  FROM unnest(p_seat_ids) AS sid;

  IF v_sorted_seat_ids IS NULL OR array_length(v_sorted_seat_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'EMPTY_SEATS: At least one seat must be selected.';
  END IF;

  -- Verify showtime
  SELECT s.screen_id, s.starts_at, s.price_multiplier
  INTO v_screen_id, v_starts_at, v_multiplier
  FROM public.showtimes s
  WHERE s.id = p_showtime_id
    AND s.status = 'scheduled'
  FOR SHARE;

  IF v_screen_id IS NULL THEN
    RAISE EXCEPTION 'SHOWTIME_NOT_FOUND: Scheduled showtime does not exist.';
  END IF;

  IF v_starts_at <= now() THEN
    RAISE EXCEPTION 'SHOWTIME_STARTED: Booking closed because the showtime has already started.';
  END IF;

  -- Verify seats belong to this screen and compute trusted total from DB prices
  SELECT COUNT(*), COALESCE(SUM(ROUND(st.base_price_cents * v_multiplier)::INTEGER), 0)
  INTO v_valid_seat_count, v_total_cents
  FROM public.seats st
  WHERE st.id = ANY(v_sorted_seat_ids)
    AND st.screen_id = v_screen_id
    AND st.is_active = true;

  IF v_valid_seat_count <> array_length(v_sorted_seat_ids, 1) THEN
    RAISE EXCEPTION 'INVALID_SEATS: Requested seats do not belong to the showtime screen.';
  END IF;

  -- Lock and verify active, unexpired seat locks owned by this user
  SELECT COUNT(*)
  INTO v_active_lock_count
  FROM (
    SELECT sl.id
    FROM public.seat_locks sl
    WHERE sl.showtime_id = p_showtime_id
      AND sl.seat_id = ANY(v_sorted_seat_ids)
      AND sl.user_id = v_user_id
      AND sl.status = 'active'
      AND sl.expires_at > now()
      AND (p_lock_token IS NULL OR sl.lock_token = p_lock_token)
    ORDER BY sl.seat_id
    FOR UPDATE
  ) locked_rows;

  IF v_active_lock_count <> array_length(v_sorted_seat_ids, 1) THEN
    RAISE EXCEPTION 'LOCK_INVALID_OR_EXPIRED: Active seat locks owned by your account are required and must not be expired.';
  END IF;

  -- Prevent duplicate bookings
  IF EXISTS (
    SELECT 1
    FROM public.booking_seats bs
    WHERE bs.showtime_id = p_showtime_id
      AND bs.seat_id = ANY(v_sorted_seat_ids)
      AND bs.status IN ('reserved', 'confirmed')
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_BOOKING: One or more seats are already booked for this showtime.';
  END IF;

  v_booking_ref := 'SS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.bookings (
    booking_reference,
    user_id,
    showtime_id,
    status,
    total_amount_cents,
    currency
  )
  VALUES (
    v_booking_ref,
    v_user_id,
    p_showtime_id,
    'pending_payment',
    v_total_cents,
    'USD'
  )
  RETURNING id INTO v_booking_id;

  INSERT INTO public.booking_seats (
    booking_id,
    showtime_id,
    seat_id,
    price_cents,
    status
  )
  SELECT
    v_booking_id,
    p_showtime_id,
    st.id,
    ROUND(st.base_price_cents * v_multiplier)::INTEGER,
    'reserved'
  FROM public.seats st
  WHERE st.id = ANY(v_sorted_seat_ids);

  -- Consume active locks atomically
  UPDATE public.seat_locks
  SET status = 'consumed',
      updated_at = now()
  WHERE showtime_id = p_showtime_id
    AND seat_id = ANY(v_sorted_seat_ids)
    AND user_id = v_user_id
    AND status = 'active';

  RETURN QUERY
  SELECT v_booking_id, v_booking_ref, v_total_cents, 'USD'::TEXT, 'pending_payment'::TEXT;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_booking_from_locks(UUID, UUID[], UUID) TO authenticated;

-- ------------------------------------------------------------------------------
-- RPC 5: Trusted Server-Only Payment Confirmation (service_role only)
-- Never callable directly from browser clients.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_booking_payment(
  p_booking_id UUID,
  p_payment_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking_amount INTEGER;
  v_payment_amount INTEGER;
  v_payment_status TEXT;
BEGIN
  SELECT total_amount_cents
  INTO v_booking_amount
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF v_booking_amount IS NULL THEN
    RAISE EXCEPTION 'BOOKING_NOT_FOUND';
  END IF;

  SELECT amount_cents, status
  INTO v_payment_amount, v_payment_status
  FROM public.payments
  WHERE id = p_payment_id
    AND booking_id = p_booking_id
  FOR UPDATE;

  IF v_payment_status <> 'verified' OR v_payment_amount <> v_booking_amount THEN
    RAISE EXCEPTION 'PAYMENT_NOT_VERIFIED';
  END IF;

  UPDATE public.bookings
  SET status = 'confirmed',
      confirmed_at = COALESCE(confirmed_at, now()),
      updated_at = now()
  WHERE id = p_booking_id
    AND status = 'pending_payment';

  UPDATE public.booking_seats
  SET status = 'confirmed',
      updated_at = now()
  WHERE booking_id = p_booking_id
    AND status = 'reserved';
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_booking_payment(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_booking_payment(UUID, UUID) TO service_role;

-- ------------------------------------------------------------------------------
-- RPC 6: Authenticated User Booking History
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_bookings()
RETURNS TABLE (
  booking_id UUID,
  booking_reference TEXT,
  booking_status TEXT,
  total_amount_cents INTEGER,
  currency TEXT,
  created_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  showtime_id UUID,
  starts_at TIMESTAMPTZ,
  movie_slug TEXT,
  movie_title TEXT,
  cinema_name TEXT,
  cinema_city TEXT,
  screen_name TEXT,
  screen_format TEXT,
  seat_codes TEXT[],
  payment_status TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    b.id AS booking_id,
    b.booking_reference,
    b.status AS booking_status,
    b.total_amount_cents,
    b.currency,
    b.created_at,
    b.confirmed_at,
    sh.id AS showtime_id,
    sh.starts_at,
    m.slug AS movie_slug,
    m.title AS movie_title,
    c.name AS cinema_name,
    c.city AS cinema_city,
    sc.name AS screen_name,
    sc.format AS screen_format,
    ARRAY(
      SELECT st.seat_code
      FROM public.booking_seats bs
      JOIN public.seats st ON st.id = bs.seat_id
      WHERE bs.booking_id = b.id
      ORDER BY st.row_label, st.seat_number
    ) AS seat_codes,
    COALESCE((
      SELECT p.status
      FROM public.payments p
      WHERE p.booking_id = b.id
      ORDER BY p.created_at DESC
      LIMIT 1
    ), 'unpaid') AS payment_status
  FROM public.bookings b
  JOIN public.showtimes sh ON sh.id = b.showtime_id
  JOIN public.movies m ON m.id = sh.movie_id
  JOIN public.screens sc ON sc.id = sh.screen_id
  JOIN public.cinemas c ON c.id = sc.cinema_id
  WHERE b.user_id = auth.uid()
  ORDER BY sh.starts_at DESC, b.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_bookings() TO authenticated;
