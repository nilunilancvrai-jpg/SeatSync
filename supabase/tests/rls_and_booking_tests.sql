-- SeatSync Stage 5: PostgreSQL RLS, Locking & Atomic Booking Verification Script
-- Run inside a transaction (BEGIN; ... ROLLBACK;) in Supabase SQL Editor on non-production data.

BEGIN;

DO $$
DECLARE
  v_user_a UUID := gen_random_uuid();
  v_user_b UUID := gen_random_uuid();
  v_movie_id UUID;
  v_cinema_id UUID;
  v_screen_id UUID;
  v_seat_1 UUID;
  v_seat_2 UUID;
  v_showtime_id UUID;
  v_lock_token UUID;
  v_booking_id UUID;
  v_count INTEGER;
BEGIN
  -- 1. Seed isolated test auth users (auto-creates profiles via trigger)
  INSERT INTO auth.users (id, email, aud, role)
  VALUES
    (v_user_a, 'isolated-test-a@seatsync.local', 'authenticated', 'authenticated'),
    (v_user_b, 'isolated-test-b@seatsync.local', 'authenticated', 'authenticated');

  -- 2. Seed isolated movie, cinema, screen, seats, showtime
  INSERT INTO public.movies (slug, title, description, primary_genre, language, duration_minutes, director)
  VALUES ('test-film-' || substr(v_user_a::text, 1, 6), 'Isolation Test Film', 'Test', 'Drama', 'English', 120, 'Test Director')
  RETURNING id INTO v_movie_id;

  INSERT INTO public.cinemas (slug, name, city, address)
  VALUES ('test-cinema-' || substr(v_user_a::text, 1, 6), 'Test Cinema', 'Test City', '123 Test St')
  RETURNING id INTO v_cinema_id;

  INSERT INTO public.screens (cinema_id, name, format, total_rows, total_cols)
  VALUES (v_cinema_id, 'Screen 1', 'IMAX Laser', 5, 10)
  RETURNING id INTO v_screen_id;

  INSERT INTO public.seats (screen_id, row_label, seat_number, seat_code, tier, base_price_cents)
  VALUES (v_screen_id, 'A', 1, 'A1', 'standard', 1500)
  RETURNING id INTO v_seat_1;

  INSERT INTO public.seats (screen_id, row_label, seat_number, seat_code, tier, base_price_cents)
  VALUES (v_screen_id, 'A', 2, 'A2', 'premium', 2200)
  RETURNING id INTO v_seat_2;

  INSERT INTO public.showtimes (movie_id, screen_id, starts_at, ends_at, price_multiplier)
  VALUES (v_movie_id, v_screen_id, now() + interval '2 days', now() + interval '2 days 2 hours', 1.00)
  RETURNING id INTO v_showtime_id;

  -- 3. Test User A acquires lock on Seat 1 & Seat 2
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT lock_token INTO v_lock_token
  FROM public.acquire_seat_locks(v_showtime_id, ARRAY[v_seat_1, v_seat_2], 300)
  LIMIT 1;

  IF v_lock_token IS NULL THEN
    RAISE EXCEPTION 'TEST_FAILED: User A failed to acquire seat locks.';
  END IF;

  -- 4. Test Concurrent Lock Rejection: User B cannot lock Seat 1 while User A holds active lock
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  BEGIN
    PERFORM public.acquire_seat_locks(v_showtime_id, ARRAY[v_seat_1], 300);
    RAISE EXCEPTION 'TEST_FAILED: User B unexpectedly locked seat held by User A.';
  EXCEPTION
    WHEN OTHERS THEN
      IF position('SEAT_LOCKED_BY_OTHER' IN SQLERRM) = 0 THEN
        RAISE;
      END IF;
  END;

  -- 5. Test Lock Expiry: Expire lock and verify User B CAN now lock Seat 1
  UPDATE public.seat_locks
  SET expires_at = now() - interval '10 seconds'
  WHERE showtime_id = v_showtime_id AND seat_id = v_seat_1;

  -- User A attempting to book with expired lock must fail
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  BEGIN
    PERFORM public.create_booking_from_locks(v_showtime_id, ARRAY[v_seat_1], v_lock_token);
    RAISE EXCEPTION 'TEST_FAILED: Booking succeeded with expired lock.';
  EXCEPTION
    WHEN OTHERS THEN
      IF position('LOCK_INVALID_OR_EXPIRED' IN SQLERRM) = 0 THEN
        RAISE;
      END IF;
  END;

  -- User B locks expired Seat 1 and completes atomic booking
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  SELECT lock_token INTO v_lock_token
  FROM public.acquire_seat_locks(v_showtime_id, ARRAY[v_seat_1], 300)
  LIMIT 1;

  SELECT booking_id INTO v_booking_id
  FROM public.create_booking_from_locks(v_showtime_id, ARRAY[v_seat_1], v_lock_token);

  IF v_booking_id IS NULL THEN
    RAISE EXCEPTION 'TEST_FAILED: Atomic booking creation failed.';
  END IF;

  -- 6. Test Duplicate Booking Prevention on Seat 1
  BEGIN
    PERFORM public.acquire_seat_locks(v_showtime_id, ARRAY[v_seat_1], 300);
    RAISE EXCEPTION 'TEST_FAILED: Duplicate lock allowed on already booked seat.';
  EXCEPTION
    WHEN OTHERS THEN
      IF position('SEAT_ALREADY_BOOKED' IN SQLERRM) = 0 THEN
        RAISE;
      END IF;
  END;

  -- 7. Test Atomic Booking Rollback:
  -- User A locks Seat 2, then tries to atomically book [Seat 2, Seat 1 (already booked)].
  -- Entire transaction must fail, creating 0 new bookings for User A and leaving Seat 2 lock active.
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  SELECT lock_token INTO v_lock_token
  FROM public.acquire_seat_locks(v_showtime_id, ARRAY[v_seat_2], 300)
  LIMIT 1;

  BEGIN
    PERFORM public.create_booking_from_locks(v_showtime_id, ARRAY[v_seat_2, v_seat_1], v_lock_token);
    RAISE EXCEPTION 'TEST_FAILED: Partial booking succeeded when one seat was invalid/booked.';
  EXCEPTION
    WHEN OTHERS THEN
      IF position('LOCK_INVALID_OR_EXPIRED' IN SQLERRM) = 0 AND position('DUPLICATE_BOOKING' IN SQLERRM) = 0 THEN
        RAISE;
      END IF;
  END;

  SELECT COUNT(*) INTO v_count
  FROM public.seat_locks
  WHERE showtime_id = v_showtime_id
    AND seat_id = v_seat_2
    AND user_id = v_user_a
    AND status = 'active';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'TEST_FAILED: Atomic rollback did not preserve Seat 2 lock state.';
  END IF;

  -- 8. Verify User A sees 0 bookings via get_my_bookings() (Booking Ownership Isolation)
  SELECT COUNT(*) INTO v_count FROM public.get_my_bookings();
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'TEST_FAILED: User A could see User B booking or rolled-back booking.';
  END IF;

  -- 9. Verify Profile Role Escalation Blocked
  BEGIN
    UPDATE public.profiles SET role = 'admin' WHERE id = v_user_a;
    RAISE EXCEPTION 'TEST_FAILED: Non-admin escalated own role.';
  EXCEPTION
    WHEN OTHERS THEN
      IF position('FORBIDDEN_ROLE_CHANGE' IN SQLERRM) = 0 THEN
        RAISE;
      END IF;
  END;

  -- 10. Verify Direct Client Writes to bookings/payments Rejected Under Authenticated Role
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    INSERT INTO public.bookings (booking_reference, user_id, showtime_id, total_amount_cents)
    VALUES ('SS-FORGED01', v_user_a, v_showtime_id, 0);
    RAISE EXCEPTION 'TEST_FAILED: Direct client INSERT into bookings was permitted by RLS.';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    UPDATE public.payments SET status = 'verified' WHERE booking_id = v_booking_id;
    RAISE EXCEPTION 'TEST_FAILED: Direct client UPDATE on payments was permitted by RLS.';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;
  EXECUTE 'RESET ROLE';
END $$;

ROLLBACK;
