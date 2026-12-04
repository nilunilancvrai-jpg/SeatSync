import { expect, test } from '@playwright/test';

test.describe('SeatSync Confirm Seats, Digital Ticket & Removal Verification', () => {
  test('removes Booking History, login/auth UI, and Supabase/RLS error messages completely', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByRole('link', { name: /Bookings/i })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Booking History/i })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Sign In/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Sign In/i })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Account/i })).toHaveCount(0);

    // /bookings route no longer exists (renders clean 404 Not Found without auth/RLS warnings)
    await page.goto('/bookings');
    await expect(page.getByRole('heading', { name: 'Page Not Found' })).toBeVisible();
    await expect(page.getByText(/Supabase|RLS|authenticated user/i)).toHaveCount(0);

    await page.goto('/movies/orbital-horizon/book');
    await expect(page).toHaveURL(/\/movies\/orbital-horizon\/book$/);
    await expect(page.getByText(/Supabase|RLS|authenticated user/i)).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Book Now CTA on movie cards never opens Watchlist and routes straight to seat selection', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/movies');
    await expect(page.getByRole('tab', { name: 'Watchlist (0)' })).toBeVisible();

    await page.getByRole('link', { name: 'Book Now for Orbital Horizon' }).first().click();
    await expect(page).toHaveURL(/\/movies\/orbital-horizon\/book$/);
    await expect(
      page.getByRole('heading', { name: /Select Seats · Orbital Horizon/i })
    ).toBeVisible();

    await page.goto('/movies');
    await expect(page.getByRole('tab', { name: 'Watchlist (0)' })).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('keyboard navigation on seat grid works and validation blocks empty Confirm Seats', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    const bgColor = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bgColor).toBe('rgb(255, 255, 255)');

    await page.goto('/movies/orbital-horizon/book');

    // Clicking Confirm Seats before selecting seats fails validation cleanly (never shows Booking Confirmed)
    await page.getByRole('button', { name: 'Confirm Seats' }).click();
    await expect(
      page.getByText(/Please select seats on the layout or choose a recommended group first/i)
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Booking Confirmed' })).toHaveCount(0);

    // Keyboard navigation on seat map
    const firstSeat = page.getByRole('button', { name: /Seat A3,/i });
    await firstSeat.focus();
    await expect(firstSeat).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button', { name: /Seat A4,/i })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('button', { name: /Seat B4,/i })).toBeFocused();

    // Selecting only 1 of 2 required seats still fails validation
    await page.keyboard.press('Enter');
    await expect(page.getByText(/1 of 2 seats selected/i)).toBeVisible();
    await page.getByRole('button', { name: 'Confirm Seats' }).click();
    await expect(page.getByText(/Select 2 seats to match your requested ticket quantity/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Booking Confirmed' })).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });

  test('complete booking flow: seat suggestions, split fallback, Confirm Seats, View Ticket, and Print / Save as PDF', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/movies');
    await page.getByRole('link', { name: 'Book Now for Orbital Horizon' }).first().click();
    await expect(page).toHaveURL(/\/movies\/orbital-horizon\/book$/);

    // 1. Seat suggestions appear
    await expect(page.getByText(/Score \d+\/100/i)).toBeVisible();
    const selectRecommendedBtn = page.getByRole('button', { name: /Select Recommended/i });
    await expect(selectRecommendedBtn).toBeVisible();
    await selectRecommendedBtn.click();
    await expect(page.getByText(/2 of 2 seats selected — ready to confirm/i)).toBeVisible();

    // Test split fallback as well (5 tickets + Simulate Mid-Row Sold Out)
    const increaseQtyBtn = page.getByRole('button', { name: 'Increase ticket quantity' });
    await increaseQtyBtn.click();
    await increaseQtyBtn.click();
    await increaseQtyBtn.click();
    await expect(page.getByText('5 Tickets').first()).toBeVisible();

    await page.getByRole('button', { name: 'Simulate Mid-Row Sold Out' }).click();
    await expect(page.getByText('Consecutive same-row seats unavailable')).toBeVisible();
    await expect(page.getByText('Alternative Split Arrangements')).toBeVisible();

    // Restore standard seats and select suggested 5 consecutive seats
    await page.getByRole('button', { name: 'Restore Standard Preview Seats' }).click();
    await page.getByRole('button', { name: /Select Recommended/i }).click();
    await expect(page.getByText(/5 of 5 seats selected — ready to confirm/i)).toBeVisible();

    // 2. Click Confirm Seats -> Booking Confirmed screen
    await page.getByRole('button', { name: 'Confirm Seats' }).click();
    await expect(page.getByRole('heading', { name: 'Booking Confirmed' })).toBeVisible();
    await expect(page.getByText('Orbital Horizon')).toBeVisible();
    await expect(page.getByText('SeatSync Metreon Flagship')).toBeVisible();
    await expect(page.getByText(/4:15 PM/i)).toBeVisible();
    const bookingRefEl = page.locator('.confirm-details-grid').getByText(/^SS-\d{8}-[A-Z0-9]{6}$/);
    await expect(bookingRefEl).toBeVisible();
    const bookingRef = (await bookingRefEl.textContent())?.trim() || '';

    // 3. Click View Ticket -> complete digital movie ticket
    const viewTicketBtn = page.getByRole('button', { name: 'View Ticket' });
    await expect(viewTicketBtn).toBeVisible();
    await viewTicketBtn.click();

    const ticketCard = page.locator('.digital-ticket-card');
    await expect(ticketCard).toBeVisible();
    await expect(ticketCard.getByRole('heading', { name: 'Orbital Horizon' })).toBeVisible();
    await expect(ticketCard.getByText('SeatSync Metreon Flagship')).toBeVisible();
    await expect(ticketCard.getByText(/Screen 1/i)).toBeVisible();
    await expect(ticketCard.getByText(/4:15 PM/i)).toBeVisible();
    await expect(ticketCard.getByText('Booking Confirmed').first()).toBeVisible();
    await expect(ticketCard.getByText(bookingRef).first()).toBeVisible();

    const posterLoaded = await ticketCard.locator('img').evaluate((img: HTMLImageElement) => ({
      complete: img.complete,
      width: img.naturalWidth,
    }));
    expect(posterLoaded.complete).toBe(true);
    expect(posterLoaded.width).toBeGreaterThan(0);

    // 4. Print / Save as PDF triggers window.print()
    await page.evaluate(() => {
      (window as unknown as { __printCalls?: number }).__printCalls = 0;
      window.print = () => {
        (window as unknown as { __printCalls: number }).__printCalls += 1;
      };
    });
    await page.getByRole('button', { name: 'Print / Save as PDF' }).click();
    const printCalls = await page.evaluate(
      () => (window as unknown as { __printCalls?: number }).__printCalls || 0
    );
    expect(printCalls).toBe(1);

    // Confirm mobile viewport ticket renders with zero horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
