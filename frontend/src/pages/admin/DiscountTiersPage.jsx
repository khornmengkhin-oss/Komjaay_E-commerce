import { useEffect, useState } from "react";
import {
  createDiscountTier,
  deleteDiscountTier,
  getAdminCatalog,
  getAdminDiscountTiers,
  updateDiscountTier,
} from "../../api/client.js";
import DropdownSelect from "../../components/DropdownSelect.jsx";
import "./catalog-admin.css";
import "./discount-tiers.css";

const SAMPLE_TIERS = [
  { min_quantity: 10, discount_percent: 5 },
  { min_quantity: 20, discount_percent: 10 },
];

function formatPercent(value) {
  return `${Number(value).toLocaleString("en-US", {
    maximumFractionDigits: 2,
  })}%`;
}

function sortTiers(tiers) {
  return [...tiers].sort((first, second) => {
    const productOrder = first.product_name.localeCompare(second.product_name);
    if (productOrder !== 0) return productOrder;
    if (first.package_size !== second.package_size) {
      return first.package_size - second.package_size;
    }
    return first.min_quantity - second.min_quantity;
  });
}

function createOptions(products) {
  return products.flatMap((product) =>
    product.options.map((option) => ({
      id: option.id,
      product_id: product.id,
      product_name: product.name,
      option_name: option.name,
      package_size: option.package_size,
      is_active: product.is_active && option.is_active,
      label: `${product.name} · ${option.name}`,
      description: `${option.package_size} ${option.package_size === 1 ? "unit" : "units"} per package`,
      trailing: product.is_active && option.is_active ? undefined : "Inactive",
    })),
  );
}

