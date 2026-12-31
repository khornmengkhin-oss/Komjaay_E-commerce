import { useEffect, useMemo, useState } from "react";
import { getNotifications, markNotificationRead } from "../api/client.js";
import "./notifications.css";

function formatNotificationDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(`${String(value).replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function relatedItemLink(notification, role) {
  if (notification.order_id) {
    const base = role === "admin" ? "/admin/orders" : "/orders";
    return `${base}#order-${notification.order_id}`;
  }
  if (notification.business_application_id) {
    const base = role === "admin" ? "/admin/business-applications" : "/business-application";
    return `${base}#application-${notification.business_application_id}`;
  }
  return null;
}

export default function NotificationsPage({ user }) {
  const [notifications, setNotifications] = useState([]);
  const [isLoading, setIsLoading] = useState(Boolean(user));
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!user) {
      setIsLoading(false);
      return undefined;
    }

    let ignoreResult = false;
    setIsLoading(true);
    setLoadError("");
    getNotifications()
      .then((items) => {
        if (!ignoreResult) setNotifications(items);
      })
      .catch((error) => {
        if (!ignoreResult) {
          setLoadError(
            error instanceof Error ? error.message : "We could not load your notifications.",
          );
        }
      })
      .finally(() => {
        if (!ignoreResult) setIsLoading(false);
      });

    return () => {
      ignoreResult = true;
    };
  }, [user, loadAttempt]);

  const unreadCount = useMemo(
    () => notifications.reduce((count, item) => count + (item.is_read ? 0 : 1), 0),
    [notifications],
  );

  async function markAsRead(notification) {
    setSavingId(notification.id);
    setActionError("");
    try {
      const result = await markNotificationRead(notification.id);
      setNotifications((current) =>
        current.map((item) => item.id === result.notification.id ? result.notification : item),
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "We could not mark this notification as read.",
      );
    } finally {
      setSavingId(null);
    }
  }

  if (!user) {
    return (
      <main className="notifications-page">
        <section className="notifications-access-state">
          <p className="eyebrow">Your Komjaay account</p>
          <h1>Sign in to see your notifications</h1>
          <p>Order updates and business application notices appear here.</p>
          <a className="hero-button" href="/signin?next=%2Fnotifications">
            Sign in <span aria-hidden="true">↗</span>
          </a>
        </section>
      </main>
    );
  }

  return (
    <main className="notifications-page">
      <header className="notifications-heading">
        <div>
          <p className="eyebrow">Your Komjaay account</p>
          <h1>Notifications</h1>
          <p>Order and business application updates for this account.</p>
        </div>
        <span className="notifications-unread-count" aria-live="polite">
          {unreadCount} unread
        </span>
      </header>

      {isLoading && (
        <div className="notifications-message" role="status">
          <span className="loading-dot" aria-hidden="true" /> Loading notifications…
        </div>
      )}

      {!isLoading && loadError && (
        <div className="notifications-message notifications-message--error" role="alert">
          <p>We couldn’t load your notifications: {loadError}</p>
          <button
            className="cart-retry-button"
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !loadError && actionError && (
        <p className="notifications-message notifications-message--error" role="alert">
          {actionError}
        </p>
      )}

      {!isLoading && !loadError && notifications.length === 0 && (
        <section className="notifications-empty">
          <span aria-hidden="true">♧</span>
          <h2>You’re all caught up</h2>
          <p>New order and business application updates will appear here.</p>
        </section>
      )}

      {!isLoading && !loadError && notifications.length > 0 && (
        <section className="notifications-list" aria-label="Your notifications">
          {notifications.map((notification) => {
            const href = relatedItemLink(notification, user.role);
            const isSaving = savingId === notification.id;
            return (
              <article
                className={`notification-card${notification.is_read ? "" : " notification-card--unread"}`}
                key={notification.id}
              >
                <div className="notification-card__indicator" aria-hidden="true" />
                <div className="notification-card__content">
                  <p>{notification.message}</p>
                  <time dateTime={`${String(notification.created_at).replace(" ", "T")}Z`}>
                    {formatNotificationDate(notification.created_at)}
                  </time>
                  {href && <a className="notification-card__link" href={href}>Open related item ↗</a>}
                </div>
                <div className="notification-card__actions">
                  <span className="notification-card__status">
                    {notification.is_read ? "Read" : "New"}
                  </span>
                  {!notification.is_read && (
                    <button
                      className="notification-read-button"
                      type="button"
                      onClick={() => markAsRead(notification)}
                      disabled={savingId !== null}
                    >
                      {isSaving ? "Saving…" : "Mark as read"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
