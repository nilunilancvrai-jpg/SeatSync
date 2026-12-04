import { MOVIES } from './movies.js';

export const HERO_AUDITORIUM_IMAGE = '/assets/images/hero_cinema_auditorium_1796295093679.jpg';

export const FEATURED_FILMS = MOVIES.filter((movie) => movie.isFeaturedOnHome);

export const SCORING_PROFILES = [
  {
    id: 'best-overall',
    label: 'Best Overall',
    summary:
      'Balances sightline symmetry, comfortable viewing distance, contiguous group seating, and fair ticket pricing into a single deterministic ranking.',
    splitBehavior:
      'Prioritizes consecutive seats; evaluates 3+2 adjacent-row clusters only if unbroken rows are unavailable.',
    weights: [
      { label: 'Center Alignment', percentage: 35 },
      { label: 'Row Viewing Distance', percentage: 30 },
      { label: 'Group Contiguity', percentage: 20 },
      { label: 'Price Efficiency', percentage: 15 },
    ],
    exampleOutcome: 'Row G · Seats 7–10 (4 consecutive seats, balanced eye-level elevation)',
  },
  {
    id: 'best-viewing',
    label: 'Best Viewing Experience',
    summary:
      'Maximizes optical geometry and acoustic sweet-spot placement in the mid-to-upper central auditorium zone regardless of tier cost.',
    splitBehavior:
      'Keeps the group centered within the 36-degree optimal horizontal field of view.',
    weights: [
      { label: 'Center Alignment', percentage: 45 },
      { label: 'Row Viewing Distance', percentage: 40 },
      { label: 'Acoustic Sweet Spot', percentage: 15 },
      { label: 'Price Efficiency', percentage: 0 },
    ],
    exampleOutcome: 'Row H · Seats 8–11 (Premier center axis, direct Dolby Atmos focal zone)',
  },
  {
    id: 'best-budget',
    label: 'Best Budget',
    summary:
      'Finds the highest-scoring contiguous standard-tier arrangement that keeps total group spend low without forcing extreme front-row neck strain.',
    splitBehavior:
      'Filters out front-two-row edge seats before ranking lowest total group fare.',
    weights: [
      { label: 'Price Efficiency', percentage: 50 },
      { label: 'Row Viewing Distance', percentage: 25 },
      { label: 'Center Alignment', percentage: 15 },
      { label: 'Aisle Accessibility', percentage: 10 },
    ],
    exampleOutcome: 'Row D · Seats 5–8 (Standard tier, uncompromised sightline below recliner surcharge)',
  },
];

export const CINEMA_FORMATS = [
  {
    id: 'imax-laser',
    name: 'IMAX Laser Auditoriums',
    summary:
      'Floor-to-ceiling curved screens paired with dual 4K laser projection and 12-channel overhead sound geometry.',
    specs: [
      'Optimal viewing rows: 55% to 75% screen distance',
      'Steep stadium rake eliminates head obstruction',
      'Dedicated companion and wheelchair spaces on mid-tier landing',
    ],
  },
  {
    id: 'dolby-cinema',
    name: 'Dolby Cinema Suites',
    summary:
      'Deep-contrast HDR projection calibrated for midnight blacks alongside dynamic object-based spatial audio.',
    specs: [
      'Acoustic sweet spot calibrated across center 6 columns',
      'Wide-pitch cushioned seating with zero-glare step lighting',
      'Dual-aisle layout for uninterrupted mid-row access',
    ],
  },
  {
    id: 'premier-recliner',
    name: 'Premier Recliner Halls',
    summary:
      'Generous row spacing with motorized headrests and quiet side-table separation for longer feature presentations.',
    specs: [
      'Extra legroom clearance across every tier',
      'Paired loveseat and group-pod configurations supported',
      'Color-contrast row markers for low-light navigation',
    ],
  },
];
