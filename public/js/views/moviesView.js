import { h, clearAndMount } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import {
  CATALOG_DATA_DISCLOSURE,
  MOVIES,
  MOVIE_GENRES,
  MOVIE_LANGUAGES,
} from '../data/movies.js';
import { filterAndSortMovies } from '../utils/filmFilter.js';
import {
  AlertBanner,
  EmptyState,
  MovieCard,
  createButton,
} from '../components/ui.js';

const PRIORITY_LABELS = {
  'best-overall': 'Best Overall',
  'best-viewing': 'Best Viewing Experience',
  'best-budget': 'Best Budget',
};

export function renderMoviesView(container, app) {
  const initialQuery = app.state.searchIntent?.movieQuery || '';
  const filterState = {
    search: initialQuery,
    genre: 'All',
    language: 'All',
    format: 'All',
    sort: 'featured',
    collection: 'all',
  };

  const root = h('div', { className: 'catalog-page' });
  clearAndMount(container, root);

  const intentBannerWrap = h('div', null);
  const collectionTabsWrap = h('div', {
    className: 'tablist',
    role: 'tablist',
    'aria-label': 'Movie collections',
  });
  const countEl = h('p', { className: 'text-sm text-muted' });
  const resultsMount = h('div', { className: 'stack-xl' });

  const searchInput = h('input', {
    id: 'catalog-search',
    type: 'search',
    className: 'input-control has-left-icon',
    placeholder: 'Title, actor, director, language...',
    value: filterState.search,
  });

  const genreSelect = h(
    'select',
    { id: 'catalog-genre', className: 'select-control' },
    h('option', { value: 'All' }, 'All Genres'),
    ...MOVIE_GENRES.map((g) => h('option', { value: g }, g))
  );

  const languageSelect = h(
    'select',
    { id: 'catalog-language', className: 'select-control' },
    h('option', { value: 'All' }, 'All Languages'),
    ...MOVIE_LANGUAGES.map((lang) => h('option', { value: lang }, lang))
  );

  const formatSelect = h(
    'select',
    { id: 'catalog-format', className: 'select-control' },
    h('option', { value: 'All' }, 'All Formats'),
    h('option', { value: 'IMAX Laser' }, 'IMAX Laser'),
    h('option', { value: 'Dolby Cinema' }, 'Dolby Cinema'),
    h('option', { value: 'Standard' }, 'Standard')
  );

  const sortSelect = h(
    'select',
    { id: 'catalog-sort', className: 'select-control' },
    h('option', { value: 'featured' }, 'Featured Order'),
    h('option', { value: 'popularity' }, 'Highest Popularity'),
    h('option', { value: 'title-asc' }, 'Title (A–Z)'),
    h('option', { value: 'duration-desc' }, 'Runtime (Longest)'),
    h('option', { value: 'duration-asc' }, 'Runtime (Shortest)'),
    h('option', { value: 'year-desc' }, 'Release Year')
  );

  function resetFilters() {
    filterState.search = '';
    filterState.genre = 'All';
    filterState.language = 'All';
    filterState.format = 'All';
    filterState.sort = 'featured';
    filterState.collection = 'all';

    searchInput.value = '';
    genreSelect.value = 'All';
    languageSelect.value = 'All';
    formatSelect.value = 'All';
    sortSelect.value = 'featured';
    renderCatalog();
  }

  function renderIntentBanner() {
    const intent = app.state.searchIntent;
    intentBannerWrap.replaceChildren();
    if (!intent) return;

    const summary = `${intent.partySize} ${intent.partySize === 1 ? 'Ticket' : 'Tickets'} · ${
      PRIORITY_LABELS[intent.priority] || intent.priority
    }${intent.cinemaQuery && intent.cinemaQuery !== 'All Cities' ? ` · ${intent.cinemaQuery}` : ''}`;

    intentBannerWrap.appendChild(
      AlertBanner({
        tone: 'info',
        title: 'Booking Search Context Active',
        message: h(
          'div',
          { className: 'row-between' },
          h('span', null, summary),
          createButton({
            label: 'Clear Search Context',
            variant: 'ghost',
            size: 'sm',
            onClick: () => {
              app.setSearchIntent(null);
              renderIntentBanner();
            },
          })
        ),
      })
    );
  }

  function renderCatalog() {
    const watchlistIds = app.getWatchlistIds();
    const filtered = filterAndSortMovies(MOVIES, filterState, watchlistIds);

    const collectionOptions = [
      { id: 'all', label: 'All Movies' },
      { id: 'trending', label: 'Trending' },
      { id: 'popular', label: 'Popular' },
      { id: 'watchlist', label: `Watchlist (${watchlistIds.length})` },
    ];

    collectionTabsWrap.replaceChildren(
      ...collectionOptions.map((opt) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': filterState.collection === opt.id ? 'true' : 'false',
            className: `tab-btn${filterState.collection === opt.id ? ' is-active' : ''}`,
            onClick: () => {
              filterState.collection = opt.id;
              renderCatalog();
            },
          },
          opt.label
        )
      )
    );

    countEl.textContent = `Showing ${filtered.length} of ${MOVIES.length} titles`;

    if (filtered.length === 0) {
      resultsMount.replaceChildren(
        EmptyState({
          iconName: 'film',
          title: 'No movies match these filters',
          message:
            filterState.collection === 'watchlist'
              ? 'Save films using the bookmark icon on any poster card to keep track of them here.'
              : 'Adjust your search query, genre, language, or format filter to see available titles.',
          actionNode: createButton({
            label: 'Reset All Filters',
            variant: 'primary',
            size: 'sm',
            onClick: resetFilters,
          }),
        })
      );
      return;
    }

    const showEditorialBands =
      filterState.collection === 'all' &&
      !filterState.search.trim() &&
      filterState.genre === 'All' &&
      filterState.language === 'All' &&
      filterState.format === 'All' &&
      filterState.sort === 'featured';

    const sections = [];
    if (showEditorialBands) {
      const trendingMovies = MOVIES.filter((m) => m.isTrending);
      const popularMovies = MOVIES.filter((m) => m.isPopular);

      sections.push(
        h(
          'section',
          { 'aria-labelledby': 'trending-heading', className: 'stack-md' },
          h('h2', { id: 'trending-heading', style: { fontSize: '1.375rem', fontWeight: 600 } }, 'Trending Now'),
          h(
            'div',
            { className: 'movies-grid' },
            ...trendingMovies.map((movie) =>
              MovieCard({
                movie,
                isSaved: watchlistIds.includes(movie.id),
                onToggleWatchlist: (id) => app.toggleWatchlist(id),
                onNavigate: app.navigate,
                searchIntent: app.state.searchIntent,
              })
            )
          )
        ),
        h(
          'section',
          { 'aria-labelledby': 'popular-heading', className: 'stack-md' },
          h('h2', { id: 'popular-heading', style: { fontSize: '1.375rem', fontWeight: 600 } }, 'Popular Across Formats'),
          h(
            'div',
            { className: 'movies-grid' },
            ...popularMovies.map((movie) =>
              MovieCard({
                movie,
                isSaved: watchlistIds.includes(movie.id),
                onToggleWatchlist: (id) => app.toggleWatchlist(id),
                onNavigate: app.navigate,
                searchIntent: app.state.searchIntent,
              })
            )
          )
        )
      );
    }

    sections.push(
      h(
        'section',
        { 'aria-labelledby': 'all-movies-heading', className: 'stack-md' },
        h('h2', { id: 'all-movies-heading', style: { fontSize: '1.375rem', fontWeight: 600 } }, 'All Movies'),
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
      )
    );

    resultsMount.replaceChildren(...sections);
  }

  searchInput.addEventListener('input', (e) => {
    filterState.search = e.target.value;
    renderCatalog();
  });
  genreSelect.addEventListener('change', (e) => {
    filterState.genre = e.target.value;
    renderCatalog();
  });
  languageSelect.addEventListener('change', (e) => {
    filterState.language = e.target.value;
    renderCatalog();
  });
  formatSelect.addEventListener('change', (e) => {
    filterState.format = e.target.value;
    renderCatalog();
  });
  sortSelect.addEventListener('change', (e) => {
    filterState.sort = e.target.value;
    renderCatalog();
  });

  root.appendChild(
    h(
      'div',
      { className: 'container stack-lg' },
      h(
        'div',
        { className: 'catalog-header' },
        h('p', { className: 'hero-kicker' }, 'Theatrical Discovery'),
        h('h1', { style: { fontSize: 'clamp(1.75rem, 3vw, 2.375rem)', fontWeight: 600 } }, 'Explore Movies & Auditorium Formats'),
        h('p', { className: 'text-sm text-muted', style: { maxWidth: '44rem' } }, CATALOG_DATA_DISCLOSURE.explanation),
        intentBannerWrap
      ),
      h(
        'div',
        { className: 'catalog-filters-box' },
        h(
          'div',
          { className: 'catalog-filter-grid' },
          h(
            'div',
            { className: 'field catalog-search-cell' },
            h('label', { className: 'field-label', htmlFor: 'catalog-search' }, 'Search Movies'),
            h(
              'div',
              { className: 'field-control-wrap' },
              h('span', { className: 'field-icon-left' }, icon('search', 16)),
              searchInput
            )
          ),
          h(
            'div',
            { className: 'field' },
            h('label', { className: 'field-label', htmlFor: 'catalog-genre' }, 'Genre'),
            genreSelect
          ),
          h(
            'div',
            { className: 'field' },
            h('label', { className: 'field-label', htmlFor: 'catalog-language' }, 'Language'),
            languageSelect
          ),
          h(
            'div',
            { className: 'field' },
            h('label', { className: 'field-label', htmlFor: 'catalog-format' }, 'Format'),
            formatSelect
          ),
          h(
            'div',
            { className: 'field' },
            h('label', { className: 'field-label', htmlFor: 'catalog-sort' }, 'Sort By'),
            sortSelect
          )
        ),
        h('div', { className: 'row-between' }, collectionTabsWrap, countEl)
      ),
      resultsMount
    )
  );

  renderIntentBanner();
  renderCatalog();

  return app.subscribeWatchlist(() => {
    renderCatalog();
  });
}
