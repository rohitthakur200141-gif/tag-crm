export const metadata = { title: 'Page not found · TAG CRM' };

// For an address that doesn't exist, and for notFound() (an old brochure link, a deleted deal).
// In two languages at once: reading the visitor's own choice here would make every page of the CRM slower.
export default function NotFound() {
  return (
    <main className="soft-leave">
      <div className="soft-card">
        <b className="lost-mark" aria-hidden="true">404</b>
        <h2>This page isn’t here</h2>
        <p>The link may be old, or typed wrong.</p>
        <p lang="hi">यह पेज नहीं मिला। लिंक पुराना या गलत हो सकता है।</p>
        <a className="btn btn-primary btn-lg" href="/">Go to the home page</a>
      </div>
    </main>
  );
}
