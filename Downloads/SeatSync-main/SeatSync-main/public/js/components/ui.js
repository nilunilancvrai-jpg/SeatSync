import { h } from '../utils/dom.js';
import { icon } from '../utils/icons.js';

export function BrandLogo() {
  return h(
    'span',
    { className: 'brand-link' },
    h('span', { className: 'brand-mark', 'aria-hidden': 'true' }, icon('ticket', 18)),
    h('span', { className: 'brand-wordmark' }, 'Seat', h('span', null, 'Sync'))
  );
}

export function createButton({
  label,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  iconName = null,
  rightIconName = null,
  disabled = false,
  loading = false,
  type = 'button',
  onClick = null,
  ariaLabel = null,
  className = '',
  attrs = {},
}) {
  const classes = [
    'btn',
    `btn-${variant}`,
    `btn-${size}`,
    fullWidth ? 'btn-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return h(
    'button',
    {
      type,
      className: classes,
      disabled: disabled || loading,
      'aria-label': ariaLabel || undefined,
      onClick,
      ...attrs,
    },
    loading ? h('span', { className: 'spinner', 'aria-hidden': 'true' }) : null,
    !loading && iconName ? icon(iconName, 16) : null,
    label ? h('span', null, label) : null,
    rightIconName ? icon(rightIconName, 16) : null
  );
}

export function createLinkButton({
  href,
  label,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  iconName = null,
  rightIconName = null,
  ariaLabel = null,
  className = '',
  onNavigate,
  state = null,
}) {
  const classes = [
    'btn',
    `btn-${variant}`,
    `btn-${size}`,
    fullWidth ? 'btn-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return h(
    'a',
    {
      href,
      className: classes,
      'aria-label': ariaLabel || undefined,
      onClick: (event) => {
        if (onNavigate && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          event.preventDefault();
          onNavigate(href, state);
        }
      },
    },
    iconName ? icon(iconName, 16) : null,
    h('span', null, label),
    rightIconName ? icon(rightIconName, 16) : null
  );
}

export function AlertBanner({ tone = 'info', title = '', message, iconName = null }) {
  const chosenIcon =
    iconName ||
    (tone === 'danger'
      ? 'alert-triangle'
      : tone === 'success'
        ? 'check-circle'
        : tone === 'warning'
          ? 'alert-triangle'
          : 'info');

  return h(
    'div',
    { className: `alert alert-${tone}`, role: tone === 'danger' ? 'alert' : 'status' },
    h('span', { style: { flexShrink: 0, marginTop: '1px' } }, icon(chosenIcon, 16)),
    h(
      'div',
      { className: 'stack-xs', style: { flex: 1 } },
      title ? h('p', { className: 'fw-600', style: { fontSize: '0.8125rem' } }, title) : null,
      typeof message === 'string' ? h('p', null, message) : message
    )
  );
}

export function EmptyState({ iconName = 'film', title, message, actionNode = null }) {
  return h(
    'div',
    { className: 'state-card' },
    h('div', { className: 'state-icon-box' }, icon(iconName, 20)),
    h(
      'div',
      { className: 'stack-xs', style: { maxWidth: '30rem' } },
      h('h3', { style: { fontSize: '1.125rem', fontWeight: 600 } }, title),
      h('p', { className: 'text-sm text-muted' }, message)
    ),
    actionNode
  );
}

export function ErrorState({ title = 'Unable to Load Data', message, onRetry = null }) {
  return h(
    'div',
    { className: 'state-card state-card-error', role: 'alert' },
    h('div', { className: 'state-icon-box' }, icon('alert-triangle', 20)),
    h(
      'div',
      { className: 'stack-xs', style: { maxWidth: '30rem' } },
      h('h3', { style: { fontSize: '1.125rem', fontWeight: 600 } }, title),
      h('p', { className: 'text-sm' }, message)
    ),
    onRetry
      ? createButton({
          label: 'Retry',
          variant: 'outline',
          size: 'sm',
          iconName: 'refresh-cw',
          onClick: onRetry,
        })
      : null
  );
}

