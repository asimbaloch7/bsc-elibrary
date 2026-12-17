import { Link } from 'react-router-dom';

export function PolicyLinks() {
  return (
    <nav className="policy-links" aria-label="Library policies">
      <Link to="/privacy-policy">Privacy Policy</Link>
      <Link to="/terms-of-service">Terms of Service</Link>
    </nav>
  );
}
