import { useEffect, useState } from "react";
import {
  getBusinessApplication,
  submitBusinessApplication,
} from "../../api/client.js";

const EMPTY_FORM = {
  company_name: "",
  contact_person: "",
  phone: "",
  business_address: "",
};

function formatDate(value) {
  if (!value) return "";
  const date = new Date(`${value.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

function formFromApplication(application) {
  return {
    company_name: application.company_name,
    contact_person: application.contact_person,
    phone: application.phone,
    business_address: application.business_address,
  };
}

function statusClass(status) {
  if (status === "Approved") return "business-status business-status--approved";
  if (status === "Rejected") return "business-status business-status--rejected";
  return "business-status";
}

export default function BusinessApplicationPage({ isAuthenticated, isCustomer }) {
  const [application, setApplication] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isLoading, setIsLoading] = useState(isAuthenticated && isCustomer);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!isAuthenticated || !isCustomer) {
      setIsLoading(false);
      return undefined;
    }

    let ignoreResult = false;
    setIsLoading(true);
    setLoadError("");

    getBusinessApplication()
      .then((savedApplication) => {
        if (!ignoreResult) {
          setApplication(savedApplication);
          if (savedApplication?.status === "Rejected") {
            setForm(formFromApplication(savedApplication));
          }
        }
      })
      .catch((requestError) => {
        if (!ignoreResult) {
          setLoadError(
            requestError instanceof Error
              ? requestError.message
              : "We could not load your business application.",
          );
        }
      })
      .finally(() => {
        if (!ignoreResult) setIsLoading(false);
      });

    return () => {
      ignoreResult = true;
    };
  }, [isAuthenticated, isCustomer, loadAttempt]);

  useEffect(() => {
    if (isLoading || !window.location.hash) return;
    const targetId = decodeURIComponent(window.location.hash.slice(1));
    document.getElementById(targetId)?.scrollIntoView({ block: "start" });
  }, [application, isLoading]);

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSubmitting(true);
    setSubmitError("");
    setNotice("");

    try {
      const savedApplication = await submitBusinessApplication(form);
      setApplication(savedApplication);
      setForm(EMPTY_FORM);
      setNotice("Your application was submitted and is now Pending review.");
    } catch (requestError) {
      if (requestError?.body?.application) {
        setApplication(requestError.body.application);
        if (requestError.body.application.status === "Rejected") {
          setForm(formFromApplication(requestError.body.application));
        }
      }
      setSubmitError(
        requestError instanceof Error
          ? requestError.message
          : "We could not submit your application.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!isAuthenticated) {
    return (
      <main className="orders-page business-application-page">
        <section className="cart-access-state">
          <p className="eyebrow">Your Komjaay account</p>
          <h1>Sign in to apply for a business account</h1>
          <p>Business applications are saved with your customer account.</p>
          <a className="hero-button" href="/signin?next=%2Fbusiness-application">
            Sign in <span aria-hidden="true">↗</span>
          </a>
        </section>
      </main>
    );
  }

  if (!isCustomer) {
    return (
      <main className="orders-page business-application-page">
        <section className="cart-access-state">
          <p className="eyebrow">Customer account required</p>
          <h1>Business applications are for customers</h1>
          <p>Sign in with a customer account to submit an application.</p>
        </section>
      </main>
    );
  }

  const canApply = !application || application.status === "Rejected";

  return (
    <main className="orders-page business-application-page">
      <header className="cart-page__heading">
        <div>
          <p className="eyebrow">Your Komjaay account</p>
          <h1>Business application</h1>
          <p>Share your business details to request a business account.</p>
        </div>
        <a className="cart-continue-link" href="/#product-catalog">
          <span aria-hidden="true">←</span> Continue shopping
        </a>
      </header>

      <p className="business-retail-note">
        Applying does not change your pricing. You can keep shopping and ordering at retail prices while your application is Pending.
      </p>

      {isLoading && (
        <div className="cart-message" role="status">
          <span className="loading-dot" aria-hidden="true" />
          Loading your application…
        </div>
      )}

      {!isLoading && loadError && (
        <div className="cart-message cart-message--error" role="alert">
          <p>We couldn’t load your application: {loadError}</p>
          <button
            className="cart-retry-button"
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && application && (
        <section
          className="checkout-card business-application-status"
          id={`application-${application.id}`}
          aria-labelledby="business-status-heading"
        >
          <div className="business-application-status__heading">
            <div>
              <p className="eyebrow">Latest application</p>
              <h2 id="business-status-heading">{application.company_name}</h2>
            </div>
            <span className={statusClass(application.status)}>{application.status}</span>
          </div>
          <dl className="business-application-details">
            <div><dt>Contact person</dt><dd>{application.contact_person}</dd></div>
            <div><dt>Phone</dt><dd>{application.phone}</dd></div>
            <div><dt>Business address</dt><dd>{application.business_address}</dd></div>
            <div><dt>Submitted</dt><dd>{formatDate(application.created_at)}</dd></div>
          </dl>
          {application.review_note && (
            <p className="business-review-note">
              <strong>Review note:</strong> {application.review_note}
            </p>
          )}
          {application.reviewed_at && (
            <p className="business-application-help">
              Reviewed{application.reviewer_login_name ? ` by ${application.reviewer_login_name}` : ""} on {formatDate(application.reviewed_at)}.
            </p>
          )}
          {application.status === "Pending" && (
            <p className="business-application-help">
              Your application is waiting for review. You may continue to order at retail prices.
            </p>
          )}
          {application.status === "Approved" && (
            <p className="business-application-help">
              Your business application has been approved. Contact the shop if you need help with your account.
            </p>
          )}
          {application.status === "Rejected" && (
            <p className="business-application-help">
              You can update your details and submit a new application below.
            </p>
          )}
        </section>
      )}

      {!isLoading && notice && (
        <p className="cart-message business-application-notice" role="status">{notice}</p>
      )}

      {!isLoading && submitError && application && (
        <p className="cart-message cart-message--error business-application-notice" role="alert">
          {submitError}
        </p>
      )}

      {!isLoading && !loadError && canApply && (
        <form className="checkout-card business-application-form" onSubmit={handleSubmit}>
          <div className="checkout-card__heading">
            <span className="checkout-step" aria-hidden="true">B2B</span>
            <div>
              <h2>{application ? "Submit a new application" : "Tell us about your business"}</h2>
              <p>All fields are required. Your application will be saved as Pending.</p>
            </div>
          </div>

          <label className="checkout-field">
            Company name
            <input
              name="company_name"
              type="text"
              autoComplete="organization"
              maxLength={160}
              value={form.company_name}
              onChange={updateField}
              required
              disabled={isSubmitting}
            />
          </label>
          <div className="business-application-form__row">
            <label className="checkout-field">
              Contact person
              <input
                name="contact_person"
                type="text"
                autoComplete="name"
                maxLength={120}
                value={form.contact_person}
                onChange={updateField}
                required
                disabled={isSubmitting}
              />
            </label>
            <label className="checkout-field">
              Phone
              <input
                name="phone"
                type="tel"
                autoComplete="tel"
                maxLength={40}
                value={form.phone}
                onChange={updateField}
                required
                disabled={isSubmitting}
              />
            </label>
          </div>
          <label className="checkout-field">
            Business address
            <textarea
              name="business_address"
              autoComplete="street-address"
              maxLength={500}
              value={form.business_address}
              onChange={updateField}
              required
              disabled={isSubmitting}
            />
          </label>

          {submitError && !application && (
            <p className="checkout-inline-error" role="alert">{submitError}</p>
          )}

          <div className="checkout-actions">
            <button className="hero-button checkout-submit-button" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Submitting application…" : "Submit business application"}
            </button>
          </div>
          <p className="checkout-submit-note">
            Submitting creates one Pending application for this account.
          </p>
        </form>
      )}
    </main>
  );
}