export function MovieCard({
  movie,
  isSaved,
  onToggleWatchlist,
  onNavigate,
  searchIntent = null,
}) {
  const detailsHref = `/movies/${movie.id}`;
  const bookingHref = `/movies/${movie.id}/book`;

  return h(
    'article',
    { className: 'movie-card' },
    h(
      'div',
      { className: 'movie-card-media' },
      h(
        'a',
        {
          href: detailsHref,
          className: 'movie-card-poster-link',
          'aria-label': `View details for ${movie.title}`,
          onClick: (event) => {
            if (!event.metaKey && !event.ctrlKey) {
              event.preventDefault();
              onNavigate(detailsHref, { searchIntent });
            }
          },
        },
        h('img', {
          src: movie.posterUrl,
          alt: movie.posterAlt,
          className: 'movie-card-poster-img',
          loading: 'lazy',
        })
      ),
      h(
        'button',
        {
          type: 'button',
          className: `watchlist-toggle-btn${isSaved ? ' is-saved' : ''}`,
          'aria-pressed': isSaved ? 'true' : 'false',
          'aria-label': isSaved
            ? `Remove ${movie.title} from watchlist`
            : `Save ${movie.title} to watchlist`,
          title: isSaved ? 'In Watchlist' : 'Add to Watchlist',
          onClick: (event) => {
            event.preventDefault();
            event.stopPropagation();
            onToggleWatchlist(movie.id);
          },
        },
        icon(isSaved ? 'bookmark-check' : 'bookmark', 16)
      )
    ),
    h(
      'div',
      { className: 'movie-card-body' },
      h(
        'div',
        null,
        h(
          'div',
          { className: 'movie-card-meta' },
          h('span', { className: 'chip chip-red' }, movie.primaryFormat),
          h('span', null, `${movie.runtimeLabel}`),
          movie.certification ? h('span', null, `· ${movie.certification}`) : null
        ),
        h(
          'h3',
          { className: 'movie-card-title' },
          h(
            'a',
            {
              href: detailsHref,
              onClick: (event) => {
                if (!event.metaKey && !event.ctrlKey) {
                  event.preventDefault();
                  onNavigate(detailsHref, { searchIntent });
                }
              },
            },
            movie.title
          )
        ),
        h(
          'p',
          { className: 'movie-card-sub' },
          `${movie.genres.join(' · ')} · ${movie.language}`
        )
      ),
      h(
        'div',
        { className: 'movie-card-actions' },
        createLinkButton({
          href: detailsHref,
          label: 'Details',
          variant: 'outline',
          size: 'sm',
          onNavigate,
          state: { searchIntent },
        }),
        createLinkButton({
          href: bookingHref,
          label: 'Book Now',
          variant: 'primary',
          size: 'sm',
          ariaLabel: `Book Now for ${movie.title}`,
          onNavigate,
          state: { movie, searchIntent },
        })
      )
    )
  );
}

function rowSortValue(label) {
  let value = 0;
  for (const ch of String(label || '').trim().toUpperCase()) {
    const code = ch.charCodeAt(0);
    value = code >= 65 && code <= 90 ? value * 26 + (code - 64) : value * 36 + code;
  }
  return value;
}

