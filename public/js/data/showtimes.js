/**
 * Curated cinema, screen, and showtime schedules + auditorium layout generator.
 * Stored purely in frontend state (no database or auth required).
 */

const VENUES = [
  {
    cinemaName: 'SeatSync Metreon Flagship',
    city: 'San Francisco',
    screenName: 'Screen 1 · IMAX Laser',
    timeLabel: '4:15 PM',
    dayOffset: 0,
    priceMultiplier: 1.0,
  },
  {
    cinemaName: 'SeatSync Pacific Dolby Hall',
    city: 'Seattle',
    screenName: 'Screen 4 · Dolby Atmos',
    timeLabel: '7:30 PM',
    dayOffset: 0,
    priceMultiplier: 1.15,
  },
  {
    cinemaName: 'SeatSync Barton Creek Cinema',
    city: 'Austin',
    screenName: 'Screen 7 · Standard Digital',
    timeLabel: '10:15 PM',
    dayOffset: 1,
    priceMultiplier: 0.9,
  },
];

function formatFutureDate(dayOffset) {
  const dt = new Date();
  dt.setDate(dt.getDate() + dayOffset);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getShowtimesForMovie(movie) {
  if (!movie) return [];
  return VENUES.map((venue, idx) => {
    const format = movie.formats[idx % movie.formats.length] || movie.primaryFormat;
    const dateLabel = formatFutureDate(venue.dayOffset);
    return {
      id: `${movie.id}-st-${idx + 1}`,
      movieId: movie.id,
      cinemaName: venue.cinemaName,
      city: venue.city,
      screenName:
        idx === 0
          ? `Screen 1 · ${format}`
          : idx === 1
            ? `Screen 4 · ${format}`
            : `Screen 7 · ${format}`,
      format,
      dateLabel,
      timeLabel: venue.timeLabel,
      dateTimeLabel: `${dateLabel} · ${venue.timeLabel}`,
      priceMultiplier: venue.priceMultiplier,
    };
  });
}

export function createAuditoriumSeatsForShowtime(
  showtime,
  { simulateMidRowSoldOut = false, confirmedSeatIds = [] } = {}
) {
  const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const seats = [];
  const confirmedSet = new Set(confirmedSeatIds);
  const stVariant = showtime?.id?.endsWith('-2') ? 2 : showtime?.id?.endsWith('-3') ? 3 : 1;
  const multiplier = Number(showtime?.priceMultiplier || 1);

  for (const row of rows) {
    const tier = row >= 'G' ? 'recliner' : row >= 'D' ? 'premium' : 'standard';
    const basePrice = tier === 'recliner' ? 2400 : tier === 'premium' ? 1900 : 1500;
    const effectivePrice = Math.round((basePrice * multiplier) / 50) * 50;

    for (let num = 1; num <= 12; num += 1) {
      const seatId = `${showtime.id}-${row}-${num}`;
      let status = 'available';

      if (confirmedSet.has(seatId)) {
        status = 'booked';
      } else if (row === 'A' && (num <= 2 || num >= 11)) {
        status = 'booked';
      } else if (stVariant === 1 && row === 'E' && (num === 6 || num === 7)) {
        status = 'booked';
      } else if (stVariant === 2 && row === 'F' && (num === 5 || num === 6)) {
        status = 'booked';
      } else if (stVariant === 3 && row === 'D' && (num === 7 || num === 8)) {
        status = 'booked';
      }

      if (simulateMidRowSoldOut && [5, 8].includes(num)) {
        status = 'booked';
      }

      seats.push({
        seat_id: seatId,
        row_label: row,
        seat_number: num,
        seat_code: `${row}${num}`,
        tier,
        base_price_cents: basePrice,
        effective_price_cents: effectivePrice,
        is_aisle: num === 4 || num === 10,
        is_accessible: row === 'C' && (num === 1 || num === 12),
        availability_status: status,
        locked_by_current_user: false,
        lock_expires_at: null,
      });
    }
  }

  return seats;
}

export function generateDemoBookingReference() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      suffix += chars[b % chars.length];
    }
  } else {
    for (let i = 0; i < 6; i += 1) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `SS-${y}${m}${d}-${suffix}`;
}