export default function DiscountTiersPage() {
  const [products, setProducts] = useState([]);
  const [tiers, setTiers] = useState([]);
  const [draft, setDraft] = useState({
    option_id: "",
    min_quantity: "10",
    discount_percent: "5",
  });
  const [editingId, setEditingId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isAddingSamples, setIsAddingSamples] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let ignoreResult = false;

    async function loadSettings() {
      setIsLoading(true);
      setLoadError("");
      try {
        const [catalog, savedTiers] = await Promise.all([
          getAdminCatalog(),
          getAdminDiscountTiers(),
        ]);
        if (ignoreResult) return;

        setProducts(catalog.products);
        setTiers(sortTiers(savedTiers.tiers));
        const firstOption = createOptions(catalog.products)[0];
        setDraft((current) => ({
          ...current,
          option_id: current.option_id || (firstOption ? String(firstOption.id) : ""),
        }));
      } catch (error) {
        if (!ignoreResult) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "We could not load quantity discount settings.",
          );
        }
      } finally {
        if (!ignoreResult) setIsLoading(false);
      }
    }

    loadSettings();
    return () => {
      ignoreResult = true;
    };
  }, [loadAttempt]);

  const options = createOptions(products);
  const cartonOption = options.find(
    (option) =>
      option.is_active && option.option_name.toLocaleLowerCase().includes("carton"),
  );
  const activeOptionCount = options.filter((option) => option.is_active).length;
  const configuredOptionCount = new Set(tiers.map((tier) => tier.option_id)).size;
  const tierGroups = options
    .map((option) => ({
      option,
      tiers: tiers.filter((tier) => tier.option_id === option.id),
    }))
    .filter((group) => group.tiers.length > 0);

  function updateDraft(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    setFormError("");
    setNotice("");
  }

  function startNewTier(optionId = "") {
    setEditingId(null);
    setPendingDeleteId(null);
    setDraft({
      option_id: optionId || (options[0] ? String(options[0].id) : ""),
      min_quantity: "10",
      discount_percent: "5",
    });
    setFormError("");
    setNotice("");
  }

  function startEditing(tier) {
    setEditingId(tier.id);
    setPendingDeleteId(null);
    setDraft({
      option_id: String(tier.option_id),
      min_quantity: String(tier.min_quantity),
      discount_percent: String(tier.discount_percent),
    });
    setFormError("");
    setNotice("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
    setNotice("");

    const optionId = Number(draft.option_id);
    const minQuantity = Number(draft.min_quantity);
    const discountPercent = Number(draft.discount_percent);
    if (!Number.isSafeInteger(optionId) || optionId < 1) {
      setFormError("Choose a packaging option.");
      return;
    }
    if (!Number.isSafeInteger(minQuantity) || minQuantity < 1) {
      setFormError("Minimum quantity must be a positive whole number.");
      return;
    }
    if (!Number.isFinite(discountPercent) || discountPercent <= 0 || discountPercent > 100) {
      setFormError("Discount must be above 0% and up to 100%.");
      return;
    }

    const payload = {
      option_id: optionId,
      min_quantity: minQuantity,
      discount_percent: discountPercent,
    };

    setIsSaving(true);
    try {
      const result = editingId
        ? await updateDiscountTier(editingId, payload)
        : await createDiscountTier(payload);
      const savedTier = result.tier;
      setTiers((current) =>
        sortTiers(
          editingId
            ? current.map((tier) => (tier.id === savedTier.id ? savedTier : tier))
            : [...current, savedTier],
        ),
      );
      setEditingId(savedTier.id);
      setDraft({
        option_id: String(savedTier.option_id),
        min_quantity: String(savedTier.min_quantity),
        discount_percent: String(savedTier.discount_percent),
      });
      setNotice(
        editingId
          ? "Quantity discount tier updated."
          : "Quantity discount tier saved.",
      );
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "We could not save this discount tier.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(tier) {
    setPendingDeleteId(tier.id);
    setFormError("");
    setNotice("");
    setIsDeleting(true);
    try {
      await deleteDiscountTier(tier.id);
      setTiers((current) => current.filter((item) => item.id !== tier.id));
      if (editingId === tier.id) startNewTier(String(tier.option_id));
      setNotice("Quantity discount tier removed.");
      setPendingDeleteId(null);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "We could not remove this discount tier.",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  async function addSampleTiers() {
    if (!cartonOption) return;
    const existingQuantities = new Set(
      tiers
        .filter((tier) => tier.option_id === cartonOption.id)
        .map((tier) => tier.min_quantity),
    );
    const missingTiers = SAMPLE_TIERS.filter(
      (sample) => !existingQuantities.has(sample.min_quantity),
    );
    if (missingTiers.length === 0) {
      setNotice("The sample carton thresholds are already saved.");
      return;
    }

    setIsAddingSamples(true);
    setFormError("");
    setNotice("");
    let savedCount = 0;
    try {
      for (const sample of missingTiers) {
        const result = await createDiscountTier({
          option_id: cartonOption.id,
          ...sample,
        });
        setTiers((current) => sortTiers([...current, result.tier]));
        savedCount += 1;
      }
      setNotice(
        `${savedCount} sample tier${savedCount === 1 ? " was" : "s were"} saved for ${cartonOption.product_name} · ${cartonOption.option_name}.`,
      );
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "We could not add the carton sample tiers.",
      );
      setLoadAttempt((attempt) => attempt + 1);
    } finally {
      setIsAddingSamples(false);
    }
  }

  return (
    <main className="catalog-page admin-catalog-page discount-tiers-page">
      <section className="admin-hero" aria-labelledby="discount-tiers-title">
        <div className="admin-hero__copy">
          <h1 id="discount-tiers-title">Quantity discounts</h1>
          <p>
            Set package thresholds for approved business customers. Checkout uses the highest matching tier for each packaging option.
          </p>
        </div>
        <a className="admin-preview-link" href="/admin/catalog">
          Catalog settings <span aria-hidden="true">↗</span>
        </a>
      </section>

      <nav className="admin-section-nav" aria-label="Administrator settings">
        <a href="/notifications">Notifications</a>
        <a href="/admin/catalog">Catalog</a>
        <a href="/admin/discount-tiers" aria-current="page">
          Quantity discounts
        </a>
        <a href="/admin/delivery-areas">Delivery areas</a>
        <a href="/admin/orders">Orders</a>
        <a href="/admin/business-applications">Business applications</a>
      </nav>

      <section className="discount-tier-overview" aria-label="Discount overview">
        <article className="admin-summary-card">
          <div>
            <p>Saved tiers</p>
            <strong>{tiers.length}</strong>
          </div>
        </article>
        <article className="admin-summary-card">
          <div>
            <p>Packaging options with tiers</p>
            <strong>{configuredOptionCount}</strong>
          </div>
        </article>
        <article className="admin-summary-card">
          <div>
            <p>Active packaging options</p>
            <strong>{activeOptionCount}</strong>
          </div>
        </article>
      </section>

      {notice && <p className="discount-tier-notice" role="status">{notice}</p>}

      <div className="admin-workspace discount-tier-workspace">
        <section className="admin-panel" aria-labelledby="saved-tiers-title">
          <div className="admin-panel__heading">
            <div>
              <p className="admin-panel__eyebrow">Business pricing</p>
              <h2 id="saved-tiers-title">Saved tiers</h2>
            </div>
            <button
              className="admin-primary-button admin-primary-button--compact"
              type="button"
              onClick={() => startNewTier()}
              disabled={isLoading || options.length === 0 || isSaving || isDeleting || isAddingSamples}
            >
              <span aria-hidden="true">＋</span> Add tier
            </button>
          </div>

          {isLoading && (
            <div className="admin-table-message" role="status">
              <span className="loading-dot" aria-hidden="true" />
              Loading discount settings…
            </div>
          )}
          {!isLoading && loadError && (
            <div className="admin-table-message discount-tier-load-error" role="alert">
              <p>We couldn’t load discount settings: {loadError}</p>
              <button
                className="admin-text-button"
                type="button"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              >
                Try again <span aria-hidden="true">↗</span>
              </button>
            </div>
          )}
          {!isLoading && !loadError && options.length === 0 && (
            <div className="admin-table-empty">
              <span aria-hidden="true">◇</span>
              <strong>Add a packaging option first.</strong>
              <p>Discount tiers attach to a specific option in the catalog.</p>
              <a className="admin-text-button" href="/admin/catalog">
                Open catalog settings <span aria-hidden="true">↗</span>
              </a>
            </div>
          )}
          {!isLoading && !loadError && options.length > 0 && tierGroups.length === 0 && (
            <div className="admin-table-empty">
              <span aria-hidden="true">◇</span>
              <strong>No quantity tiers yet.</strong>
              <p>Set a threshold and percentage to make business pricing available at checkout.</p>
              <button className="admin-text-button" type="button" onClick={() => startNewTier()}>
                Add the first tier <span aria-hidden="true">↗</span>
              </button>
            </div>
          )}
          {!isLoading && !loadError && tierGroups.length > 0 && (
            <div className="discount-tier-groups">
              {tierGroups.map(({ option, tiers: optionTiers }) => (
                <section className="discount-tier-group" key={option.id}>
                  <div className="discount-tier-group__heading">
                    <div>
                      <h3>{option.product_name}</h3>
                      <p>{option.option_name} · {option.package_size} units per package</p>
                    </div>
                    <span
                      className={
                        option.is_active
                          ? "admin-status-badge admin-status-badge--active"
                          : "admin-status-badge admin-status-badge--inactive"
                      }
                    >
                      <span aria-hidden="true" />
                      {option.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <div className="discount-tier-list">
                    {optionTiers.map((tier) => (
                      <article className="discount-tier-row" key={tier.id}>
                        <div className="discount-tier-row__summary">
                          <strong>{formatPercent(tier.discount_percent)} off</strong>
                          <span>From {tier.min_quantity} packages</span>
                        </div>
                        <div className="discount-tier-row__actions">
                          {pendingDeleteId === tier.id ? (
                            <>
                              <span className="discount-tier-delete-prompt">Remove this tier?</span>
                              <button
                                className="discount-tier-action discount-tier-action--remove"
                                type="button"
                                onClick={() => handleDelete(tier)}
                                disabled={isSaving || isDeleting || isAddingSamples}
                              >
                                {isDeleting ? "Removing…" : "Remove"}
                              </button>
                              <button
                                className="discount-tier-action"
                                type="button"
                                onClick={() => setPendingDeleteId(null)}
                              >
                                Keep
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                className="discount-tier-action"
                                type="button"
                                onClick={() => startEditing(tier)}
                                disabled={isSaving || isDeleting || isAddingSamples}
                              >
                                Edit
                              </button>
                              <button
                                className="discount-tier-action discount-tier-action--remove"
                                type="button"
                                onClick={() => setPendingDeleteId(tier.id)}
                                disabled={isSaving || isDeleting || isAddingSamples}
                              >
                                Remove
                              </button>
                            </>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </section>

        <section className="admin-panel discount-tier-editor" aria-labelledby="tier-editor-title">
          <div className="admin-panel__heading">
            <div>
              <p className="admin-panel__eyebrow">Option-level pricing</p>
              <h2 id="tier-editor-title">{editingId ? "Edit discount tier" : "Add discount tier"}</h2>
            </div>
            {editingId && (
              <button
                className="admin-editor-new-button"
                type="button"
                onClick={() => startNewTier()}
                disabled={isSaving || isDeleting || isAddingSamples}
              >
                New tier
              </button>
            )}
          </div>

          {cartonOption && (
            <div className="discount-tier-sample">
              <div>
                <strong>Carton example</strong>
                <p>10 packages · 5% and 20 packages · 10% for {cartonOption.product_name}.</p>
              </div>
              <button
                className="discount-tier-action"
                type="button"
                onClick={addSampleTiers}
                disabled={isLoading || isSaving || isDeleting || isAddingSamples}
              >
                {isAddingSamples ? "Saving examples…" : "Add sample tiers"}
              </button>
            </div>
          )}

          <form className="discount-tier-form" onSubmit={handleSubmit}>
            <label className="admin-form-field" htmlFor="discount-option">
              <span>Packaging option</span>
              <DropdownSelect
                id="discount-option"
                required
                value={draft.option_id}
                onChange={(value) => updateDraft("option_id", String(value))}
                disabled={isLoading || options.length === 0 || isSaving || isDeleting || isAddingSamples}
                placeholder="Choose an option"
                options={options.map((option) => ({
                  value: String(option.id),
                  label: option.label,
                  description: option.description,
                  trailing: option.trailing,
                }))}
              />
              <small className="admin-field-help">Each packaging option keeps its own quantity thresholds.</small>
            </label>

            <div className="discount-tier-form__grid">
              <label className="admin-form-field" htmlFor="discount-min-quantity">
                <span>Minimum quantity</span>
                <input
                  id="discount-min-quantity"
                  type="number"
                  min="1"
                  step="1"
                  required
                  inputMode="numeric"
                  value={draft.min_quantity}
                  onChange={(event) => updateDraft("min_quantity", event.target.value)}
                  disabled={isLoading || options.length === 0 || isSaving || isDeleting || isAddingSamples}
                />
                <small className="admin-field-help">Use a positive whole number of packages.</small>
              </label>
              <label className="admin-form-field" htmlFor="discount-percent">
                <span>Discount percentage</span>
                <div className="discount-percent-input">
                  <input
                    id="discount-percent"
                    type="number"
                    min="0.01"
                    max="100"
                    step="0.01"
                    required
                    inputMode="decimal"
                    value={draft.discount_percent}
                    onChange={(event) => updateDraft("discount_percent", event.target.value)}
                    disabled={isLoading || options.length === 0 || isSaving || isDeleting || isAddingSamples}
                  />
                  <span aria-hidden="true">%</span>
                </div>
                <small className="admin-field-help">Choose more than 0% and no more than 100%.</small>
              </label>
            </div>

            <p className="discount-tier-rule">
              Approved business customers receive the highest matching tier. Tiers do not stack.
            </p>

            {formError && <p className="discount-tier-error" role="alert">{formError}</p>}

            <div className="discount-tier-form__footer">
              <button
                className="admin-primary-button"
                type="submit"
                disabled={isLoading || options.length === 0 || isSaving || isDeleting || isAddingSamples}
              >
                {isSaving ? "Saving tier…" : editingId ? "Save changes" : "Save discount tier"}
                {!isSaving && <span aria-hidden="true">↗</span>}
              </button>
              {editingId && (
                <button
                  className="discount-tier-cancel-button"
                  type="button"
                  onClick={() => startNewTier()}
                  disabled={isSaving || isDeleting || isAddingSamples}
                >
                  Cancel editing
                </button>
              )}
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
