import { h, clearAndMount } from '../utils/dom.js';
import { getMovieById } from '../data/movies.js';
import { getShowtimesForMovie } from '../data/showtimes.js';
import {
  EmptyState,
  createButton,
  createLinkButton,
  openTrailerModal,
} from '../components/ui.js';

export function renderMovieDetailsView(container, app, params) {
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
          message: 'The film you requested could not be found in the current SeatSync catalog.',
          actionNode: createLinkButton({
            href: '/movies',
            label: 'Back to Movies',
            variant: 'primary',
            onNavigate: app.navigate,
          }),
        })
      )
    );
    return null;
  }

  const watchlistContainer = h('span', null);
  const showtimes = getShowtimesForMovie(movie);

  function renderWatchlistButton() {
    const isSaved = app.isInWatchlist(movie.id);
    watchlistContainer.replaceChildren(
      createButton({
        label: isSaved ? 'In Watchlist' : 'Add to Watchlist',
        variant: 'outline',
        size: 'lg',
        iconName: isSaved ? 'bookmark-check' : 'bookmark',
        onClick: () => app.toggleWatchlist(movie.id),
        attrs: {
          'aria-pressed': isSaved ? 'true' : 'false',
        },
      })
    );
  }

  const certLabel = movie.certification ? movie.certification : 'Classification Pending';

  const hero = h(
    'section',
    { className: 'details-hero' },
    h(
      'div',
      { className: 'hero-media' },
      h('img', { src: movie.backdropUrl, alt: movie.backdropAlt }),
      h('div', { className: 'details-hero-scrim-v', 'aria-hidden': 'true' }),
      h('div', { className: 'details-hero-scrim-h', 'aria-hidden': 'true' })
    ),
    h(
      'div',
      { className: 'container details-hero-inner' },
      h(
        'div',
        { style: { marginBottom: '1.25rem' } },
        createLinkButton({
          href: '/movies',
          label: 'Back to Movies',
          variant: 'secondary',
          size: 'sm',
          iconName: 'arrow-left',
          onNavigate: app.navigate,
        })
      ),
      h(
        'div',
        { className: 'details-grid' },
        h(
          'div',
          { style: { maxWidth: '20rem' } },
          h('img', {
            src: movie.posterUrl,
            alt: movie.posterAlt,
            style: {
              width: '100%',
              borderRadius: '12px',
              border: '1px solid rgba(255, 255, 255, 0.18)',
              boxShadow: '0 20px 40px -16px rgba(0, 0, 0, 0.5)',
            },
          })
        ),
        h(
          'div',
          { className: 'stack-md', style: { color: '#FFFFFF' } },
          h(
            'div',
            { style: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' } },
            ...movie.formats.map((f) => h('span', { className: 'chip chip-dark' }, f)),
            h('span', { className: 'chip chip-dark' }, certLabel)
          ),
          h('h1', { style: { fontSize: 'clamp(2rem, 3.6vw, 3rem)', fontWeight: 700, lineHeight: 1.1 } }, movie.title),
          h('p', { style: { color: '#E8E8E8', maxWidth: '42rem', fontSize: '0.9375rem' } }, movie.description),
          h(
            'div',
            { style: { display: 'flex', flexWrap: 'wrap', gap: '0.75rem', paddingTop: '0.5rem' } },
            createButton({
              label: 'Book Now',
              variant: 'primary',
              size: 'lg',
              iconName: 'ticket',
              onClick: () =>
                app.navigate(`/movies/${movie.id}/book`, {
                  movie,
                  searchIntent: app.state.searchIntent,
                }),
            }),
            watchlistContainer,
            createButton({
              label: 'Watch Trailer Preview',
              variant: 'secondary',
              size: 'lg',
              iconName: 'play',
              onClick: () => openTrailerModal(movie),
            })
          ),
          h(
            'div',
            { className: 'details-spec-grid', style: { paddingTop: '0.75rem' } },
            h(
              'div',
              { className: 'details-spec-box stack-xs' },
              h('p', { className: 'text-xs', style: { color: '#D4D4D4' } }, 'Runtime'),
              h('p', { className: 'text-sm fw-600' }, `${movie.runtimeLabel} (${movie.durationMinutes} min)`)
            ),
            h(
              'div',
              { className: 'details-spec-box stack-xs' },
              h('p', { className: 'text-xs', style: { color: '#D4D4D4' } }, 'Director'),
              h('p', { className: 'text-sm fw-600' }, movie.director)
            ),
            h(
              'div',
              { className: 'details-spec-box stack-xs' },
              h('p', { className: 'text-xs', style: { color: '#D4D4D4' } }, 'Language'),
              h('p', { className: 'text-sm fw-600' }, movie.language)
            ),
            h(
              'div',
              { className: 'details-spec-box stack-xs' },
              h('p', { className: 'text-xs', style: { color: '#D4D4D4' } }, 'Genres'),
              h('p', { className: 'text-sm fw-600' }, movie.genres.join(', '))
            )
          )
        )
      )
    )
  );

  const detailsBody = h(
    'section',
    { className: 'section-band' },
    h(
      'div',
      { className: 'container stack-xl' },
      h(
        'div',
        { className: 'stack-md' },
        h('h2', { style: { fontSize: '1.375rem', fontWeight: 600 } }, 'Principal Cast & Credits'),
        h(
          'div',
          { className: 'cast-grid' },
          ...movie.cast.map((person) =>
            h(
              'article',
              { className: 'card card-subtle card-pad-sm stack-xs' },
              h('p', { className: 'fw-600 text-sm' }, person.name),
              h('p', { className: 'text-xs text-muted' }, person.role)
            )
          )
        ),
        h(
          'div',
          { className: 'card card-pad-md stack-xs' },
          h('p', { className: 'text-xs fw-600 text-red' }, 'Auditorium Acoustic & Projection Spec'),
          h('p', { className: 'text-sm' }, movie.acousticSpec)
        )
      ),
      h(
        'div',
        { className: 'stack-md' },
        h('h2', { style: { fontSize: '1.375rem', fontWeight: 600 } }, 'Cinemas & Showtimes'),
        h(
          'div',
          { className: 'showtime-grid' },
          ...showtimes.map((st) =>
            h(
              'article',
              { className: 'showtime-slot-card' },
              h(
                'div',
                { className: 'stack-xs' },
                h('p', { className: 'text-xs font-mono text-muted' }, st.dateLabel),
                h('p', { style: { fontSize: '1.125rem', fontWeight: 600 } }, st.timeLabel),
                h('p', { className: 'text-sm fw-600' }, st.cinemaName),
                h('p', { className: 'text-xs text-muted' }, `${st.city} · ${st.screenName}`)
              ),
              createLinkButton({
                href: `/movies/${movie.id}/book?showtime=${encodeURIComponent(st.id)}`,
                label: 'Select Seats',
                variant: 'primary',
                size: 'sm',
                fullWidth: true,
                rightIconName: 'arrow-right',
                onNavigate: app.navigate,
                state: { movie, searchIntent: app.state.searchIntent },
              })
            )
          )
        )
      )
    )
  );

  clearAndMount(container, h('div', null, hero, detailsBody));
  renderWatchlistButton();

  return app.subscribeWatchlist(() => {
    renderWatchlistButton();
  });
}
