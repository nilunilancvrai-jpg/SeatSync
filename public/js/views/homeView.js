import { h, clearAndMount } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import {
  CINEMA_FORMATS,
  FEATURED_FILMS,
  HERO_AUDITORIUM_IMAGE,
  SCORING_PROFILES,
} from '../data/showcase.js';
import { MOVIES } from '../data/movies.js';
import { filterFeaturedFilms } from '../utils/filmFilter.js';
import { EmptyState, MovieCard, createButton, createLinkButton } from '../components/ui.js';

export function renderHomeView(container, app) {
  let activeTab = 'All';
  let searchQuery = '';
  let activeProfileId = SCORING_PROFILES[0].id;

  let searchMovie = '';
  let searchCinema = 'All Cities';
  let searchPartySize = String(app.state.searchIntent?.partySize || 4);
  let searchPriority = app.state.searchIntent?.priority || 'best-overall';

  const root = h('div', null);
  clearAndMount(container, root);

  const featuredGridWrap = h('div', null);
  const featuredCountLabel = h('p', { className: 'text-sm text-muted' });
  const tabsWrap = h('div', { className: 'tablist', role: 'tablist', 'aria-label': 'Filter featured films' });
  const clearSearchWrap = h('span', null);
  const searchInput = h('input', {
    type: 'search',
    value: searchQuery,
    placeholder: 'Search featured films...',
    'aria-label': 'Search films by title, genre, director, or format',
    className: 'input-control has-left-icon',
  });

  const intelligencePanel = h('div', { className: 'card card-pad-lg' });
  const profileTabsWrap = h('div', {
    className: 'tablist tablist-white',
    role: 'tablist',
    'aria-label': 'SeatSync priority profiles',
  });

  function renderFeaturedSection() {
    const watchlistIds = app.getWatchlistIds();
    const filtered = filterFeaturedFilms(FEATURED_FILMS, activeTab, searchQuery, watchlistIds);

    featuredCountLabel.textContent = `Showing ${filtered.length} of ${FEATURED_FILMS.length} featured films`;

    const tabOptions = [
      { id: 'All', label: 'All' },
      { id: 'IMAX Laser', label: 'IMAX Laser' },
      { id: 'Dolby Cinema', label: 'Dolby Cinema' },
      { id: 'Standard', label: 'Standard' },
      { id: 'Watchlist', label: `Watchlist (${watchlistIds.length})` },
    ];

    tabsWrap.replaceChildren(
      ...tabOptions.map((opt) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': activeTab === opt.id ? 'true' : 'false',
            className: `tab-btn${activeTab === opt.id ? ' is-active' : ''}`,
            onClick: () => {
              activeTab = opt.id;
              renderFeaturedSection();
            },
          },
          opt.label
        )
      )
    );

    clearSearchWrap.replaceChildren();
    if (searchQuery) {
      clearSearchWrap.appendChild(
        h(
          'button',
          {
            type: 'button',
            className: 'icon-toggle-btn',
            'aria-label': 'Clear movie search',
            onClick: () => {
              searchQuery = '';
              searchInput.value = '';
              renderFeaturedSection();
            },
          },
          icon('x', 15)
        )
      );
    }

    if (filtered.length === 0) {
      featuredGridWrap.replaceChildren(
        EmptyState({
          iconName: 'film',
          title: 'No featured films match this view',
          message:
            activeTab === 'Watchlist'
              ? 'Save movies using the bookmark button on any poster card to track them here.'
              : 'Try clearing your search term or switching back to all formats.',
          actionNode: createButton({
            label: 'Show All Featured Films',
            variant: 'outline',
            size: 'sm',
            onClick: () => {
              activeTab = 'All';
              searchQuery = '';
              searchInput.value = '';
              renderFeaturedSection();
            },
          }),
        })
      );
    } else {
      featuredGridWrap.replaceChildren(
        h(
          'div',
          { className: 'movies-grid' },
          ...filtered.map((movie) =>
            MovieCard({
              movie,
              isSaved: watchlistIds.includes(movie.id),
              onToggleWatchlist: (id) => app.toggleWatchlist(id),
              onNavigate: app.navigate,
              searchIntent: app.state.searchIntent,
            })
          )
        )
      );
    }
  }

  function renderIntelligencePanel() {
    const profile =
      SCORING_PROFILES.find((p) => p.id === activeProfileId) || SCORING_PROFILES[0];

    profileTabsWrap.replaceChildren(
      ...SCORING_PROFILES.map((item) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': item.id === profile.id ? 'true' : 'false',
            className: `tab-btn${item.id === profile.id ? ' is-active' : ''}`,
            onClick: () => {
              activeProfileId = item.id;
              renderIntelligencePanel();
            },
          },
          item.label
        )
      )
    );

    intelligencePanel.replaceChildren(
      h(
        'div',
        { className: 'stack-md' },
        h(
          'div',
          { className: 'stack-xs' },
          h('span', { className: 'chip chip-red', style: { alignSelf: 'flex-start' } }, 'Python Scoring Engine'),
          h('h3', { style: { fontSize: '1.25rem', fontWeight: 600 } }, profile.label),
          h('p', { className: 'text-sm text-muted' }, profile.summary)
        ),
        h(
          'div',
          { className: 'stack-sm' },
          profile.weights.map((weight) =>
            h(
              'div',
              { className: 'stack-xs' },
              h(
                'div',
                { className: 'row-between text-xs' },
                h('span', { className: 'fw-600' }, weight.label),
                h('span', { className: 'font-mono text-muted' }, `${weight.percentage}%`)
              ),
              h(
                'div',
                { className: 'progress-track' },
                h('div', {
                  className: 'progress-fill',
                  style: { width: `${weight.percentage}%` },
                })
              )
            )
          )
        ),
        h(
          'div',
          { className: 'card card-subtle card-pad-sm stack-xs' },
          h('p', { className: 'text-xs fw-600 text-red' }, 'Sample Python Recommendation Output'),
          h('p', { className: 'text-sm fw-600 font-mono' }, profile.exampleOutcome),
          h('p', { className: 'text-xs text-muted' }, profile.splitBehavior)
        )
      )
    );
  }

  searchInput.addEventListener('input', (event) => {
    searchQuery = event.target.value;
    renderFeaturedSection();
  });

  // Hero + Quick Search Bar
  const quickSearchForm = h(
    'form',
    {
      className: 'quick-search-bar',
      'aria-label': 'Group ticket search bar',
      onSubmit: (event) => {
        event.preventDefault();
        app.setSearchIntent({
          movieQuery: searchMovie,
          cinemaQuery: searchCinema,
          partySize: Number(searchPartySize) || 4,
          priority: searchPriority,
        });
        app.navigate('/movies');
      },
    },
    h(
      'div',
      { className: 'quick-search-grid' },
      h(
        'div',
        { className: 'field' },
        h('label', { className: 'field-label', htmlFor: 'qs-movie' }, 'Movie'),
        h(
          'select',
          {
            id: 'qs-movie',
            className: 'select-control',
            value: searchMovie,
            onChange: (e) => {
              searchMovie = e.target.value;
            },
          },
          h('option', { value: '' }, 'All Showing Titles'),
          ...MOVIES.map((m) => h('option', { value: m.title }, m.title))
        )
      ),
      h(
        'div',
        { className: 'field' },
        h('label', { className: 'field-label', htmlFor: 'qs-cinema' }, 'Cinema / City'),
        h(
          'select',
          {
            id: 'qs-cinema',
            className: 'select-control',
            value: searchCinema,
            onChange: (e) => {
              searchCinema = e.target.value;
            },
          },
          h('option', { value: 'All Cities' }, 'All Cities & Screens'),
          h('option', { value: 'San Francisco' }, 'San Francisco · Metreon IMAX'),
          h('option', { value: 'Seattle' }, 'Seattle · Pacific Dolby Hall'),
          h('option', { value: 'Austin' }, 'Austin · Barton Creek')
        )
      ),
      h(
        'div',
        { className: 'field' },
        h('label', { className: 'field-label', htmlFor: 'qs-party' }, 'Party Size'),
        h(
          'select',
          {
            id: 'qs-party',
            className: 'select-control',
            value: searchPartySize,
            onChange: (e) => {
              searchPartySize = e.target.value;
            },
          },
          ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) =>
            h('option', { value: String(n) }, `${n} ${n === 1 ? 'Ticket' : 'Tickets'}`)
          )
        )
      ),
      h(
        'div',
        { className: 'field' },
        h('label', { className: 'field-label', htmlFor: 'qs-priority' }, 'Seating Priority'),
        h(
          'select',
          {
            id: 'qs-priority',
            className: 'select-control',
            value: searchPriority,
            onChange: (e) => {
              searchPriority = e.target.value;
            },
          },
          h('option', { value: 'best-overall' }, 'Best Overall'),
          h('option', { value: 'best-viewing' }, 'Best Viewing Experience'),
          h('option', { value: 'best-budget' }, 'Best Budget')
        )
      ),
      createButton({
        label: 'Find Movies',
        type: 'submit',
        variant: 'primary',
        size: 'md',
        fullWidth: true,
        rightIconName: 'arrow-right',
      })
    )
  );

  const heroSection = h(
    'section',
    { className: 'hero-band' },
    h(
      'div',
      { className: 'container' },
      h(
        'div',
        { className: 'hero-frame' },
        h(
          'div',
          { className: 'hero-media' },
          h('img', {
            src: HERO_AUDITORIUM_IMAGE,
            alt: 'Modern architectural cinema auditorium with tiered seating',
          }),
          h('div', { className: 'hero-scrim', 'aria-hidden': 'true' })
        ),
        h(
          'div',
          { className: 'hero-content-grid' },
          h(
            'div',
            { className: 'hero-copy-col' },
            h(
              'div',
              null,
              h('p', { className: 'hero-kicker' }, 'Intelligent Group Cinema Booking'),
              h('h1', { className: 'hero-title' }, 'Find your movie. Find your people.'),
              h(
                'p',
                { className: 'hero-subtitle' },
                'Coordinate group movie outings without split rows or awkward aisle gaps. Our Python arrangement engine analyzes live auditorium geometry to surface consecutive seats tailored to your party size.'
              ),
              h(
                'div',
                { className: 'hero-cta-row' },
                createLinkButton({
                  href: '/movies',
                  label: 'Explore Movies',
                  variant: 'primary',
                  size: 'lg',
                  rightIconName: 'arrow-right',
                  onNavigate: app.navigate,
                }),
                createLinkButton({
                  href: '/movies/orbital-horizon/book',
                  label: 'Try Interactive Seat Map',
                  variant: 'outline',
                  size: 'lg',
                  onNavigate: app.navigate,
                }),
                h(
                  'a',
                  { href: '#intelligence', className: 'hero-text-link' },
                  'How SeatSync Works'
                )
              )
            )
          )
        )
      ),
      quickSearchForm
    )
  );

  // Featured Slate Section
  const featuredSection = h(
    'section',
    { className: 'section-band', 'aria-labelledby': 'featured-slate-heading' },
    h(
      'div',
      { className: 'container' },
      h(
        'div',
        { className: 'section-header-row' },
        h(
          'div',
          null,
          h('h2', { id: 'featured-slate-heading', className: 'section-title' }, 'Featured Theatrical Slate'),
          h(
            'p',
            { className: 'section-subtitle' },
            'Curated premieres ready for instant group seat discovery and auditorium inspection.'
          )
        ),
        h(
          'div',
          { className: 'toolbar-inline' },
          createLinkButton({
            href: '/movies',
            label: 'Full Catalog',
            variant: 'outline',
            size: 'sm',
            rightIconName: 'arrow-right',
            onNavigate: app.navigate,
          })
        )
      ),
      h(
        'div',
        { className: 'filter-summary-row' },
        tabsWrap,
        h(
          'div',
          { className: 'field-control-wrap', style: { minWidth: '16rem', maxWidth: '22rem' } },
          h('span', { className: 'field-icon-left' }, icon('search', 16)),
          searchInput,
          h('span', { className: 'field-right-el' }, clearSearchWrap)
        )
      ),
      h('div', { style: { marginBottom: '1rem' } }, featuredCountLabel),
      featuredGridWrap
    )
  );

  // Intelligence Section
  const intelligenceSection = h(
    'section',
    { id: 'intelligence', className: 'section-band section-band-subtle', 'aria-labelledby': 'intelligence-heading' },
    h(
      'div',
      { className: 'container' },
      h(
        'div',
        { className: 'two-col-split' },
        h(
          'div',
          { className: 'stack-md' },
          h(
            'div',
            null,
            h('p', { className: 'hero-kicker' }, 'GroupSync & Python Arrangement Engine'),
            h('h2', { id: 'intelligence-heading', className: 'section-title', style: { marginTop: '0.5rem' } }, 'Every seat ranked by sightline, row depth, and group contiguity.'),
            h(
              'p',
              { className: 'section-subtitle' },
              'SeatSync runs consecutive-seat scoring and split-cluster fallback calculations inside our Python API, never duplicating recommendation logic in browser JavaScript.'
            )
          ),
          profileTabsWrap,
          h(
            'div',
            { className: 'feature-list-bordered' },
            h(
              'div',
              { className: 'feature-list-item stack-xs' },
              h('h3', { className: 'fw-600', style: { fontSize: '1rem' } }, '1. Consecutive Same-Row Priority'),
              h(
                'p',
                { className: 'text-sm text-muted' },
                'Scans uninterrupted blocks for 1 to 10 guests while explicitly avoiding walkway aisle splits.'
              )
            ),
            h(
              'div',
              { className: 'feature-list-item stack-xs' },
              h('h3', { className: 'fw-600', style: { fontSize: '1rem' } }, '2. Transparent Split-Row Fallbacks'),
              h(
                'p',
                { className: 'text-sm text-muted' },
                'When unbroken consecutive seats are sold out, evaluates paired clusters like 3 + 2 across adjacent rows.'
              )
            ),
            h(
              'div',
              { className: 'feature-list-item stack-xs' },
              h('h3', { className: 'fw-600', style: { fontSize: '1rem' } }, '3. Keyboard & Conflict-Safe Layout'),
              h(
                'p',
                { className: 'text-sm text-muted' },
                'Supports full arrow-key grid navigation and instant seat availability validation prior to booking confirmation.'
              )
            )
          )
        ),
        intelligencePanel
      )
    )
  );

  // Cinema Formats Section
  const formatsSection = h(
    'section',
    { id: 'cinemas', className: 'section-band section-band-bordered', 'aria-labelledby': 'formats-heading' },
    h(
      'div',
      { className: 'container' },
      h(
        'div',
        { className: 'section-header-row' },
        h(
          'div',
          null,
          h('h2', { id: 'formats-heading', className: 'section-title' }, 'Auditorium Formats & Acoustics'),
          h(
            'p',
            { className: 'section-subtitle' },
            'Screen geometry and seat-pitch standards used to calibrate SeatSync optical zones.'
          )
        )
      ),
      h(
        'div',
        { className: 'formats-grid' },
        ...CINEMA_FORMATS.map((fmt) =>
          h(
            'article',
            { className: 'card card-pad-md stack-sm' },
            h('h3', { style: { fontSize: '1.125rem', fontWeight: 600 } }, fmt.name),
            h('p', { className: 'text-sm text-muted' }, fmt.summary),
            h(
              'ul',
              { className: 'stack-xs divider-top' },
              ...fmt.specs.map((spec) =>
                h(
                  'li',
                  { className: 'text-xs text-muted', style: { display: 'flex', gap: '0.5rem', alignItems: 'flex-start' } },
                  h('span', { className: 'text-red', style: { marginTop: '2px' } }, icon('check', 13)),
                  h('span', null, spec)
                )
              )
            )
          )
        )
      )
    )
  );

  root.replaceChildren(heroSection, featuredSection, intelligenceSection, formatsSection);
  renderFeaturedSection();
  renderIntelligencePanel();

  return app.subscribeWatchlist(() => {
    renderFeaturedSection();
  });
}
