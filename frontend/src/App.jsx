import BackendStatus from "./components/BackendStatus";
const sections = [
  ["Customer", "Catalog · Cart · Checkout · My Orders"],
  ["Admin", "Catalog · Stock · Orders · B2B approvals"],
  ["Account", "Sign in · Registration"],
];

export default function App() {
  return (
    <main className="app-shell">
      <header className="site-header">
        <a className="brand" href="/">
          Komjaay
        </a>
        <nav aria-label="Main navigation">
          <a href="#customer">Shop</a>
          <a href="#admin">Admin</a>
          <a href="#auth">Sign in</a>
        </nav>
      </header>

      <section className="welcome">
        <p className="eyebrow">E-commerce starter</p>
        <h1>Welcome to Komjaay</h1>
        <p>The storefront and management pages will be built here.</p>
        <BackendStatus />
      </section>

      <section className="section-grid" aria-label="Application areas">
        {sections.map(([title, description]) => (
          <article
            className="section-card"
            id={title === "Account" ? "auth" : title.toLowerCase()}
            key={title}
          >
            <h2>{title}</h2>
            <p>{description}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
