export default function AuthLayout({ children }) {
  return (
    <main className="auth-page">
      <section className="auth-intro" aria-labelledby="auth-intro-title">
        <h1 id="auth-intro-title">Good drinks. Easier days.</h1>
        <p className="auth-intro__description">
          Sign in or create an account to save your cart, place an order, and
          follow its progress.
        </p>

        <img
          className="auth-art"
          src="/images/komjaay-komreuk-couple-cart.jpg"
          alt="A couple sharing a ride on a red rail cart at sunset"
          width="2048"
          height="1365"
          loading="lazy"
        />
      </section>

      <section className="auth-card" aria-label="Account form">
        {children}
      </section>
    </main>
  );
}
