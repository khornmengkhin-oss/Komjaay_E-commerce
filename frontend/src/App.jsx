import Catalog from "./pages/customer/Catalog.jsx";

export default function App() {
  return (
    <div className="site-frame" id="top">
      <div className="promo-bar">
        <div className="promo-bar__inner">
          <p>
            <span className="promo-dot" aria-hidden="true" />
            Drinks for good days
          </p>
          <p>Pickup and delivery in supported Phnom Penh areas</p>
        </div>
      </div>

      <header className="site-header">
        <div className="site-header__inner">
          <a className="brand" href="#top" aria-label="Komjaay home">
            <span className="brand__mark" aria-hidden="true">
              K
            </span>
            <span className="brand__name">komjaay</span>
          </a>

          <nav className="site-nav" aria-label="Main navigation">
            <a href="#product-catalog">Shop all</a>
            <a href="#catalog-controls">Find a drink</a>
          </nav>

          <a className="header-cta" href="#product-catalog">
            Browse drinks <span aria-hidden="true">↗</span>
          </a>
        </div>
      </header>

      <Catalog />

      <footer className="site-footer" id="shop-footer">
        <a className="footer-brand" href="#top">
          Komjaay
        </a>
        <p>Everyday drinks, made easy to find.</p>
        <a className="back-to-top" href="#top">
          Back to top ↑
        </a>
      </footer>
    </div>
  );
}
