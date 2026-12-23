export default function AuthLayout({ children }) {
  return (
    <main className="auth-page">
      <section className="auth-intro" aria-labelledby="auth-intro-title">
        <p className="auth-eyebrow">
          <span className="auth-eyebrow__dash" aria-hidden="true" />
          Your neighborhood drink shop
        </p>
        <h1 id="auth-intro-title">Good drinks. Easier days.</h1>
        <p className="auth-intro__description">
          Welcome to Komjaay. Sign in or create an account to get started with
          the shop.
        </p>

        <div className="auth-benefits" aria-label="Account benefits">
          <p>
            <span aria-hidden="true">✓</span> Your account, ready when you are
          </p>
          <p>
            <span aria-hidden="true">✓</span> Pickup and delivery in Phnom Penh
          </p>
        </div>

        <div className="auth-art" aria-hidden="true">
          <span className="auth-art__orbit auth-art__orbit--outer" />
          <span className="auth-art__orbit auth-art__orbit--inner" />
          <span className="auth-art__spark auth-art__spark--left">✦</span>
          <span className="auth-art__spark auth-art__spark--right">✦</span>
          <span className="auth-art__can">
            <span className="auth-art__can-rim" />
            <span className="auth-art__can-mark">K</span>
            <span className="auth-art__can-label">
              GOOD
              <br />
              DRINKS
            </span>
          </span>
          <span className="auth-art__caption">
            A little refresh goes a long way
          </span>
        </div>
      </section>

      <section className="auth-card" aria-label="Account form">
        {children}
      </section>
    </main>
  );
}
