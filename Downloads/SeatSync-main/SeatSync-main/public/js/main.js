import { h, clearAndMount } from './utils/dom.js';
import { icon } from './utils/icons.js';
import { watchlistStore } from './services/watchlistStore.js';
import {
  BrandLogo,
  closeModal,
  openAccessibilityModal,
  openDesignSystemModal,
} from './components/ui.js';
import { renderHomeView } from './views/homeView.js';
import { renderMoviesView } from './views/moviesView.js';
import { renderMovieDetailsView } from './views/movieDetailsView.js';
import { renderBookingView } from './views/bookingView.js';
import { renderNotFoundView } from './views/notFoundView.js';

const appState = {
  searchIntent: null,
};

let currentUnmount = null;
let mobileMenuOpen = false;

function navigate(pathOrHash, nextState = null) {
  closeModal();

  if (nextState && Object.prototype.hasOwnProperty.call(nextState, 'searchIntent')) {
    appState.searchIntent = nextState.searchIntent || null;
  }

  if (pathOrHash.startsWith('/#')) {
    const hashTarget = pathOrHash.slice(1);
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
      renderCurrentRoute();
    }
    const targetEl = document.querySelector(hashTarget);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth' });
    }
    mobileMenuOpen = false;
    renderHeader();
    return;
  }

  const normalized = pathOrHash || '/';
  if (window.location.pathname + window.location.search !== normalized) {
    window.history.pushState({}, '', normalized);
  }
  mobileMenuOpen = false;
  renderCurrentRoute();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

const appApi = {
  state: appState,
  navigate,
  setSearchIntent(intent) {
    appState.searchIntent = intent;
  },
  getWatchlistIds() {
    return watchlistStore.getIds();
  },
  isInWatchlist(movieId) {
    return watchlistStore.isInWatchlist(movieId);
  },
  toggleWatchlist(movieId) {
    watchlistStore.toggle(movieId);
  },
  subscribeWatchlist(listener) {
    return watchlistStore.subscribe(listener);
  },
};

function renderHeader() {
  const headerEl = document.getElementById('site-header');
  if (!headerEl) return;

  const pathname = window.location.pathname;
  const navItems = [
    { href: '/movies', label: 'Movies', active: pathname.startsWith('/movies') },
    { href: '/#intelligence', label: 'Intelligence', active: false },
    { href: '/#intelligence', label: 'GroupSync', active: false },
    { href: '/#cinemas', label: 'Cinemas', active: false },
  ];

  const navLink = (item, mobile = false) =>
    h(
      'a',
      {
        href: item.href,
        className: `${mobile ? 'mobile-nav-link' : 'nav-link'}${item.active ? ' is-active' : ''}`,
        onClick: (event) => {
          if (!event.metaKey && !event.ctrlKey) {
            event.preventDefault();
            navigate(item.href);
          }
        },
      },
      item.label
    );

  const toggleBtn = h(
    'button',
    {
      type: 'button',
      className: 'mobile-menu-toggle',
      'aria-label': mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu',
      'aria-expanded': mobileMenuOpen ? 'true' : 'false',
      'aria-controls': 'mobile-nav-drawer',
      onClick: () => {
        mobileMenuOpen = !mobileMenuOpen;
        renderHeader();
      },
    },
    icon(mobileMenuOpen ? 'x' : 'menu', 20)
  );

  const mobileDrawer = h(
    'div',
    {
      id: 'mobile-nav-drawer',
      className: 'mobile-nav-drawer',
      hidden: !mobileMenuOpen,
    },
    h(
      'nav',
      { className: 'mobile-nav-list', 'aria-label': 'Mobile navigation' },
      ...navItems.map((item) => navLink(item, true))
    )
  );

  clearAndMount(
    headerEl,
    h(
      'div',
      { className: 'container navbar-inner' },
      h(
        'a',
        {
          href: '/',
          'aria-label': 'SeatSync home',
          onClick: (event) => {
            if (!event.metaKey && !event.ctrlKey) {
              event.preventDefault();
              navigate('/');
            }
          },
        },
        BrandLogo()
      ),
      h(
        'nav',
        { className: 'primary-nav', 'aria-label': 'Primary navigation' },
        ...navItems.map((item) => navLink(item, false))
      ),
      h(
        'div',
        { className: 'nav-actions' },
        h(
          'a',
          {
            href: '/movies/orbital-horizon/book',
            className: 'btn btn-primary btn-sm nav-account-btn',
            onClick: (event) => {
              if (!event.metaKey && !event.ctrlKey) {
                event.preventDefault();
                navigate('/movies/orbital-horizon/book');
              }
            },
          },
          icon('ticket', 14),
          h('span', null, 'Select Seats')
        ),
        toggleBtn
      )
    ),
    mobileDrawer
  );
}

