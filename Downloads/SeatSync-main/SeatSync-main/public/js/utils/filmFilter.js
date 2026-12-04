export function filterFeaturedFilms(films, activeTab, searchQuery, watchlistIds) {
  const normalizedQuery = (searchQuery || '').trim().toLowerCase();

  return films.filter((film) => {
    const matchesTab =
      activeTab === 'All'
        ? true
        : activeTab === 'Watchlist'
          ? watchlistIds.includes(film.id)
          : film.primaryFormat === activeTab || film.formats.includes(activeTab);

    if (!matchesTab) return false;
    if (!normalizedQuery) return true;

    return (
      film.title.toLowerCase().includes(normalizedQuery) ||
      film.genres.some((g) => g.toLowerCase().includes(normalizedQuery)) ||
      film.director.toLowerCase().includes(normalizedQuery) ||
      film.formats.some((f) => f.toLowerCase().includes(normalizedQuery)) ||
      film.language.toLowerCase().includes(normalizedQuery) ||
      film.description.toLowerCase().includes(normalizedQuery)
    );
  });
}

export function filterAndSortMovies(movies, filter, watchlistIds) {
  const normalizedSearch = (filter.search || '').trim().toLowerCase();

  const filtered = movies.filter((movie) => {
    if (filter.collection === 'trending' && !movie.isTrending) return false;
    if (filter.collection === 'popular' && !movie.isPopular) return false;
    if (filter.collection === 'watchlist' && !watchlistIds.includes(movie.id)) return false;

    if (filter.genre !== 'All' && !movie.genres.includes(filter.genre)) return false;
    if (filter.language !== 'All' && movie.language !== filter.language) return false;
    if (filter.format !== 'All' && !movie.formats.includes(filter.format)) return false;

    if (!normalizedSearch) return true;

    return (
      movie.title.toLowerCase().includes(normalizedSearch) ||
      movie.director.toLowerCase().includes(normalizedSearch) ||
      movie.language.toLowerCase().includes(normalizedSearch) ||
      movie.genres.some((g) => g.toLowerCase().includes(normalizedSearch)) ||
      movie.cast.some((c) => c.name.toLowerCase().includes(normalizedSearch)) ||
      movie.formats.some((f) => f.toLowerCase().includes(normalizedSearch)) ||
      movie.description.toLowerCase().includes(normalizedSearch)
    );
  });

  const sorted = [...filtered];
  switch (filter.sort) {
    case 'popularity':
      sorted.sort((a, b) => b.popularityScore - a.popularityScore);
      break;
    case 'title-asc':
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case 'duration-desc':
      sorted.sort((a, b) => b.durationMinutes - a.durationMinutes);
      break;
    case 'duration-asc':
      sorted.sort((a, b) => a.durationMinutes - b.durationMinutes);
      break;
    case 'year-desc':
      sorted.sort(
        (a, b) => b.releaseYear - a.releaseYear || b.popularityScore - a.popularityScore
      );
      break;
    case 'featured':
    default:
      break;
  }

  return sorted;
}
