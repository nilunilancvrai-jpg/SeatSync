import { h, clearAndMount } from '../utils/dom.js';
import { EmptyState, createLinkButton } from '../components/ui.js';

export function renderNotFoundView(container, app) {
  clearAndMount(
    container,
    h(
      'div',
      { className: 'container page-section-pad' },
      EmptyState({
        iconName: 'compass',
        title: 'Page Not Found',
        message: 'The SeatSync route you requested does not exist. Explore our theatrical catalog or return home.',
        actionNode: h(
          'div',
          { style: { display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'center' } },
          createLinkButton({
            href: '/',
            label: 'Go Home',
            variant: 'primary',
            onNavigate: app.navigate,
          }),
          createLinkButton({
            href: '/movies',
            label: 'Browse Movies',
            variant: 'outline',
            onNavigate: app.navigate,
          })
        ),
      })
    )
  );
  return null;
}