export function InteractiveSeatMap({
  seats,
  selectedSeatIds,
  recommendedSeatIds,
  onToggleSeat,
  disabled = false,
}) {
  const rowMap = new Map();
  for (const seat of seats) {
    if (!rowMap.has(seat.row_label)) {
      rowMap.set(seat.row_label, []);
    }
    rowMap.get(seat.row_label).push(seat);
  }

  const orderedRows = Array.from(rowMap.keys()).sort((a, b) => rowSortValue(a) - rowSortValue(b));
  const seatButtonMatrix = [];

  const handleSeatKeyDown = (event, rowIdx, colIdx) => {
    let targetRow = rowIdx;
    let targetCol = colIdx;

    if (event.key === 'ArrowRight') {
      targetCol = Math.min((seatButtonMatrix[rowIdx]?.length || 1) - 1, colIdx + 1);
    } else if (event.key === 'ArrowLeft') {
      targetCol = Math.max(0, colIdx - 1);
    } else if (event.key === 'ArrowDown') {
      targetRow = Math.min(seatButtonMatrix.length - 1, rowIdx + 1);
      targetCol = Math.min((seatButtonMatrix[targetRow]?.length || 1) - 1, colIdx);
    } else if (event.key === 'ArrowUp') {
      targetRow = Math.max(0, rowIdx - 1);
      targetCol = Math.min((seatButtonMatrix[targetRow]?.length || 1) - 1, colIdx);
    } else if (event.key === 'Home') {
      targetCol = 0;
    } else if (event.key === 'End') {
      targetCol = Math.max(0, (seatButtonMatrix[rowIdx]?.length || 1) - 1);
    } else {
      return;
    }

    event.preventDefault();
    const targetBtn = seatButtonMatrix[targetRow]?.[targetCol];
    if (targetBtn) {
      targetBtn.focus();
    }
  };

  const rowsContainer = orderedRows.map((rowLabel, rowIdx) => {
    const rowSeats = (rowMap.get(rowLabel) || [])
      .slice()
      .sort((a, b) => Number(a.seat_number) - Number(b.seat_number));
    seatButtonMatrix[rowIdx] = [];

    const rowCells = [];
    rowSeats.forEach((seat, colIdx) => {
      if (seat.is_aisle && colIdx > 0) {
        rowCells.push(h('span', { className: 'seat-aisle-gap', 'aria-hidden': 'true' }));
      }

      const isSelected = selectedSeatIds.includes(seat.seat_id);
      const isRecommended = recommendedSeatIds.includes(seat.seat_id);
      const isBooked = seat.availability_status === 'booked';
      const isLockedOther =
        seat.availability_status === 'locked' && !seat.locked_by_current_user;
      const isHeldByMe =
        seat.availability_status === 'locked' && Boolean(seat.locked_by_current_user);
      const isUnavailable = isBooked || isLockedOther;

      const classes = ['seat-btn'];
      if (seat.tier === 'premium') classes.push('tier-premium');
      if (seat.tier === 'recliner') classes.push('tier-recliner');
      if (isBooked) classes.push('is-booked');
      else if (isLockedOther) classes.push('is-locked-other');
      else if (isHeldByMe && isSelected) classes.push('is-held-selected');
      else if (isHeldByMe) classes.push('is-held-me');
      else if (isSelected) classes.push('is-selected');
      if (isRecommended && !isUnavailable) classes.push('is-recommended');

      let glyph;
      if (isBooked) glyph = icon('x', 13);
      else if (isLockedOther) glyph = icon('lock', 12);
      else if (isHeldByMe && isSelected) glyph = icon('check', 13);
      else if (isHeldByMe) glyph = 'H';
      else if (isSelected) glyph = icon('check', 13);
      else if (seat.is_accessible) glyph = icon('accessibility', 13);
      else glyph = String(seat.seat_number);

      const statusText = isBooked
        ? 'booked'
        : isLockedOther
          ? 'temporarily locked'
          : isHeldByMe
            ? 'held by you'
            : isSelected
              ? 'selected'
              : isRecommended
                ? 'recommended available'
                : 'available';

      const btn = h(
        'button',
        {
          type: 'button',
          className: classes.join(' '),
          disabled: disabled || isUnavailable,
          'aria-pressed': isSelected ? 'true' : 'false',
          'aria-label': `Seat ${seat.seat_code}, ${seat.tier} tier, ${statusText}`,
          title: `${seat.seat_code} · $${(Number(seat.effective_price_cents) / 100).toFixed(2)} · ${seat.tier}`,
          onClick: () => {
            if (!disabled && !isUnavailable) {
              onToggleSeat(seat);
            }
          },
          onKeyDown: (event) => handleSeatKeyDown(event, rowIdx, colIdx),
        },
        glyph,
        isRecommended && !isUnavailable
          ? h('span', { className: 'seat-rec-spark', 'aria-hidden': 'true' }, icon('sparkles', 9))
          : null
      );

      seatButtonMatrix[rowIdx].push(btn);
      rowCells.push(btn);
    });

    return h(
      'div',
      { className: 'seat-row', role: 'row', 'aria-label': `Row ${rowLabel}` },
      h('span', { className: 'seat-row-label seat-row-label-left', 'aria-hidden': 'true' }, rowLabel),
      h('div', { className: 'seat-row-cells' }, rowCells),
      h('span', { className: 'seat-row-label seat-row-label-right', 'aria-hidden': 'true' }, rowLabel)
    );
  });

  const legendItems = [
    {
      label: 'Available',
      style: { backgroundColor: '#FFFFFF', border: '1px solid #CBD5E1', color: '#171717' },
      glyph: '1',
    },
    {
      label: 'Recommended',
      style: {
        backgroundColor: '#FFFFFF',
        border: '1px solid #E53945',
        boxShadow: '0 0 0 2px #E53945',
        color: '#E53945',
      },
      glyph: icon('sparkles', 10),
    },
    {
      label: 'Selected',
      style: { backgroundColor: '#E53945', border: '1px solid #C62836', color: '#FFFFFF' },
      glyph: icon('check', 11),
    },
    {
      label: 'Booked',
      style: { backgroundColor: '#F6F6F6', border: '1px solid #E8E8E8', color: '#A3A3A3' },
      glyph: icon('x', 11),
    },
    {
      label: 'Locked',
      style: { backgroundColor: '#EAEAEA', border: '1px solid #D4D4D4', color: '#707070' },
      glyph: icon('lock', 10),
    },
  ];

  return h(
    'div',
    { className: 'seat-map-wrap' },
    h(
      'div',
      { className: 'screen-banner' },
      h('div', { className: 'screen-bar', 'aria-hidden': 'true' }),
      h('p', { className: 'screen-label' }, 'Screen This Way')
    ),
    h(
      'div',
      { className: 'seat-grid-scroll' },
      h(
        'div',
        {
          className: 'seat-grid-inner',
          role: 'grid',
          'aria-label': 'Interactive auditorium seating map. Use arrow keys to move between seats.',
        },
        rowsContainer
      )
    ),
    h(
      'div',
      { className: 'seat-legend', 'aria-label': 'Seat status legend' },
      legendItems.map((item) =>
        h(
          'span',
          { className: 'seat-legend-item' },
          h('span', { className: 'seat-legend-swatch', style: item.style, 'aria-hidden': 'true' }, item.glyph),
          h('span', null, item.label)
        )
      )
    )
  );
}

