import { useEffect, useState } from "react";
import {
  createDeliveryArea,
  deactivateDeliveryArea,
  getAdminDeliveryAreas,
  updateDeliveryArea,
} from "../../api/client.js";
import "./catalog-admin.css";
import "./delivery-areas.css";

const feeFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function formatFee(fee) {
  return `${feeFormatter.format(Number(fee) || 0)} ៛`;
}

function createAreaDraft() {
  return { name: "", fee: "", is_active: true };
}

function toAreaDraft(area) {
  return { name: area.name, fee: String(area.fee), is_active: area.is_active };
}

function orderAreas(areas) {
  return [...areas].sort((first, second) =>
    first.name.localeCompare(second.name, undefined, { sensitivity: "base" }),
  );
}

export default function DeliveryAreasPage() {
  const [areas, setAreas] = useState([]);
  const [draft, setDraft] = useState(createAreaDraft);
  const [editingId, setEditingId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingDeactivationId, setPendingDeactivationId] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let ignoreResult = false;

    async function loadAreas() {
      setIsLoading(true);
      setLoadError("");
      try {
        const result = await getAdminDeliveryAreas();
        if (!ignoreResult) setAreas(result.areas);
      } catch (error) {
        if (!ignoreResult) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "We could not load delivery areas.",
          );
        }
      } finally {
        if (!ignoreResult) setIsLoading(false);
      }
    }

    loadAreas();
    return () => {
      ignoreResult = true;
    };
  }, [loadAttempt]);

  function startNewArea() {
    setEditingId(null);
    setDraft(createAreaDraft());
    setFormError("");
    setNotice("");
  }

  function startEditing(area) {
    setEditingId(area.id);
    setDraft(toAreaDraft(area));
    setFormError("");
    setNotice("");
  }

  function updateField(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    setFormError("");
    setNotice("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
    setNotice("");

    const fee = Number(draft.fee);
    if (!Number.isSafeInteger(fee) || fee < 0) {
      setFormError("Delivery fee must be a whole number of 0 or more.");
      return;
    }

    const area = {
      name: draft.name.trim(),
      fee,
      is_active: draft.is_active,
    };

    setIsSaving(true);
    try {
      const result = editingId
        ? await updateDeliveryArea(editingId, area)
        : await createDeliveryArea(area);
      const savedArea = result.area;

      setLoadError("");
      setAreas((current) =>
        orderAreas(
          editingId
            ? current.map((item) =>
                item.id === savedArea.id ? savedArea : item,
              )
            : [...current, savedArea],
        ),
      );
      setEditingId(savedArea.id);
      setDraft(toAreaDraft(savedArea));
      setNotice(
        editingId
          ? `${savedArea.name} was updated.`
          : `${savedArea.name} was added to delivery areas.`,
      );

      try {
        const latest = await getAdminDeliveryAreas();
        setAreas(latest.areas);
      } catch {
        setNotice(
          `${savedArea.name} was saved. The list could not refresh; reload to see the latest settings.`,
        );
      }
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "We could not save this delivery area. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function disableArea(area) {
    setPendingDeactivationId(area.id);
    setFormError("");
    setNotice("");

    try {
      const result = await deactivateDeliveryArea(area.id);
      setLoadError("");
      setAreas((current) =>
        current.map((item) =>
          item.id === area.id ? result.area : item,
        ),
      );
      if (editingId === area.id) setDraft(toAreaDraft(result.area));
      setNotice(`${area.name} is disabled and hidden from customers.`);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "We could not disable this area. Please try again.",
      );
    } finally {
      setPendingDeactivationId(null);
    }
  }

  const activeCount = areas.filter((area) => area.is_active).length;

  return (
    <main className="catalog-page admin-catalog-page delivery-areas-page">
      <section className="admin-hero" aria-labelledby="delivery-areas-title">
        <div className="admin-hero__copy">
          <h1 id="delivery-areas-title">Delivery areas</h1>
          <p>
            Set the fees and areas customers can choose at checkout.
          </p>
        </div>
        <a className="admin-preview-link" href="/admin/catalog">
          Catalog settings <span aria-hidden="true">↗</span>
        </a>
      </section>

      <nav className="admin-section-nav" aria-label="Administrator settings">
        <a href="/notifications">Notifications</a>
        <a href="/admin/catalog">Catalog</a>
        <a href="/admin/discount-tiers">Quantity discounts</a>
        <a href="/admin/delivery-areas" aria-current="page">
          Delivery areas
        </a>
        <a href="/admin/orders">Orders</a>
        <a href="/admin/business-applications">Business applications</a>
      </nav>

      <section className="delivery-area-overview" aria-label="Delivery area overview">
        <article className="admin-summary-card">
          <span className="admin-summary-card__icon" aria-hidden="true">
            ◫
          </span>
          <div>
            <p>Saved areas</p>
            <strong>{areas.length}</strong>
          </div>
        </article>
        <article className="admin-summary-card">
          <span
            className="admin-summary-card__icon admin-summary-card__icon--live"
            aria-hidden="true"
          >
            ↗
          </span>
          <div>
            <p>Available at checkout</p>
            <strong>{activeCount}</strong>
          </div>
        </article>
      </section>

      <div className="admin-workspace delivery-area-workspace">
        <section className="admin-panel" aria-labelledby="delivery-area-list-title">
          <div className="admin-panel__heading">
            <div>
              <p className="admin-panel__eyebrow">Delivery settings</p>
              <h2 id="delivery-area-list-title">Delivery areas</h2>
            </div>
            <button
              className="admin-primary-button admin-primary-button--compact"
              type="button"
              onClick={startNewArea}
              disabled={isSaving || pendingDeactivationId !== null}
            >
              <span aria-hidden="true">＋</span> Add area
            </button>
          </div>

          {isLoading && (
            <div className="admin-table-message" role="status">
              <span className="loading-dot" aria-hidden="true" />
              Loading delivery areas…
            </div>
          )}
          {!isLoading && loadError && (
            <div className="admin-table-message delivery-area-load-error" role="alert">
              <p>We couldn’t load delivery areas: {loadError}</p>
              <button
                className="admin-text-button"
                type="button"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              >
                Try again <span aria-hidden="true">↗</span>
              </button>
            </div>
          )}
          {!isLoading && !loadError && areas.length === 0 && (
            <div className="admin-table-empty">
              <span aria-hidden="true">⌖</span>
              <strong>No delivery areas yet.</strong>
              <p>Add an area and fee to make it available at checkout.</p>
              <button className="admin-text-button" type="button" onClick={startNewArea}>
                Add the first area <span aria-hidden="true">↗</span>
              </button>
            </div>
          )}
          {!isLoading && !loadError && areas.length > 0 && (
            <div className="delivery-area-list">
              {areas.map((area) => {
                const isPending = pendingDeactivationId === area.id;
                return (
                  <article
                    className={
                      editingId === area.id
                        ? "delivery-area-item delivery-area-item--selected"
                        : "delivery-area-item"
                    }
                    key={area.id}
                  >
                    <div className="delivery-area-item__details">
                      <div className="delivery-area-item__title">
                        <h3>{area.name}</h3>
                        <span
                          className={
                            area.is_active
                              ? "admin-status-badge admin-status-badge--active"
                              : "admin-status-badge admin-status-badge--inactive"
                          }
                        >
                          <span aria-hidden="true" />
                          {area.is_active ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <p>{formatFee(area.fee)} delivery fee</p>
                    </div>
                    <div className="delivery-area-item__actions">
                      <button
                        className="admin-edit-button"
                        type="button"
                        onClick={() => startEditing(area)}
                        disabled={isSaving || pendingDeactivationId !== null}
                        aria-label={`Edit ${area.name}`}
                      >
                        Edit <span aria-hidden="true">↗</span>
                      </button>
                      {area.is_active && (
                        <button
                          className="delivery-area-disable-button"
                          type="button"
                          onClick={() => disableArea(area)}
                          disabled={isPending || isSaving}
                        >
                          {isPending ? "Disabling…" : "Disable"}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="admin-panel" aria-labelledby="delivery-area-form-title">
          <div className="admin-panel__heading">
            <div>
              <p className="admin-panel__eyebrow">
                {editingId ? "Area details" : "New delivery area"}
              </p>
              <h2 id="delivery-area-form-title">
                {editingId ? "Edit area" : "Add an area"}
              </h2>
            </div>
            {editingId && (
              <button
                className="admin-editor-new-button"
                type="button"
                onClick={startNewArea}
                disabled={isSaving}
              >
                <span aria-hidden="true">＋</span> New
              </button>
            )}
          </div>

          {notice && (
            <p className="admin-save-notice" role="status">
              <span aria-hidden="true">✓</span> {notice}
            </p>
          )}
          {formError && (
            <p className="admin-inline-error" role="alert">
              <span aria-hidden="true">!</span> {formError}
            </p>
          )}

          <form className="admin-product-form delivery-area-form" onSubmit={handleSubmit}>
            <label className="admin-form-field">
              <span>Area name</span>
              <input
                type="text"
                value={draft.name}
                onChange={(event) => updateField("name", event.target.value)}
                placeholder="e.g. BKK 1"
                maxLength={120}
                required
              />
            </label>

            <label className="admin-form-field">
              <span>Delivery fee</span>
              <span className="admin-price-input-wrap">
                <input
                  type="number"
                  min="0"
                  max={Number.MAX_SAFE_INTEGER}
                  step="1"
                  value={draft.fee}
                  onChange={(event) => updateField("fee", event.target.value)}
                  placeholder="5000"
                  required
                />
                <span>៛</span>
              </span>
            </label>

            <div className="delivery-area-active-control">
              <label className="admin-switch">
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="Active at checkout"
                  checked={draft.is_active}
                  onChange={(event) => updateField("is_active", event.target.checked)}
                />
                <span />
              </label>
              <div>
                <strong>{draft.is_active ? "Available to customers" : "Hidden from customers"}</strong>
                <small>
                  {draft.is_active
                    ? "Customers can choose this area at checkout."
                    : "This area stays saved but is not shown at checkout."}
                </small>
              </div>
            </div>

            <div className="admin-form-footer delivery-area-form__footer">
              <p>Fees are stored in Cambodian riel.</p>
              <button
                className="admin-primary-button admin-save-button"
                type="submit"
                disabled={isSaving || pendingDeactivationId !== null}
              >
                {isSaving
                  ? "Saving…"
                  : editingId
                    ? "Save changes"
                    : "Add delivery area"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