function renderFooter() {
  const footerEl = document.getElementById('site-footer');
  if (!footerEl) return;

  const footerLink = (href, label) =>
    h(
      'a',
      {
        href,
        onClick: (event) => {
          if (!event.metaKey && !event.ctrlKey) {
            event.preventDefault();
            navigate(href);
          }
        },
      },
      label
    );

  clearAndMount(
    footerEl,
    h(
      'div',
      { className: 'container footer-inner' },
      h(
        'div',
        { className: 'footer-grid' },
        h(
          'div',
          { className: 'stack-sm' },
          BrandLogo(),
          h(
            'p',
            { className: 'text-sm text-muted', style: { maxWidth: '24rem' } },
            'Find your movie. Find your people. Let SeatSync coordinate consecutive group seating with transparent Python seat geometry analysis.'
          )
        ),
        h(
          'div',
          null,
          h('p', { className: 'footer-col-title' }, 'Platform'),
          h(
            'ul',
            { className: 'footer-links' },
            h('li', null, footerLink('/movies', 'Movie Catalog')),
            h('li', null, footerLink('/#intelligence', 'SeatSync Intelligence')),
            h('li', null, footerLink('/#intelligence', 'GroupSync Coordination')),
            h('li', null, footerLink('/movies/orbital-horizon/book', 'Interactive Seat Map'))
          )
        ),
        h(
          'div',
          null,
          h('p', { className: 'footer-col-title' }, 'Auditoriums & Accessibility'),
          h(
            'ul',
            { className: 'footer-links' },
            h('li', null, footerLink('/#cinemas', 'Cinema Formats')),
            h(
              'li',
              null,
              h(
                'button',
                {
                  type: 'button',
                  className: 'footer-link-btn',
                  onClick: () => openAccessibilityModal(),
                },
                'Keyboard & Accessibility Support'
              )
            ),
            h(
              'li',
              null,
              h(
                'button',
                {
                  type: 'button',
                  className: 'footer-link-btn',
                  onClick: () => openDesignSystemModal(),
                },
                'Design System & UI Tokens'
              )
            )
          )
        )
      ),
      h(
        'div',
        { className: 'footer-bottom' },
        h('p', null, `© ${new Date().getFullYear()} SeatSync. All rights reserved.`),
        h('p', null, 'HTML · CSS · JavaScript · Python Seat Engine')
      )
    )
  );
}

function renderCurrentRoute() {
  if (typeof currentUnmount === 'function') {
    currentUnmount();
    currentUnmount = null;
  }

  renderHeader();
  const mainEl = document.getElementById('main-content');
  if (!mainEl) return;

  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';

  if (pathname === '/') {
    currentUnmount = renderHomeView(mainEl, appApi);
    return;
  }

  if (pathname === '/movies') {
    currentUnmount = renderMoviesView(mainEl, appApi);
    return;
  }

  const bookingMatch = pathname.match(/^\/movies\/([^/]+)\/book$/);
  if (bookingMatch) {
    currentUnmount = renderBookingView(mainEl, appApi, {
      movieId: decodeURIComponent(bookingMatch[1]),
    });
    return;
  }

  const detailsMatch = pathname.match(/^\/movies\/([^/]+)$/);
  if (detailsMatch) {
    currentUnmount = renderMovieDetailsView(mainEl, appApi, {
      movieId: decodeURIComponent(detailsMatch[1]),
    });
    return;
  }

  currentUnmount = renderNotFoundView(mainEl, appApi);
}

window.addEventListener('popstate', () => {
  mobileMenuOpen = false;
  closeModal();
  renderCurrentRoute();
});

renderFooter();
renderCurrentRoute();