let activeModalClose = null;

export function closeModal() {
  if (activeModalClose) {
    activeModalClose();
    activeModalClose = null;
  }
}

export function openModal({ title, subtitle = '', size = 'md', bodyNode, footerNodes = [] }) {
  closeModal();

  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return () => {};

  const previousActive = document.activeElement;
  const headingId = `modal-title-${Date.now()}`;

  const cleanup = () => {
    document.removeEventListener('keydown', onKeyDown);
    modalRoot.replaceChildren();
    if (previousActive && typeof previousActive.focus === 'function') {
      previousActive.focus();
    }
    activeModalClose = null;
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cleanup();
    }
  };

  document.addEventListener('keydown', onKeyDown);
  activeModalClose = cleanup;

  const closeBtn = h(
    'button',
    {
      type: 'button',
      className: 'icon-toggle-btn',
      'aria-label': 'Close modal',
      onClick: cleanup,
    },
    icon('x', 18)
  );

  const modalDialog = h(
    'div',
    { className: 'modal-backdrop' },
    h('div', {
      className: 'modal-scrim',
      'aria-hidden': 'true',
      onClick: cleanup,
    }),
    h(
      'div',
      {
        className: `modal-panel modal-panel-${size}`,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': headingId,
      },
      h(
        'div',
        { className: 'modal-header' },
        h(
          'div',
          { className: 'stack-xs' },
          h('h2', { id: headingId, style: { fontSize: '1.25rem', fontWeight: 600 } }, title),
          subtitle ? h('p', { className: 'text-sm text-muted' }, subtitle) : null
        ),
        closeBtn
      ),
      h('div', { className: 'modal-body' }, bodyNode),
      footerNodes.length
        ? h('div', { className: 'modal-footer' }, footerNodes)
        : null
    )
  );

  modalRoot.replaceChildren(modalDialog);
  closeBtn.focus();
  return cleanup;
}

