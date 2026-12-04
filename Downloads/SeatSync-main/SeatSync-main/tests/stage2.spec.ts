import { expect, test } from '@playwright/test';

test.describe('SeatSync Discovery, Navigation & Responsive E2E Verification', () => {
  test('homepage loads without console errors and filters featured films', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /Find your movie\. Find your people\./i })
    ).toBeVisible();

    const imageStatuses = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img')).map((img) => ({
        src: img.getAttribute('src'),
        complete: img.complete,
        naturalWidth: img.naturalWidth,
      }))
    );
    expect(imageStatuses.length).toBeGreaterThanOrEqual(5);
    for (const img of imageStatuses) {
      expect(img.complete, `Image not complete: ${img.src}`).toBe(true);
      expect(img.naturalWidth, `Broken image: ${img.src}`).toBeGreaterThan(0);
    }

    const searchInput = page.getByLabel(/Search films by title/i);
    await searchInput.fill('Orbital');
    await expect(page.getByText('Showing 1 of 4 featured films')).toBeVisible();
    await page.getByRole('button', { name: 'Clear movie search' }).click();
    await expect(page.getByText('Showing 4 of 4 featured films')).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join('; ')}`).toEqual([]);
  });

  test('movie catalog loads, searches, filters by genre/language, and sorts accurately', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/movies');
    await expect(
      page.getByRole('heading', { name: /Explore Movies & Auditorium Formats/i })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Trending Now' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Popular Across Formats' })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'All Movies' })).toBeVisible();
    await expect(page.getByText('Showing 8 of 8 titles')).toBeVisible();

    const catalogSearch = page.getByLabel('Search Movies');
    await catalogSearch.fill('Élodie Marchand');
    await expect(page.getByText('Showing 1 of 8 titles')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Atelier de Minuit' })).toBeVisible();

    await catalogSearch.fill('nonexistent-xyz-movie');
    await expect(
      page.getByRole('heading', { name: 'No movies match these filters' })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Reset All Filters' }).click();
    await expect(page.getByText('Showing 8 of 8 titles')).toBeVisible();

    await page.getByLabel('Genre').selectOption('Science Fiction');
    await expect(page.getByText('Showing 3 of 8 titles')).toBeVisible();
    await page.getByLabel('Genre').selectOption('All');

    await page.getByLabel('Language').selectOption('Japanese');
    await expect(page.getByText('Showing 1 of 8 titles')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Kuroshio Drift' })).toBeVisible();
    await page.getByLabel('Language').selectOption('All');

    await page.getByLabel('Sort By').selectOption('duration-asc');
    const firstShortestTitle = await page
      .locator('section[aria-labelledby="all-movies-heading"] h3 a')
      .first()
      .textContent();
    expect(firstShortestTitle?.trim()).toBe('The Aurora Express');

    await page.getByLabel('Sort By').selectOption('title-asc');
    const firstAlphaTitle = await page
      .locator('section[aria-labelledby="all-movies-heading"] h3 a')
      .first()
      .textContent();
    expect(firstAlphaTitle?.trim()).toBe('Atelier de Minuit');

    expect(consoleErrors).toEqual([]);
  });

  test('movie details navigation, metadata, trailer modal, watchlist persistence, direct Book Now flow, and back navigation', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/movies');

    await page
      .locator('section[aria-labelledby="all-movies-heading"] h3 a', {
        hasText: 'Orbital Horizon',
      })
      .click();

    await expect(page).toHaveURL(/\/movies\/orbital-horizon$/);
    await expect(
      page.getByRole('heading', { name: 'Orbital Horizon', level: 1 })
    ).toBeVisible();
    await expect(page.getByText('Elena Vance').first()).toBeVisible();
    await expect(page.getByText('Nadia Sorensen')).toBeVisible();
    await expect(page.getByText('2h 28m (148 min)')).toBeVisible();
    await expect(page.getByText('PG-13').first()).toBeVisible();

    const detailImgs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img')).map((img) => ({
        src: img.getAttribute('src'),
        complete: img.complete,
        naturalWidth: img.naturalWidth,
      }))
    );
    for (const img of detailImgs) {
      expect(img.complete, `Image not complete: ${img.src}`).toBe(true);
      expect(img.naturalWidth, `Broken image: ${img.src}`).toBeGreaterThan(0);
    }

    await page.getByRole('button', { name: /Watch Trailer Preview/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Watchlist toggle and persistence across reload and pages
    const watchlistBtn = page.getByRole('button', { name: /Add to Watchlist/i });
    await watchlistBtn.click();
    await expect(page.getByRole('button', { name: /In Watchlist/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // Book Now routes directly into the seat-selection page (never Watchlist or /auth)
    await page.getByRole('button', { name: /^Book Now$/i }).first().click();
    await expect(page).toHaveURL(/\/movies\/orbital-horizon\/book$/);
    await expect(
      page.getByRole('heading', { name: /Select Seats · Orbital Horizon/i })
    ).toBeVisible();

    // Return to movie details and go back to /movies
    await page.goBack();
    await expect(page).toHaveURL(/\/movies\/orbital-horizon$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/movies$/);

    await page.reload();
    await page.getByRole('tab', { name: /Watchlist \(1\)/i }).click();
    await expect(
      page.locator('section[aria-labelledby="all-movies-heading"] h3 a', {
        hasText: 'Orbital Horizon',
      })
    ).toBeVisible();

    await page.getByRole('link', { name: 'SeatSync home' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('tab', { name: /Watchlist \(1\)/i }).click();
    await expect(page.getByText('Showing 1 of 4 featured films')).toBeVisible();

    await page.goto('/movies/solstice-echo');
    await expect(page.getByText('Classification Pending')).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('mobile responsiveness across all routes including seat selection and bookings (375x812)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });

    for (const route of [
      '/',
      '/movies',
      '/movies/orbital-horizon',
      '/movies/orbital-horizon/book',
    ]) {
      await page.goto(route);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow detected on ${route}`
      ).toBeLessThanOrEqual(overflow.innerWidth);
    }

    await page.goto('/');
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.locator('#mobile-nav-drawer')).toBeVisible();
    await page.locator('#mobile-nav-drawer').getByRole('link', { name: 'Movies' }).click();
    await expect(page).toHaveURL(/\/movies$/);
    await expect(page.locator('#mobile-nav-drawer')).toBeHidden();
  });

  test('preserves booking search intent from home to catalog to movie details to seat selection and checks tablet layout', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/');

    await page.getByLabel('Party Size').selectOption('6');
    await page.getByLabel('Seating Priority').selectOption('best-viewing');
    await page.getByRole('button', { name: 'Find Movies' }).click();

    await expect(page).toHaveURL(/\/movies$/);
    await expect(page.getByText('Booking Search Context Active')).toBeVisible();
    await expect(page.getByText(/6 Tickets · Best Viewing Experience/)).toBeVisible();

    await page
      .locator('section[aria-labelledby="all-movies-heading"] h3 a', {
        hasText: 'Kuroshio Drift',
      })
      .click();
    await expect(page).toHaveURL(/\/movies\/kuroshio-drift$/);

    await page.getByRole('button', { name: /^Book Now$/i }).first().click();
    await expect(page).toHaveURL(/\/movies\/kuroshio-drift\/book$/);
    await expect(page.getByText('6 Tickets').first()).toBeVisible();
    await expect(page.getByLabel('SeatSync Priority')).toHaveValue('best-viewing');

    const tabletOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(tabletOverflow.scrollWidth).toBeLessThanOrEqual(tabletOverflow.innerWidth);
  });
});
