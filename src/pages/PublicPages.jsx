import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, CalendarDays, ShieldCheck, LogOut } from 'lucide-react';
import { Footer } from '../components/Footer';
import { PolicyLinks } from '../components/PolicyLinks';
import logo from '../assets/logo-256.webp';
import { useAuth } from '../context/AuthContext';
import { publicSessionAction, logoutAndNavigate } from '../lib/sessionNavigation.js';
import { InstallApp } from '../pwa/InstallApp.jsx';
import './public-pages.css';

export function PublicHeaderView({ session }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const action = publicSessionAction(session);
  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await logoutAndNavigate(session.logout, navigate);
    } catch (err) {
      setError(err.message || 'Could not sign out. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <header className="public-header">
      <div className="public-header-inner">
        <Link to="/" className="brand">
          <img src={logo} alt="" width="44" height="44" />
          <span><strong>BSC Peshawar</strong><small>Student library</small></span>
        </Link>
        <div className="public-session-actions">
          {action === 'login' && <Link className="btn btn-ghost" to="/login">Sign in</Link>}
          {action === 'logout' && <button type="button" className="btn btn-ghost" disabled={busy} onClick={signOut}>
            <LogOut size={17} aria-hidden="true" /> {busy ? 'Signing out…' : 'Sign out'}
          </button>}
        </div>
      </div>
      {error && <p className="public-session-error banner banner-error" role="alert">{error}</p>}
    </header>
  );
}

function PublicHeader() {
  return <PublicHeaderView session={useAuth()} />;
}

export function PublicHome() {
  return (
    <div className="app-shell public-shell">
      <PublicHeader />
      <main className="public-main">
        <section className="public-hero panel">
          <img src={logo} alt="Baloch Students Council, Peshawar" width="112" height="112" />
          <div>
            <p className="public-kicker">Baloch Students Council, Peshawar</p>
            <h1>Read, learn and share.</h1>
            <p className="lead">BSC Peshawar is a student library portal for discovering available books, requesting physical copies, tracking loans and building a reading habit.</p>
            <p>Students register and verify their email, then wait for approval from the Education Secretary before accessing the library.</p>
            <div className="public-actions">
              <Link className="btn btn-primary" to="/register">Create student account</Link>
              <Link className="btn btn-ghost" to="/login">Sign in</Link>
              <InstallApp />
            </div>
          </div>
        </section>
        <section className="public-features" aria-label="How the library works">
          <article className="panel"><ShieldCheck size={24} aria-hidden="true" /><h2>Verified membership</h2><p>Only approved, active members can view the catalog and use library services.</p></article>
          <article className="panel"><BookOpen size={24} aria-hidden="true" /><h2>Find and request books</h2><p>Check availability and request books for collection from the library.</p></article>
          <article className="panel"><CalendarDays size={24} aria-hidden="true" /><h2>Read and return</h2><p>Follow your assigned due date and return each borrowed book within two months of issue.</p></article>
        </section>
        <section className="panel public-notice">
          <h2>Library membership guidelines</h2>
          <p>Take care of borrowed books and return them for the next reader. If a book is lost, the borrower must pay its full price to the library. Read our policies before joining.</p>
          <PolicyLinks />
        </section>
      </main>
      <Footer />
    </div>
  );
}

function PolicyPage({ title, intro, children }) {
  return (
    <div className="app-shell public-shell">
      <PublicHeader />
      <main className="public-main policy-main">
        <Link className="policy-back" to="/">← Back to home</Link>
        <article className="panel policy-document">
          <header>
            <p className="public-kicker">BSC Peshawar</p>
            <h1>{title}</h1>
            <p className="muted">{intro}</p>
          </header>
          {children}
        </article>
      </main>
      <Footer />
    </div>
  );
}

