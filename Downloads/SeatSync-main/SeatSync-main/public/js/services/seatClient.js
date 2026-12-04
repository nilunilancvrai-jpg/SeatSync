/**
 * Thin HTTP client calling the Python seat recommendation backend.
 * Zero seat recommendation algorithm logic is implemented in JavaScript.
 */

export async function fetchSeatRecommendation({
  showtimeId,
  ticketQuantity,
  priority = 'best-overall',
  seats,
}) {
  const response = await fetch('/api/seats/recommend', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      showtimeId,
      ticketQuantity,
      priority,
      seats,
    }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload.error === 'string'
        ? payload.error
        : `Python recommendation API failed with status ${response.status}.`;
    throw new Error(message);
  }

  return payload;
}
