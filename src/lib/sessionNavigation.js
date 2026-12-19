import { membershipGate } from './membership.js';

const publicLinks = [
  { to: '/privacy-policy', label: 'Privacy Policy' },
  { to: '/terms-of-service', label: 'Terms of Service' },
];
const memberLinks = [
  { to: '/', label: 'Explore books' },
  { to: '/my-books', label: 'My books' },
  { to: '/profile', label: 'My profile' },
];
const staffLinks = [
  { to: '/admin/dashboard', label: 'Dashboard' },
  { to: '/admin/books', label: 'Manage books' },
  { to: '/admin/categories', label: 'Categories' },
  { to: '/admin/requests', label: 'Book requests' },
  { to: '/admin/issue', label: 'Issue book' },
  { to: '/admin/activity', label: 'Borrow activity' },
  { to: '/admin/members', label: 'Members' },
  { to: '/admin/reports', label: 'Reports' },
];

// Navigation visibility follows the same membership gate as private routes.
// Hiding links is not a replacement for route guards and Firestore rules.
export function footerNavigation({ user, profile, loading, verified }) {
  const allowed = !loading && membershipGate(profile, user?.uid, verified) === 'allowed';
  const groups = [];
  if (allowed) {
    groups.push({ title: 'Library', links: memberLinks });
    if (['admin', 'secretary'].includes(profile.role)) {
      groups.push({ title: 'Library management', links: staffLinks });
    }
  } else if (!loading && !user) {
    groups.push({ title: 'Get started', links: [
      { to: '/', label: 'Home' },
      { to: '/login', label: 'Sign in' },
      { to: '/register', label: 'Create an account' },
    ] });
  }
  groups.push({ title: 'Policies', links: publicLinks });
  return groups;
}

export function publicSessionAction({user, loading}) {
  return user ? 'logout' : loading ? null : 'login';
}

// Navigate only after the authentication provider confirms sign-out.
export async function logoutAndNavigate(logout, navigate) {
  await logout();
  navigate('/login', { replace: true });
}
