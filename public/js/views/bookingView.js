import { h, clearAndMount } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import { getMovieById } from '../data/movies.js';
import {
  createAuditoriumSeatsForShowtime,
  generateDemoBookingReference,
  getShowtimesForMovie,
} from '../data/showtimes.js';
import { fetchSeatRecommendation } from '../services/seatClient.js';
import {
  AlertBanner,
  EmptyState,
  InteractiveSeatMap,
  createButton,
  createLinkButton,
} from '../components/ui.js';

function buildBarcodeBars(reference) {
  const widths = [2, 4, 2, 1, 3, 2, 4, 1, 2, 3, 1, 4, 2, 2, 3, 1, 2, 4, 2, 1, 3, 2];
  const seed = Array.from(String(reference || 'SSDEMO')).reduce(
    (acc, ch) => acc + ch.charCodeAt(0),
    0
  );
  return widths.map((baseWidth, idx) => {
    const w = ((baseWidth + (seed + idx)) % 3) + 1;
    return h('span', {
      className: 'ticket-barcode-bar',
      style: { width: `${w * 2}px` },
      'aria-hidden': 'true',
    });
  });
}

export function renderBookingView(container, app, params) {
  const movie = getMovieById(params.movieId);
  if (!movie) {
    clearAndMount(
      container,
      h(
        'div',
        { className: 'container page-section-pad' },
        EmptyState({
          iconName: 'film',
          title: 'Movie Not Found',
          message: 'Select a valid title from the catalog to choose seats.',
          actionNode: createLinkButton({
            href: '/movies',
            label: 'Browse Movies',
            variant: 'primary',
            onNavigate: app.navigate,
          }),
        })
      )
    );
    return null;
  }

  const showtimes = getShowtimesForMovie(movie);
  const queryParams = new URLSearchParams(window.location.search);
  const requestedShowtimeId = queryParams.get('showtime') || '';
  const initialShowtime =
    showtimes.find((st) => st.id === requestedShowtimeId) || showtimes[0];

  const initialQty = Math.min(8, Math.max(1, Number(app.state.searchIntent?.partySize) || 2));
  const initialPriority = app.state.searchIntent?.priority || 'best-overall';

  const state = {
    destroyed: false,
    viewMode: 'select', // 'select' | 'confirmed' | 'ticket'
    simulateMidRowSoldOut: false,
    showtimes,
    selectedShowtimeId: initialShowtime.id,
    confirmedSeatsByShowtime: {},
    seats: [],
    ticketQuantity: initialQty,
    priority: initialPriority,
    selectedSeatIds: [],
    analysis: null,
    loadingRec: false,
    recError: '',
    actionError: '',
    confirmedBooking: null,
  };

  let recRequestSeq = 0;

  const root = h('div', { className: 'container page-section-pad stack-lg' });
  clearAndMount(container, root);

  function getActiveShowtime() {
    return (
      state.showtimes.find((st) => st.id === state.selectedShowtimeId) || state.showtimes[0]
    );
  }

  function rebuildSeatsForCurrentShowtime() {
    const showtime = getActiveShowtime();
    const confirmedSeatIds = state.confirmedSeatsByShowtime[showtime.id] || [];
    state.seats = createAuditoriumSeatsForShowtime(showtime, {
      simulateMidRowSoldOut: state.simulateMidRowSoldOut,
      confirmedSeatIds,
    });
  }

  function getSelectedSeats() {
    const map = new Map(state.seats.map((s) => [s.seat_id, s]));
    return state.selectedSeatIds.map((id) => map.get(id)).filter(Boolean);
  }

  function getRecommendedSeatIds() {
    if (state.analysis?.adjacentRecommendation?.seatIds) {
      return state.analysis.adjacentRecommendation.seatIds;
    }
    if (state.analysis?.alternatives?.[0]?.seatIds) {
      return state.analysis.alternatives[0].seatIds;
    }
    return [];
  }

  async function refreshRecommendation() {
    if (!state.seats.length) {
      state.analysis = null;
      renderScreen();
      return;
    }

    const seq = ++recRequestSeq;
    state.loadingRec = true;
    state.recError = '';
    if (state.viewMode === 'select') {
      renderSelectViewSections();
    }

    try {
      const result = await fetchSeatRecommendation({
        showtimeId: state.selectedShowtimeId,
        ticketQuantity: state.ticketQuantity,
        priority: state.priority,
        seats: state.seats,
      });
      if (state.destroyed || seq !== recRequestSeq) return;
      state.analysis = result;
    } catch (err) {
      if (state.destroyed || seq !== recRequestSeq) return;
      state.analysis = null;
      state.recError =
        err instanceof Error ? err.message : 'Python seat recommendation request failed.';
    } finally {
      if (!state.destroyed && seq === recRequestSeq) {
        state.loadingRec = false;
        if (state.viewMode === 'select') {
          renderSelectViewSections();
        }
      }
    }
  }

  function toggleSeat(seat) {
    state.actionError = '';
    const exists = state.selectedSeatIds.includes(seat.seat_id);
    if (exists) {
      state.selectedSeatIds = state.selectedSeatIds.filter((id) => id !== seat.seat_id);
    } else if (state.selectedSeatIds.length >= state.ticketQuantity) {
      state.selectedSeatIds = [...state.selectedSeatIds.slice(1), seat.seat_id];
    } else {
      state.selectedSeatIds = [...state.selectedSeatIds, seat.seat_id];
    }
    renderSelectViewSections();
  }

  function applyRecommendedSeatIds(seatIds) {
    state.actionError = '';
    const availableSet = new Set(
      state.seats
        .filter((s) => s.availability_status === 'available')
        .map((s) => s.seat_id)
    );
    state.selectedSeatIds = seatIds
      .filter((id) => availableSet.has(id))
      .slice(0, state.ticketQuantity);
    renderSelectViewSections();
  }

  function changeTicketQuantity(delta) {
    state.actionError = '';
    const next = Math.min(8, Math.max(1, state.ticketQuantity + delta));
    if (next === state.ticketQuantity) return;
    state.ticketQuantity = next;
    if (state.selectedSeatIds.length > next) {
      state.selectedSeatIds = state.selectedSeatIds.slice(0, next);
    }
    renderSelectViewSections();
    void refreshRecommendation();
  }

  function confirmSeatsInFrontendState() {
    state.actionError = '';
    const showtime = getActiveShowtime();
    const seatMap = new Map(state.seats.map((s) => [s.seat_id, s]));
    const uniqueIds = Array.from(new Set(state.selectedSeatIds));

    if (uniqueIds.length === 0) {
      state.actionError = 'Please select seats on the layout or choose a recommended group first.';
      renderSelectViewSections();
      return;
    }

    if (uniqueIds.length !== state.ticketQuantity) {
      state.actionError = `Select ${state.ticketQuantity} ${
        state.ticketQuantity === 1 ? 'seat' : 'seats'
      } to match your requested ticket quantity (currently ${uniqueIds.length} selected).`;
      renderSelectViewSections();
      return;
    }

    const validatedSeats = [];
    for (const seatId of uniqueIds) {
      const seat = seatMap.get(seatId);
      if (!seat || seat.availability_status !== 'available') {
        state.actionError = seat
          ? `Seat ${seat.seat_code} is no longer available in the current layout. Please choose available seats.`
          : 'One or more selected seats could not be validated. Please pick available seats.';
        state.selectedSeatIds = state.selectedSeatIds.filter((id) => {
          const item = seatMap.get(id);
          return Boolean(item && item.availability_status === 'available');
        });
        renderSelectViewSections();
        void refreshRecommendation();
        return;
      }
      validatedSeats.push(seat);
    }

    validatedSeats.sort(
      (a, b) => a.row_label.localeCompare(b.row_label) || Number(a.seat_number) - Number(b.seat_number)
    );

    const existingConfirmed = state.confirmedSeatsByShowtime[showtime.id] || [];
    state.confirmedSeatsByShowtime[showtime.id] = Array.from(
      new Set([...existingConfirmed, ...uniqueIds])
    );

    const totalCents = validatedSeats.reduce(
      (sum, seat) => sum + Number(seat.effective_price_cents),
      0
    );

    state.confirmedBooking = {
      bookingReference: generateDemoBookingReference(),
      movie,
      showtime,
      seats: validatedSeats,
      seatCodes: validatedSeats.map((s) => s.seat_code),
      totalCents,
      status: 'Booking Confirmed',
    };

    state.selectedSeatIds = [];
    rebuildSeatsForCurrentShowtime();
    state.viewMode = 'confirmed';
    renderScreen();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Persistent mounts for 'select' view
  const controlsMount = h('div', { className: 'card card-pad-md' });
  const recommendationMount = h('div', { className: 'stack-sm' });
  const seatMapMount = h('div', { className: 'card card-pad-lg' });
  const summaryMount = h('div', { className: 'card card-pad-md booking-summary-sticky' });

  function renderSelectViewSections() {
    const showtime = getActiveShowtime();
    const selectedSeats = getSelectedSeats();
    const totalCents = selectedSeats.reduce((sum, s) => sum + Number(s.effective_price_cents), 0);
    const readyCount = selectedSeats.length === state.ticketQuantity;

    // 1. Controls
    const showtimeField = h(
      'div',
      { className: 'field' },
      h('label', { className: 'field-label', htmlFor: 'booking-showtime-select' }, 'Cinema & Showtime'),
      h(
        'select',
        {
          id: 'booking-showtime-select',
          className: 'select-control',
          value: state.selectedShowtimeId,
          onChange: (e) => {
            state.selectedShowtimeId = e.target.value;
            state.selectedSeatIds = [];
            state.actionError = '';
            rebuildSeatsForCurrentShowtime();
            renderSelectViewSections();
            void refreshRecommendation();
          },
        },
        ...state.showtimes.map((st) =>
          h('option', { value: st.id }, `${st.dateTimeLabel} — ${st.cinemaName} (${st.format})`)
        )
      )
    );

    const priorityField = h(
      'div',
      { className: 'field' },
      h('label', { className: 'field-label', htmlFor: 'booking-priority-select' }, 'SeatSync Priority'),
      h(
        'select',
        {
          id: 'booking-priority-select',
          className: 'select-control',
          value: state.priority,
          onChange: (e) => {
            state.priority = e.target.value;
            void refreshRecommendation();
          },
        },
        h('option', { value: 'best-overall' }, 'Best Overall'),
        h('option', { value: 'best-viewing' }, 'Best Viewing Experience'),
        h('option', { value: 'best-budget' }, 'Best Budget')
      )
    );

    const qtyStepper = h(
      'div',
      { className: 'field' },
      h('span', { className: 'field-label' }, 'Ticket Quantity'),
      h(
        'div',
        { className: 'qty-stepper' },
        h(
          'button',
          {
            type: 'button',
            className: 'qty-btn',
            'aria-label': 'Decrease ticket quantity',
            disabled: state.ticketQuantity <= 1,
            onClick: () => changeTicketQuantity(-1),
          },
          icon('minus', 15)
        ),
        h(
          'span',
          { className: 'text-sm fw-600 tabular-nums', 'aria-live': 'polite' },
          `${state.ticketQuantity} ${state.ticketQuantity === 1 ? 'Ticket' : 'Tickets'}`
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'qty-btn',
            'aria-label': 'Increase ticket quantity',
            disabled: state.ticketQuantity >= 8,
            onClick: () => changeTicketQuantity(1),
          },
          icon('plus', 15)
        )
      )
    );

    const previewToggleRow = h(
      'div',
      { className: 'row-between divider-top', style: { marginTop: '1rem' } },
      h(
        'p',
        { className: 'text-xs text-muted' },
        'Test consecutive vs split-row group seat recommendations by toggling mid-row availability:'
      ),
      createButton({
        label: state.simulateMidRowSoldOut
          ? 'Restore Standard Preview Seats'
          : 'Simulate Mid-Row Sold Out',
        variant: 'outline',
        size: 'sm',
        onClick: () => {
          state.simulateMidRowSoldOut = !state.simulateMidRowSoldOut;
          state.selectedSeatIds = [];
          state.actionError = '';
          rebuildSeatsForCurrentShowtime();
          renderSelectViewSections();
          void refreshRecommendation();
        },
      })
    );

    controlsMount.replaceChildren(
      h('div', { className: 'booking-controls-grid' }, showtimeField, priorityField, qtyStepper),
      previewToggleRow
    );

    // 2. Recommendation Panel
    if (state.loadingRec) {
      recommendationMount.replaceChildren(
        h('div', { className: 'skeleton-shimmer', style: { height: '5.5rem' } })
      );
    } else if (state.recError) {
      recommendationMount.replaceChildren(
        AlertBanner({
          tone: 'danger',
          title: 'Seat Recommendation Error',
          message: state.recError,
        })
      );
    } else if (state.analysis?.adjacentRecommendation) {
      const adj = state.analysis.adjacentRecommendation;
      recommendationMount.replaceChildren(
        h(
          'div',
          { className: 'rec-card' },
          h(
            'div',
            { className: 'row-between' },
            h(
              'div',
              { className: 'stack-xs' },
              h(
                'div',
                { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' } },
                h('span', { className: 'chip chip-red' }, 'SeatSync Recommendation'),
                h('span', { className: 'chip' }, `Score ${adj.score}/100`),
                h('span', { className: 'text-sm fw-600 font-mono' }, adj.seatCodes.join(', '))
              ),
              h('p', { className: 'text-sm' }, adj.explanation),
              h(
                'p',
                { className: 'text-xs text-muted' },
                `${adj.rowSummary} · ${adj.splitPattern} · Estimated $${(
                  adj.totalPriceCents / 100
                ).toFixed(2)}`
              )
            ),
            createButton({
              label: 'Select Recommended',
              variant: 'primary',
              size: 'sm',
              iconName: 'sparkles',
              onClick: () => applyRecommendedSeatIds(adj.seatIds),
            })
          )
        )
      );
    } else if (state.analysis) {
      const alts = Array.isArray(state.analysis.alternatives) ? state.analysis.alternatives : [];
      recommendationMount.replaceChildren(
        h(
          'div',
          { className: 'card card-subtle card-pad-md stack-sm' },
          h(
            'div',
            { className: 'stack-xs' },
            h(
              'h3',
              { className: 'fw-600 text-red', style: { fontSize: '1rem' } },
              'Consecutive same-row seats unavailable'
            ),
            h('p', { className: 'text-sm text-muted' }, state.analysis.unavailableReason || '')
          ),
          alts.length
            ? h(
                'div',
                { className: 'stack-xs' },
                h(
                  'h4',
                  {
                    className: 'text-xs fw-600',
                    style: { textTransform: 'uppercase', letterSpacing: '0.05em' },
                  },
                  'Alternative Split Arrangements'
                ),
                ...alts.map((alt) =>
                  h(
                    'div',
                    { className: 'alt-card' },
                    h(
                      'div',
                      { className: 'stack-xs' },
                      h(
                        'div',
                        { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' } },
                        h('span', { className: 'chip chip-red' }, alt.splitPattern),
                        h('span', { className: 'chip' }, `Score ${alt.score}/100`),
                        h('span', { className: 'text-xs font-mono fw-600' }, alt.seatCodes.join(', '))
                      ),
                      h('p', { className: 'text-xs text-muted' }, alt.explanation)
                    ),
                    createButton({
                      label: `Use ${alt.splitPattern}`,
                      variant: 'outline',
                      size: 'sm',
                      onClick: () => applyRecommendedSeatIds(alt.seatIds),
                    })
                  )
                )
              )
            : null
        )
      );
    } else {
      recommendationMount.replaceChildren();
    }

    // 3. Interactive Seat Map
    seatMapMount.replaceChildren(
      InteractiveSeatMap({
        seats: state.seats,
        selectedSeatIds: state.selectedSeatIds,
        recommendedSeatIds: getRecommendedSeatIds(),
        onToggleSeat: toggleSeat,
      })
    );

    // 4. Booking Summary
    summaryMount.replaceChildren(
      h(
        'div',
        { className: 'stack-xs' },
        h('p', { className: 'hero-kicker' }, 'Booking Summary'),
        h('h2', { style: { fontSize: '1.25rem', fontWeight: 600 } }, movie.title),
        h('p', { className: 'text-xs text-muted' }, `${showtime.cinemaName} · ${showtime.screenName}`),
        h('p', { className: 'text-xs font-mono text-muted' }, showtime.dateTimeLabel)
      ),
      h(
        'div',
        { className: 'divider-top stack-xs' },
        h(
          'div',
          { className: 'row-between text-sm' },
          h('span', { className: 'text-muted' }, 'Requested Party Size'),
          h(
            'span',
            { className: 'fw-600 tabular-nums' },
            `${state.ticketQuantity} ${state.ticketQuantity === 1 ? 'Ticket' : 'Tickets'}`
          )
        ),
        h(
          'p',
          {
            className: `text-xs fw-600 ${readyCount ? 'text-red' : 'text-muted'}`,
            'aria-live': 'polite',
          },
          readyCount
            ? `${selectedSeats.length} of ${state.ticketQuantity} seats selected — ready to confirm`
            : `${selectedSeats.length} of ${state.ticketQuantity} seats selected`
        ),
        selectedSeats.length
          ? h(
              'div',
              { className: 'seat-code-chips', style: { marginTop: '0.25rem' } },
              ...selectedSeats.map((s) =>
                h('span', { className: 'chip chip-red font-mono' }, s.seat_code)
              )
            )
          : h(
              'p',
              { className: 'text-xs text-muted' },
              'Pick seats on the map or apply a suggested group arrangement above.'
            )
      ),
      h(
        'div',
        { className: 'divider-top row-between' },
        h('span', { className: 'text-sm fw-600' }, 'Total Price'),
        h(
          'span',
          { className: 'font-mono fw-600', style: { fontSize: '1.25rem' } },
          `$${(totalCents / 100).toFixed(2)}`
        )
      ),
      state.actionError ? AlertBanner({ tone: 'danger', message: state.actionError }) : null,
      h(
        'div',
        { className: 'stack-xs' },
        createButton({
          label: 'Confirm Seats',
          variant: 'primary',
          size: 'lg',
          fullWidth: true,
          iconName: 'check-circle',
          onClick: confirmSeatsInFrontendState,
        }),
        createButton({
          label: 'Clear Seat Selection',
          variant: 'ghost',
          size: 'sm',
          fullWidth: true,
          disabled: !selectedSeats.length,
          onClick: () => {
            state.selectedSeatIds = [];
            state.actionError = '';
            renderSelectViewSections();
          },
        })
      ),
      h(
        'p',
        { className: 'text-xs text-muted' },
        'Demo confirmation validates against the current seat layout in browser state. No real cinema reservation or payment is processed.'
      )
    );
  }

  function renderConfirmedSuccessView() {
    const booking = state.confirmedBooking;
    if (!booking) return;

    root.replaceChildren(
      h(
        'div',
        { className: 'confirm-success-card', role: 'status', 'aria-live': 'polite' },
        h(
          'div',
          { className: 'confirm-badge-wrap' },
          h('div', { className: 'confirm-check-circle', 'aria-hidden': 'true' }, icon('check', 28)),
          h('p', { className: 'hero-kicker' }, 'Demo Reservation Pass'),
          h(
            'h1',
            { style: { fontSize: 'clamp(1.75rem, 3vw, 2.25rem)', fontWeight: 700 } },
            'Booking Confirmed'
          ),
          h(
            'p',
            { className: 'text-sm text-muted', style: { maxWidth: '30rem' } },
            'Your selected seats are confirmed in the current session state. Open your digital movie ticket below to preview or print.'
          )
        ),
        h(
          'div',
          { className: 'confirm-details-grid' },
          h(
            'div',
            { className: 'stack-xs' },
            h('span', { className: 'text-xs text-muted' }, 'Movie Title'),
            h('span', { className: 'text-sm fw-600' }, booking.movie.title)
          ),
          h(
            'div',
            { className: 'stack-xs' },
            h('span', { className: 'text-xs text-muted' }, 'Cinema Name'),
            h('span', { className: 'text-sm fw-600' }, booking.showtime.cinemaName),
            h('span', { className: 'text-xs text-muted' }, booking.showtime.screenName)
          ),
          h(
            'div',
            { className: 'stack-xs' },
            h('span', { className: 'text-xs text-muted' }, 'Show Date & Time'),
            h('span', { className: 'text-sm fw-600' }, booking.showtime.dateTimeLabel)
          ),
          h(
            'div',
            { className: 'stack-xs' },
            h('span', { className: 'text-xs text-muted' }, 'Selected Seat Numbers'),
            h('span', { className: 'text-sm fw-600 font-mono text-red' }, booking.seatCodes.join(', '))
          ),
          h(
            'div',
            { className: 'stack-xs' },
            h('span', { className: 'text-xs text-muted' }, 'Total Price'),
            h(
              'span',
              { className: 'text-sm fw-600 font-mono' },
              `$${(booking.totalCents / 100).toFixed(2)}`
            )
          ),
          h(
            'div',
            { className: 'stack-xs' },
            h('span', { className: 'text-xs text-muted' }, 'Demo Booking Reference'),
            h('span', { className: 'text-sm fw-600 font-mono' }, booking.bookingReference)
          )
        ),
        h(
          'div',
          { className: 'stack-sm' },
          createButton({
            label: 'View Ticket',
            variant: 'primary',
            size: 'lg',
            fullWidth: true,
            iconName: 'ticket',
            onClick: () => {
              state.viewMode = 'ticket';
              renderScreen();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            },
          }),
          h(
            'div',
            { style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.75rem' } },
            createButton({
              label: 'Select More Seats',
              variant: 'outline',
              size: 'md',
              onClick: () => {
                state.viewMode = 'select';
                renderScreen();
              },
            }),
            createLinkButton({
              href: '/movies',
              label: 'Browse Movies',
              variant: 'secondary',
              size: 'md',
              onNavigate: app.navigate,
            })
          )
        ),
        h(
          'p',
          { className: 'text-xs text-muted', style: { textAlign: 'center' } },
          'Demo confirmation only — not sent to a live cinema box office or payment processor.'
        )
      )
    );
  }

  function renderDigitalTicketView() {
    const booking = state.confirmedBooking;
    if (!booking) return;

    root.replaceChildren(
      h(
        'div',
        { className: 'digital-ticket-wrap' },
        h(
          'div',
          { className: 'row-between no-print' },
          createButton({
            label: 'Back to Confirmation',
            variant: 'ghost',
            size: 'sm',
            iconName: 'arrow-left',
            onClick: () => {
              state.viewMode = 'confirmed';
              renderScreen();
            },
          }),
          createButton({
            label: 'Print / Save as PDF',
            variant: 'primary',
            size: 'sm',
            iconName: 'printer',
            onClick: () => window.print(),
          })
        ),
        h(
          'article',
          { className: 'digital-ticket-card', 'aria-label': `Digital ticket for ${booking.movie.title}` },
          h(
            'div',
            { className: 'ticket-hero' },
            h('img', {
              src: booking.movie.posterUrl,
              alt: booking.movie.posterAlt,
              className: 'ticket-poster',
            }),
            h(
              'div',
              { className: 'stack-xs', style: { flex: 1 } },
              h('span', { className: 'chip chip-success', style: { alignSelf: 'flex-start' } }, booking.status),
              h('h1', { style: { fontSize: '1.375rem', fontWeight: 700, lineHeight: 1.2 } }, booking.movie.title),
              h(
                'p',
                { className: 'text-xs', style: { color: '#D4D4D4' } },
                `${booking.showtime.format} · ${booking.movie.runtimeLabel}${
                  booking.movie.certification ? ` · ${booking.movie.certification}` : ''
                }`
              )
            )
          ),
          h(
            'div',
            { className: 'ticket-perforation', 'aria-hidden': 'true' },
            h('div', { className: 'ticket-perforation-line' })
          ),
          h(
            'div',
            { className: 'ticket-body' },
            h(
              'div',
              { className: 'ticket-meta-grid' },
              h(
                'div',
                { className: 'stack-xs' },
                h('span', { className: 'text-xs text-muted' }, 'Cinema'),
                h('span', { className: 'text-sm fw-600' }, booking.showtime.cinemaName)
              ),
              h(
                'div',
                { className: 'stack-xs' },
                h('span', { className: 'text-xs text-muted' }, 'Screen'),
                h('span', { className: 'text-sm fw-600' }, booking.showtime.screenName)
              ),
              h(
                'div',
                { className: 'stack-xs' },
                h('span', { className: 'text-xs text-muted' }, 'Date & Showtime'),
                h('span', { className: 'text-sm fw-600' }, booking.showtime.dateTimeLabel)
              ),
              h(
                'div',
                { className: 'stack-xs' },
                h('span', { className: 'text-xs text-muted' }, 'Total Price'),
                h(
                  'span',
                  { className: 'text-sm fw-600 font-mono' },
                  `$${(booking.totalCents / 100).toFixed(2)}`
                )
              )
            ),
            h(
              'div',
              { className: 'divider-top stack-xs' },
              h('span', { className: 'text-xs text-muted' }, `Selected Seats (${booking.seatCodes.length})`),
              h(
                'div',
                { className: 'seat-code-chips' },
                ...booking.seatCodes.map((code) =>
                  h('span', { className: 'chip chip-red font-mono' }, code)
                )
              )
            ),
            h(
              'div',
              { className: 'divider-top row-between' },
              h(
                'div',
                { className: 'stack-xs' },
                h('span', { className: 'text-xs text-muted' }, 'Booking Reference'),
                h('span', { className: 'text-sm fw-600 font-mono' }, booking.bookingReference)
              ),
              h(
                'div',
                { className: 'stack-xs', style: { textAlign: 'right' } },
                h('span', { className: 'text-xs text-muted' }, 'Status'),
                h('span', { className: 'text-sm fw-600', style: { color: '#15803D' } }, 'Booking Confirmed')
              )
            )
          ),
          h(
            'div',
            { className: 'ticket-stub-footer' },
            h(
              'div',
              { className: 'ticket-barcode', 'aria-hidden': 'true' },
              ...buildBarcodeBars(booking.bookingReference)
            ),
            h(
              'p',
              { className: 'text-xs font-mono text-muted' },
              booking.bookingReference
            ),
            h(
              'p',
              { className: 'text-xs text-muted' },
              'Demo digital movie ticket held in frontend state — not valid for live theater entry.'
            )
          )
        ),
        h(
          'div',
          { className: 'row-between no-print' },
          createButton({
            label: 'Select More Seats',
            variant: 'outline',
            size: 'sm',
            onClick: () => {
              state.viewMode = 'select';
              renderScreen();
            },
          }),
          createLinkButton({
            href: '/movies',
            label: 'Browse Movies',
            variant: 'secondary',
            size: 'sm',
            onNavigate: app.navigate,
          })
        )
      )
    );
  }

  function renderScreen() {
    if (state.viewMode === 'confirmed' && state.confirmedBooking) {
      renderConfirmedSuccessView();
      return;
    }
    if (state.viewMode === 'ticket' && state.confirmedBooking) {
      renderDigitalTicketView();
      return;
    }

    root.replaceChildren(
      h(
        'div',
        { className: 'row-between' },
        h(
          'div',
          { className: 'stack-xs' },
          createLinkButton({
            href: `/movies/${movie.id}`,
            label: `Back to ${movie.title}`,
            variant: 'ghost',
            size: 'sm',
            iconName: 'arrow-left',
            onNavigate: app.navigate,
          }),
          h(
            'h1',
            { style: { fontSize: 'clamp(1.625rem, 3vw, 2.25rem)', fontWeight: 700 } },
            `Select Seats · ${movie.title}`
          )
        ),
        h(
          'div',
          { style: { display: 'flex', gap: '0.5rem', flexWrap: 'wrap' } },
          h('span', { className: 'chip chip-red' }, movie.primaryFormat),
          h('span', { className: 'chip' }, movie.runtimeLabel)
        )
      ),
      controlsMount,
      recommendationMount,
      h('div', { className: 'booking-main-grid' }, seatMapMount, summaryMount)
    );
    renderSelectViewSections();
  }

  rebuildSeatsForCurrentShowtime();
  renderScreen();
  void refreshRecommendation();

  return () => {
    state.destroyed = true;
  };
}