export function openTrailerModal(movie) {
  const trailerInfo = movie.trailer || {
    available: false,
    title: `${movie.title} — Preview`,
    durationLabel: '—',
    notes: 'No trailer preview available.',
  };

  const bodyNode = h(
    'div',
    { className: 'stack-md' },
    h(
      'div',
      { className: 'trailer-frame' },
      h('img', {
        src: movie.backdropUrl || movie.posterUrl,
        alt: movie.backdropAlt || movie.posterAlt,
      })
    ),
    h(
      'div',
      { className: 'row-between' },
      h('span', { className: 'chip chip-red' }, movie.primaryFormat),
      h('span', { className: 'text-xs font-mono text-muted' }, `Duration: ${trailerInfo.durationLabel}`)
    ),
    h('p', { className: 'text-sm text-muted' }, trailerInfo.notes),
    h(
      'p',
      { className: 'text-xs text-muted' },
      `Acoustic & Projection Spec: ${movie.acousticSpec}`
    )
  );

  openModal({
    title: trailerInfo.title,
    subtitle: `${movie.title} · Directed by ${movie.director}`,
    size: 'lg',
    bodyNode,
    footerNodes: [
      createButton({
        label: 'Close Preview',
        variant: 'secondary',
        onClick: closeModal,
      }),
    ],
  });
}

export function openDesignSystemModal() {
  const swatches = [
    { name: 'Pure Canvas', hex: '#FFFFFF' },
    { name: 'Subtle Surface', hex: '#F6F6F6' },
    { name: 'BookMyShow Red', hex: '#E53945' },
    { name: 'Deep Charcoal', hex: '#171717' },
  ];

  const bodyNode = h(
    'div',
    { className: 'stack-md' },
    h(
      'p',
      { className: 'text-sm text-muted' },
      'SeatSync pairs crisp white surfaces and #E53945 high-contrast actions with Outfit display headings, Plus Jakarta Sans UI copy, and tabular monospace seat codes.'
    ),
    h(
      'div',
      { style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.75rem' } },
      swatches.map((sw) =>
        h(
          'div',
          { className: 'card card-pad-sm', style: { display: 'flex', alignItems: 'center', gap: '0.75rem' } },
          h('span', {
            style: {
              width: '2rem',
              height: '2rem',
              borderRadius: '6px',
              backgroundColor: sw.hex,
              border: '1px solid #D4D4D4',
              flexShrink: 0,
            },
          }),
          h(
            'div',
            null,
            h('p', { className: 'text-xs fw-600' }, sw.name),
            h('p', { className: 'text-xs font-mono text-muted' }, sw.hex)
          )
        )
      )
    )
  );

  openModal({
    title: 'Design System & UI Tokens',
    subtitle: 'HTML5 · Modular CSS Custom Properties · Responsive Grid Architecture',
    bodyNode,
    footerNodes: [
      createButton({ label: 'Done', variant: 'primary', onClick: closeModal }),
    ],
  });
}

export function openAccessibilityModal() {
  const items = [
    'Full keyboard arrow navigation (ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Home, End) across every auditorium seat cell.',
    'Non-color seat status markers (check, lock, cross, accessibility icon, sparkle indicator) paired with descriptive ARIA labels.',
    'Skip-to-main-content landmark link, Escape-dismissible dialogs with focus restoration, and prefers-reduced-motion support.',
  ];

  const bodyNode = h(
    'div',
    { className: 'stack-sm' },
    h(
      'ul',
      { className: 'stack-sm' },
      items.map((text) =>
        h(
          'li',
          { className: 'card card-subtle card-pad-sm text-sm', style: { display: 'flex', gap: '0.625rem' } },
          h('span', { className: 'text-red', style: { flexShrink: 0, marginTop: '2px' } }, icon('check-circle', 16)),
          h('span', null, text)
        )
      )
    )
  );

  openModal({
    title: 'Keyboard & Accessibility Support',
    subtitle: 'Built for comfortable mouse, touch, and keyboard navigation',
    bodyNode,
    footerNodes: [
      createButton({ label: 'Close', variant: 'secondary', onClick: closeModal }),
    ],
  });
}
