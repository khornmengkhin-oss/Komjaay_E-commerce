import { useEffect, useState } from "react";
import { getCurrentUser, signOut } from "./api/client.js";
import BusinessReviewPage from "./pages/admin/BusinessReviewPage.jsx";
import CatalogAdminPage from "./pages/admin/CatalogAdminPage.jsx";
import DiscountTiersPage from "./pages/admin/DiscountTiersPage.jsx";
import DeliveryAreasPage from "./pages/admin/DeliveryAreasPage.jsx";
import OrdersAdminPage from "./pages/admin/OrdersAdminPage.jsx";
import SignIn from "./pages/auth/SignIn.jsx";
import Register from "./pages/auth/Register.jsx";
import BusinessApplicationPage from "./pages/customer/BusinessApplicationPage.jsx";
import Checkout from "./pages/customer/Checkout.jsx";
import Catalog from "./pages/customer/Catalog.jsx";
import MyOrders from "./pages/customer/MyOrders.jsx";
import NotificationsPage from "./pages/NotificationsPage.jsx";
import ShoppingPage from "./pages/customer/ShoppingPage.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [authNotice, setAuthNotice] = useState("");
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const productDetailMatch = path.match(/^\/products\/(\d+)$/);
  const isAdminRoute = path === "/admin" || path.startsWith("/admin/");
  const signInHref =
    path === "/" ? "/signin" : "/signin?next=" + encodeURIComponent(path);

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
    const destination = new URLSearchParams(window.location.search).get("next");
    window.location.assign(
      destination?.startsWith("/") &&
        !destination.startsWith("//") &&
        !destination.includes("\\")
        ? destination
        : "/",
    );
  }

  let page;
  if (path === "/signin") {
    page = <SignIn onSignedIn={handleSignedIn} />;
  } else if (path === "/register") {
    page = <Register />;
  } else if (productDetailMatch || path === "/cart") {
    page = isCheckingSession ? (
      <main className="route-state" role="status">
        <span className="loading-dot" aria-hidden="true" />
        Preparing your shopping space…
      </main>
    ) : (
      <ShoppingPage
        isAuthenticated={Boolean(user)}
        productId={productDetailMatch ? Number(productDetailMatch[1]) : undefined}
      />
    );
  } else if (path === "/checkout") {
    page = isCheckingSession ? (
      <main className="route-state" role="status">
        <span className="loading-dot" aria-hidden="true" />
        Preparing your checkout…
      </main>
    ) : (
      <Checkout isAuthenticated={Boolean(user)} userId={user?.id} />
    );
  } else if (path === "/orders") {
    page = isCheckingSession ? (
      <main className="route-state" role="status">
        <span className="loading-dot" aria-hidden="true" />
        Loading your orders…
      </main>
    ) : (
      <MyOrders isAuthenticated={Boolean(user)} />
    );
  } else if (path === "/notifications") {
    page = isCheckingSession ? (
      <main className="route-state" role="status">
        <span className="loading-dot" aria-hidden="true" />
        Loading your notifications…
      </main>
    ) : (
      <NotificationsPage user={user} />
    );
  } else if (path === "/business-application") {
    page = isCheckingSession ? (
      <main className="route-state" role="status">
        <span className="loading-dot" aria-hidden="true" />
        Loading your business application…
      </main>
    ) : (
      <BusinessApplicationPage
        isAuthenticated={Boolean(user)}
        isCustomer={user?.role === "customer"}
      />
    );
  } else if (path === "/admin" || path.startsWith("/admin/")) {
    if (isCheckingSession) {
      page = (
        <main className="route-state" role="status">
          <span className="loading-dot" aria-hidden="true" />
          Checking administrator access…
        </main>
      );
    } else if (user?.role === "admin") {
      page = path === "/admin/discount-tiers" ? (
        <DiscountTiersPage />
      ) : path === "/admin/delivery-areas" ? (
        <DeliveryAreasPage />
      ) : path === "/admin/orders" ? (
        <OrdersAdminPage />
      ) : path === "/admin/business-applications" ? (
        <BusinessReviewPage />
      ) : (
        <CatalogAdminPage />
      );
    } else {
      page = (
        <main className="route-state route-state--blocked">
          <p className="auth-card__eyebrow">Administrator area</p>
          <h1>Sign in with an administrator account</h1>
          <p>This area is available to the shop administrator.</p>
          <a className="hero-button" href={signInHref}>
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
      <a className="skip-link" href="#app-content">
        Skip to content
      </a>

      <header className={isAdminRoute ? "site-header site-header--admin" : "site-header"}>
        <div className="site-header__inner">
          <a className="brand" href="/" aria-label="Komjaay home">
            <img
              className="brand__mark"
              src="/images/komjaay-logo-mark.png"
              alt=""
              aria-hidden="true"
              width="36"
              height="36"
            />
            <span className="brand__name">Komjaay</span>
          </a>

          {isAdminRoute ? (
            <span className="site-nav__context">Shop administration</span>
          ) : (
            <nav className="site-nav" aria-label="Main navigation">
              <a href="/#product-catalog">Shop</a>
              {user && (
                <a href="/notifications" aria-current={path === "/notifications" ? "page" : undefined}>
                  Notifications
                </a>
              )}
              {user?.role === "customer" && <a href="/orders">My orders</a>}
              {user?.role !== "admin" && (
                <a href="/business-application">Business</a>
              )}
              {user?.role === "admin" && (
                <a href="/admin/catalog">Admin</a>
              )}
            </nav>
          )}

          <div className="header-actions">
            <a className="cart-link" href="/cart" aria-label="View your cart">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 4h2l2.1 10.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 1.9-1.4L21 8H6" />
                <circle cx="10" cy="20" r="1" />
                <circle cx="18" cy="20" r="1" />
              </svg>
              Cart
            </a>
            {isCheckingSession ? (
              <span className="header-status" role="status">
                Checking account…
              </span>
            ) : user ? (
              <>
                <span className="account-greeting">
                  <span className="account-greeting__label">Account</span>
                  <strong title={user.login_name}>{user.login_name}</strong>
                </span>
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
              <a className="header-cta" href={signInHref}>
                Sign in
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

      <div className="app-content" id="app-content" tabIndex="-1">
        {page}
      </div>

      <footer className="site-footer" id="shop-footer">
        <div className="site-footer__identity">
          <a className="footer-brand" href="/">
            <img
              src="/images/komjaay-logo-mark.png"
              alt=""
              aria-hidden="true"
              width="28"
              height="28"
            />
            <span>Komjaay</span>
          </a>
          <p>Everyday drinks, made easy to find.</p>
        </div>
        {user?.role === "customer" && (
          <a className="back-to-top" href="/orders">My orders</a>
        )}
        {user?.role === "customer" && (
          <a className="back-to-top" href="/business-application">Business application</a>
        )}
        <a className="back-to-top" href="#top">
          Back to top ↑
        </a>
      </footer>
    </div>
  );
}
