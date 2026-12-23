import { useEffect, useState } from "react";
import { getCurrentUser, signOut } from "./api/client.js";
import CatalogAdminPage from "./pages/admin/CatalogAdminPage.jsx";
import SignIn from "./pages/auth/SignIn.jsx";
import Register from "./pages/auth/Register.jsx";
import Catalog from "./pages/customer/Catalog.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [authNotice, setAuthNotice] = useState("");
  const path = window.location.pathname.replace(/\/+$/, "") || "/";

  useEffect(() => {
    let ignoreResult = false;

    async function loadCurrentUser() {
      try {
        const currentUser = await getCurrentUser();
        if (!ignoreResult) setUser(currentUser);
      } catch (error) {
        if (!ignoreResult && error?.status !== 401) {
          setAuthNotice(
            error instanceof Error
              ? error.message
              : "We could not check your sign-in status.",
          );
        }
      } finally {
        if (!ignoreResult) setIsCheckingSession(false);
      }
    }

    loadCurrentUser();

    return () => {
      ignoreResult = true;
    };
  }, []);

  async function handleSignOut() {
    setIsSigningOut(true);
    setAuthNotice("");

    try {
      await signOut();
      setUser(null);
    } catch (error) {
      setAuthNotice(
        error instanceof Error
          ? error.message
          : "We could not sign you out. Please try again.",
      );
    } finally {
      setIsSigningOut(false);
    }
  }

  function handleSignedIn() {
    window.location.assign("/");
  }

  let page;
  if (path === "/signin") {
    page = <SignIn onSignedIn={handleSignedIn} />;
  } else if (path === "/register") {
    page = <Register />;
  } else if (path === "/admin" || path.startsWith("/admin/")) {
    if (isCheckingSession) {
      page = (
        <main className="route-state" role="status">
          <span className="loading-dot" aria-hidden="true" />
          Checking administrator access…
        </main>
      );
    } else if (user?.role === "admin") {
      page = <CatalogAdminPage />;
    } else {
      page = (
        <main className="route-state route-state--blocked">
          <p className="auth-card__eyebrow">Administrator area</p>
          <h1>Sign in with an administrator account</h1>
          <p>This area is available to the shop administrator.</p>
          <a className="hero-button" href="/signin">
            Go to sign in <span aria-hidden="true">↗</span>
          </a>
        </main>
      );
    }
  } else {
    page = <Catalog />;
  }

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
          <a className="brand" href="/" aria-label="Komjaay home">
            <span className="brand__mark" aria-hidden="true">
              K
            </span>
            <span className="brand__name">komjaay</span>
          </a>

          <nav className="site-nav" aria-label="Main navigation">
            <a href="/#product-catalog">Shop all</a>
            <a href="/#catalog-controls">Find a drink</a>
          </nav>

          <div className="header-actions">
            {isCheckingSession ? (
              <span className="header-status" role="status">
                Checking account…
              </span>
            ) : user ? (
              <>
                <span className="account-greeting">
                  <span className="account-greeting__label">Signed in as</span>
                  <strong title={user.login_name}>{user.login_name}</strong>
                </span>
                {user.role === "admin" && (
                  <a className="admin-link" href="/admin/catalog">
                    Admin
                  </a>
                )}
                <button
                  className="header-signout"
                  type="button"
                  onClick={handleSignOut}
                  disabled={isSigningOut}
                >
                  {isSigningOut ? "Signing out…" : "Sign out"}
                </button>
              </>
            ) : (
              <a className="header-cta" href="/signin">
                Sign in <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {authNotice && (
        <p className="site-notice" role="alert">
          {authNotice}
        </p>
      )}

      {page}

      <footer className="site-footer" id="shop-footer">
        <a className="footer-brand" href="/">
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
