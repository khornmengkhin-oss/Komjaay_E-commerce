import { useEffect, useState } from "react";
import {
  getAdminBusinessApplications,
  reviewBusinessApplication,
} from "../../api/client.js";
import "./catalog-admin.css";
import "./business-review.css";

const MAX_REJECTION_REASON_LENGTH = 1000;

function formatDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(`${String(value).replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function dateTimeValue(value) {
  return value ? `${String(value).replace(" ", "T")}Z` : undefined;
}

export default function BusinessReviewPage() {
  const [applications, setApplications] = useState([]);
  const [reasons, setReasons] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [savingApplicationId, setSavingApplicationId] = useState(null);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let ignoreResult = false;

    async function loadApplications() {
      setIsLoading(true);
      setLoadError("");
      try {
        const result = await getAdminBusinessApplications();
        if (!ignoreResult) setApplications(result);
      } catch (error) {
        if (!ignoreResult) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "We could not load business applications.",
          );
        }
      } finally {
        if (!ignoreResult) setIsLoading(false);
      }
    }

    loadApplications();
    return () => {
      ignoreResult = true;
    };
  }, [loadAttempt]);

  useEffect(() => {
    if (isLoading || !window.location.hash) return;
    const targetId = decodeURIComponent(window.location.hash.slice(1));
    document.getElementById(targetId)?.scrollIntoView({ block: "start" });
  }, [applications, isLoading]);

  function updateReason(applicationId, value) {
    setReasons((current) => ({ ...current, [applicationId]: value }));
    setActionError("");
    setNotice("");
  }

  async function review(application, decision) {
    const reason = (reasons[application.id] ?? "").trim();
    if (decision === "Rejected" && !reason) {
      setNotice("");
      setActionError(`Add a rejection reason for ${application.company_name}.`);
      return;
    }

    setSavingApplicationId(application.id);
    setActionError("");
    setNotice("");

    try {
      const result = await reviewBusinessApplication(
        application.id,
        decision,
        reason,
      );
      const reviewedApplication = result.application;
      setApplications((current) =>
        current.filter((item) => item.id !== reviewedApplication.id),
      );
      setReasons((current) => {
        const next = { ...current };
        delete next[application.id];
        return next;
      });
      setNotice(
        `${reviewedApplication.company_name} was ${decision.toLowerCase()}${
          reviewedApplication.reviewer_login_name
            ? ` by ${reviewedApplication.reviewer_login_name}`
            : ""
        }.`,
      );
    } catch (error) {
      if (error?.status === 409) {
        try {
          setApplications(await getAdminBusinessApplications());
        } catch {
          // Keep the current queue visible if the refresh also fails.
        }
      }
      setActionError(
        error instanceof Error
          ? error.message
          : "We could not save this review. Please try again.",
      );
    } finally {
      setSavingApplicationId(null);
    }
  }

  return (
    <main className="catalog-page admin-catalog-page business-review-page">
      <section className="admin-hero" aria-labelledby="business-review-title">
        <div className="admin-hero__copy">
          <h1 id="business-review-title">Business applications</h1>
          <p>
            Review applications and explain what customers can update before
            they apply again.
          </p>
        </div>
        <a className="admin-preview-link" href="/#product-catalog">
          View public shop <span aria-hidden="true">↗</span>
        </a>
      </section>

      <nav className="admin-section-nav" aria-label="Administrator settings">
        <a href="/notifications">Notifications</a>
        <a href="/admin/catalog">Catalog</a>
        <a href="/admin/discount-tiers">Quantity discounts</a>
        <a href="/admin/delivery-areas">Delivery areas</a>
        <a href="/admin/orders">Orders</a>
        <a href="/admin/business-applications" aria-current="page">
          Business applications
        </a>
      </nav>

      <section className="admin-panel business-review-panel" aria-labelledby="business-review-queue-title">
        <div className="admin-panel__heading">
          <div>
            <p className="admin-panel__eyebrow">Review queue</p>
            <h2 id="business-review-queue-title">Pending applications</h2>
          </div>
          <span className="business-review-count" aria-live="polite">
            {isLoading ? "Loading…" : `${applications.length} pending`}
          </span>
        </div>

        {notice && (
          <p className="admin-save-notice business-review-message" role="status">
            <span aria-hidden="true">✓</span> {notice}
          </p>
        )}
        {actionError && (
          <p className="admin-inline-error business-review-message" role="alert">
            <span aria-hidden="true">!</span> {actionError}
          </p>
        )}

        {isLoading && (
          <div className="admin-table-message" role="status">
            <span className="loading-dot" aria-hidden="true" />
            Loading applications…
          </div>
        )}
        {!isLoading && loadError && (
          <div className="admin-table-message business-review-load-error" role="alert">
            <p>We couldn’t load applications: {loadError}</p>
            <button
              className="admin-text-button"
              type="button"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              Try again
            </button>
          </div>
        )}
        {!isLoading && !loadError && applications.length === 0 && (
          <div className="admin-table-empty business-review-empty">
            <span aria-hidden="true">✓</span>
            <strong>All caught up</strong>
            <p>New Pending business applications will appear here.</p>
          </div>
        )}
        {!isLoading && !loadError && applications.length > 0 && (
          <div className="business-review-list">
            {applications.map((application) => {
              const isSaving = savingApplicationId === application.id;
              const isBusy = savingApplicationId !== null;

              return (
                <article
                  className="business-review-card"
                  id={`application-${application.id}`}
                  key={application.id}
                >
                  <header className="business-review-card__header">
                    <div>
                      <p className="business-review-card__eyebrow">
                        Application #{application.id}
                      </p>
                      <h3>{application.company_name}</h3>
                    </div>
                    <span className="business-review-pending">Pending</span>
                  </header>

                  <div className="business-review-applicant">
                    <span className="business-review-applicant__avatar" aria-hidden="true">
                      {(application.customer_login_name ?? "C").slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <span>Customer account</span>
                      <strong>{application.customer_login_name ?? "Customer"}</strong>
                    </div>
                    <p>
                      Submitted{" "}
                      <time dateTime={dateTimeValue(application.created_at)}>
                        {formatDate(application.created_at)}
                      </time>
                    </p>
                  </div>

                  <dl className="business-review-details">
                    <div>
                      <dt>Contact person</dt>
                      <dd>{application.contact_person}</dd>
                    </div>
                    <div>
                      <dt>Phone</dt>
                      <dd>{application.phone}</dd>
                    </div>
                    <div className="business-review-details__wide">
                      <dt>Business address</dt>
                      <dd>{application.business_address}</dd>
                    </div>
                  </dl>

                  <label className="admin-form-field business-review-reason">
                    <span>
                      Rejection reason <small>required to reject</small>
                    </span>
                    <textarea
                      value={reasons[application.id] ?? ""}
                      onChange={(event) => updateReason(application.id, event.target.value)}
                      maxLength={MAX_REJECTION_REASON_LENGTH}
                      placeholder="Explain what the customer should correct before reapplying."
                      disabled={isBusy}
                    />
                  </label>

                  <div className="business-review-actions">
                    <button
                      className="admin-primary-button admin-primary-button--compact"
                      type="button"
                      onClick={() => review(application, "Approved")}
                      disabled={isBusy}
                    >
                      {isSaving ? "Saving review…" : "Approve"}
                    </button>
                    <button
                      className="business-review-reject-button"
                      type="button"
                      onClick={() => review(application, "Rejected")}
                      disabled={isBusy}
                    >
                      Reject application
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
