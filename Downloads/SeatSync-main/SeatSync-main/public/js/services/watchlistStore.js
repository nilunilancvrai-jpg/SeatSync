const WATCHLIST_STORAGE_KEY = 'seatsync.watchlist.v1';

function readStoredWatchlist() {
  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function writeStoredWatchlist(ids) {
  try {
    window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }
}

class WatchlistStore {
  constructor() {
    this.ids = readStoredWatchlist();
    this.listeners = new Set();

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        if (event.key === WATCHLIST_STORAGE_KEY) {
          this.ids = readStoredWatchlist();
          this.notify();
        }
      });
    }
  }

  getIds() {
    return this.ids;
  }

  isInWatchlist(movieId) {
    return this.ids.includes(movieId);
  }

  toggle(movieId) {
    if (this.ids.includes(movieId)) {
      this.ids = this.ids.filter((id) => id !== movieId);
    } else {
      this.ids = [...this.ids, movieId];
    }
    writeStoredWatchlist(this.ids);
    this.notify();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    for (const listener of this.listeners) {
      listener(this.ids);
    }
  }
}

export const watchlistStore = new WatchlistStore();