export function PrivacyPolicy() {
  return (
    <PolicyPage title="Privacy Policy" intro="How Baloch Students Council, Peshawar manages information in its student library portal.">
      <section>
        <h2>1. Information we collect</h2>
        <ul>
          <li>Account information: your name, email address, account identifier, email verification and membership status, and role.</li>
          <li>Profile information you or authorized library staff provide, including university and department.</li>
          <li>Library activity: book requests, issues, due dates, returns, lost or damaged copies, reading history and related staff decisions.</li>
          <li>Technical information needed to operate and protect the service, such as authentication events, browser information and request or security logs processed by our service providers.</li>
        </ul>
      </section>
      <section>
        <h2>2. Google Sign-In and passwords</h2>
        <p>If you choose Google Sign-In, Firebase Authentication uses your account identifier, name, email address and email verification information to sign you in and create or identify your library account. Basic profile information may be received by the authentication provider. We do not request access to your Gmail messages, Google Drive files or contacts. Google account information is used for authentication, membership verification and library account management, not advertising.</p>
        <p>For email-and-password accounts, Firebase Authentication manages passwords and email verification or password reset messages. Library staff do not receive your plaintext password. Never share your Google or library password with anyone.</p>
      </section>
      <section>
        <h2>3. How we use information</h2>
        <p>We use information to review membership, provide access to the library, manage book availability and circulation, track returns and reading activity, handle account support and security, and prepare library reports. Account and loan information is used to investigate missing copies and resolve circulation matters.</p>
      </section>
      <section>
        <h2>4. Access and sharing</h2>
        <p>Approved members can use the catalog and view their own library activity. Authorized administrators and Education Secretaries can access information needed for membership review, circulation, and reporting according to their roles. Library records may appear in staff reports and authorized exports.</p>
        <p>Google Firebase provides authentication and database services, and Cloudflare provides website hosting and delivery. These providers process information necessary to deliver and secure their services. Information may also be disclosed when required by applicable law. The library does not sell personal information or use Google account data for advertising.</p>
        <p>For provider information, see the <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy Policy</a> and <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer">Cloudflare Privacy Policy</a>.</p>
      </section>
      <section>
        <h2>5. Storage, security and browser data</h2>
        <p>Authentication and library information are stored using Firebase services. Access is restricted by authentication, account approval and role-based database rules. The service uses HTTPS and browser storage needed to maintain authentication and operate the portal. Signing out ends your session on that device; do not stay signed in on shared computers. No online service can guarantee absolute security.</p>
      </section>
      <section>
        <h3>Optional device notifications</h3>
        <p>If you turn on notifications, we store your device’s push subscription, account identifier and role to send book request or issue alerts through your browser’s push service. The lock screen alert omits names and book titles. Open the bell to turn off alerts on this device. Signing out also disconnects it. Inactive subscriptions expire after 90 days.</p>
      </section>
      <section>
        <h2>6. Retention and account deletion</h2>
        <p>We retain account information while needed to administer your membership and retain circulation history for inventory, reading reports and library accountability. Ask the Education Secretary to correct your information or submit a deletion request to an administrator. Outstanding loans and pending requests must be resolved before permanent account deletion. Deletion removes your sign-in account and member profile; historical circulation records and limited account-deletion safeguards may remain for library accountability and security.</p>
      </section>
      <section>
        <h2>7. Your choices and contact</h2>
        <p>You can review your own library profile and borrowing history when authorized, and request corrections, access or deletion by contacting the Education Secretary of Baloch Students Council, Peshawar. You can also manage or revoke Google Sign-In access in your Google Account settings. Revoking Google access does not itself delete your library records.</p>
        <p>Questions about privacy, data handling or this policy should be directed to the Education Secretary. Changes to the policy will be published on this page.</p>
      </section>
    </PolicyPage>
  );
}

export function TermsOfService() {
  return (
    <PolicyPage title="Terms of Service" intro="Membership, book borrowing and responsible use of BSC Peshawar.">
      <section>
        <h2>1. Membership and access</h2>
        <p>BSC Peshawar is operated by Baloch Students Council, Peshawar for student library services. By using the library, you agree to these rules. Provide accurate account information, verify your email and wait for Education Secretary approval. Pending, suspended or inactive accounts cannot access library services. Keep your credentials secure and do not share your account.</p>
      </section>
      <section>
        <h2>2. Borrowing and returning books</h2>
        <p>Book requests are subject to availability and staff approval. A request is not a confirmed loan until the library issues a copy. Students must collect and return physical books through authorized library staff and check their recorded due dates.</p>
        <div className="policy-callout">
          <h3>Maximum reading period: two months</h3>
          <p>Every student is required to finish reading and return each borrowed book within two months of the issue date. If an earlier due date has been assigned, the earlier due date applies. Return the book by that date and contact the Education Secretary before it becomes overdue.</p>
        </div>
      </section>
      <section>
        <h2>3. Lost and damaged books</h2>
        <div className="policy-callout">
          <h3>Lost books must be paid for in full</h3>
          <p>If a student loses a borrowed book, the student must pay the full price of that book to the library. Report the loss promptly to the Education Secretary, who will confirm the book's price and arrange settlement. The website does not collect payments online.</p>
        </div>
        <p>Take reasonable care of books. Do not mark, tear, deface or lend issued copies to others. Report damage promptly and follow the library administration's instructions for resolving it.</p>
      </section>
      <section>
        <h2>4. Responsible use</h2>
        <p>Use the catalog and reading records only for legitimate library purposes. Do not attempt to bypass account approval, access other members' private records, interfere with the service or misuse administrator features. Do not take or distribute unauthorized screenshots or copies of private library content or student information.</p>
      </section>
      <section>
        <h2>5. Suspension and account deletion</h2>
        <p>Authorized library staff may suspend or restrict membership for misuse, overdue loans or unresolved library obligations, following library procedures. Administrators may remove accounts. Resolve outstanding loans and requests before requesting deletion. Account deletion does not cancel responsibility for lost books.</p>
      </section>
      <section>
        <h2>6. Availability and updates</h2>
        <p>The portal assists with library management. Availability, loan records and requests are subject to confirmation by library staff. The portal may be temporarily unavailable for maintenance. Updates to these terms will be published here.</p>
      </section>
      <section>
        <h2>7. Contact and privacy</h2>
        <p>Contact the Education Secretary of Baloch Students Council, Peshawar for membership, book returns, lost-book settlement, corrections or questions about these terms. Read the <Link to="/privacy-policy">Privacy Policy</Link> for information about how we handle your personal data.</p>
      </section>
    </PolicyPage>
  );
}
