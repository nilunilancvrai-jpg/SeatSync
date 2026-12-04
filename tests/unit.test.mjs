import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { MOVIES } from '../public/js/data/movies.js';
import {
  createAuditoriumSeatsForShowtime,
  generateDemoBookingReference,
  getShowtimesForMovie,
} from '../public/js/data/showtimes.js';
import { filterAndSortMovies, filterFeaturedFilms } from '../public/js/utils/filmFilter.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('catalog fixtures have 8 unique titles and valid local poster/backdrop assets', () => {
  assert.equal(MOVIES.length, 8);
  const ids = new Set(MOVIES.map((m) => m.id));
  assert.equal(ids.size, 8);

  for (const movie of MOVIES) {
    assert.ok(movie.posterUrl.startsWith('/assets/images/'));
    assert.ok(movie.backdropUrl.startsWith('/assets/images/'));
    const posterFile = path.join(ROOT_DIR, 'public', movie.posterUrl);
    const backdropFile = path.join(ROOT_DIR, 'public', movie.backdropUrl);
    assert.equal(fs.existsSync(posterFile), true, `Missing poster: ${posterFile}`);
    assert.equal(fs.existsSync(backdropFile), true, `Missing backdrop: ${backdropFile}`);
  }
});

test('showtimes and auditorium generator produce valid demo seats and unique booking refs', () => {
  const showtimes = getShowtimesForMovie(MOVIES[0]);
  assert.equal(showtimes.length, 3);
  assert.ok(showtimes[0].cinemaName);
  assert.ok(showtimes[0].screenName);
  assert.ok(showtimes[0].dateTimeLabel);

  const seats = createAuditoriumSeatsForShowtime(showtimes[0], {
    confirmedSeatIds: [`${showtimes[0].id}-D-5`],
  });
  assert.equal(seats.length, 96);
  const confirmedSeat = seats.find((s) => s.seat_id === `${showtimes[0].id}-D-5`);
  assert.equal(confirmedSeat.availability_status, 'booked');

  const refA = generateDemoBookingReference();
  const refB = generateDemoBookingReference();
  assert.match(refA, /^SS-\d{8}-[A-Z0-9]{6}$/);
  assert.notEqual(refA, refB);
});

test('filterFeaturedFilms handles format tabs, search queries, and watchlist filtering', () => {
  const featured = MOVIES.filter((m) => m.isFeaturedOnHome);
  assert.equal(featured.length, 4);

  assert.equal(filterFeaturedFilms(featured, 'All', '', []).length, 4);
  assert.equal(filterFeaturedFilms(featured, 'IMAX Laser', '', []).length, 2);
  assert.equal(filterFeaturedFilms(featured, 'All', 'Orbital', []).length, 1);
  assert.equal(filterFeaturedFilms(featured, 'Watchlist', '', ['orbital-horizon']).length, 1);
});

test('filterAndSortMovies handles genre, language, collection, and sort order', () => {
  const baseFilter = {
    search: '',
    genre: 'All',
    language: 'All',
    format: 'All',
    sort: 'featured',
    collection: 'all',
  };

  assert.equal(
    filterAndSortMovies(MOVIES, { ...baseFilter, genre: 'Science Fiction' }, []).length,
    3
  );
  assert.equal(
    filterAndSortMovies(MOVIES, { ...baseFilter, language: 'Japanese' }, []).length,
    1
  );

  const shortestFirst = filterAndSortMovies(
    MOVIES,
    { ...baseFilter, sort: 'duration-asc' },
    []
  );
  assert.equal(shortestFirst[0].title, 'The Aurora Express');

  const alphaFirst = filterAndSortMovies(
    MOVIES,
    { ...baseFilter, sort: 'title-asc' },
    []
  );
  assert.equal(alphaFirst[0].title, 'Atelier de Minuit');
});

test('enforces clean simplified architecture with no booking history, auth, or Supabase runtime calls', () => {
  for (const removedPath of [
    'src',
    'server.mjs',
    'vite.config.ts',
    'tsconfig.json',
    'index.html',
    'supabase/functions',
    'backend/supabase_bridge.py',
    'public/vendor/supabase.umd.js',
    'public/js/services/authService.js',
    'public/js/services/bookingService.js',
    'public/js/services/supabaseClient.js',
    'public/js/views/bookingsView.js',
  ]) {
    assert.equal(
      fs.existsSync(path.join(ROOT_DIR, removedPath)),
      false,
      `Removed artifact should not exist: ${removedPath}`
    );
  }

  const jsFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else jsFiles.push(full);
    }
  }
  walk(path.join(ROOT_DIR, 'public/js'));

  assert.ok(jsFiles.length >= 10);
  for (const file of jsFiles) {
    assert.equal(file.endsWith('.js'), true, `Non-JS file in public/js: ${file}`);
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(content.toLowerCase().includes('supabase'), false, `Unexpected Supabase ref in ${file}`);
    assert.equal(content.includes('find_consecutive'), false, `Seat logic leaked into JS: ${file}`);
    assert.equal(content.includes('analyzeGroupSeating'), false, `Seat logic leaked into JS: ${file}`);
  }
});
