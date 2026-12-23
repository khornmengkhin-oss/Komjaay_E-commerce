import { useEffect, useMemo, useState } from "react";
import {
  createProduct,
  getAdminCatalog,
  updateProduct,
} from "../../api/client.js";
import "./catalog-admin.css";

const priceFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function formatPrice(price) {
  return `${priceFormatter.format(Number(price) || 0)} ៛`;
}

function createPackageDraft() {
  return {
    id: null,
    clientKey: `new-${Math.random().toString(36).slice(2)}`,
    name: "",
    package_size: 1,
    price: "",
    is_active: true,
  };
}

function createProductDraft(categoryId = "") {
  return {
    name: "",
    description: "",
    category_id: categoryId,
    stock_units: 0,
    is_active: true,
    options: [createPackageDraft()],
  };
}

function toDraft(product) {
  return {
    ...product,
    options: product.options.map((option) => ({
      ...option,
      clientKey: `saved-${option.id}`,
    })),
  };
}

export default function CatalogAdminPage() {
  const [catalog, setCatalog] = useState({ categories: [], products: [] });
  const [draft, setDraft] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let ignoreResult = false;

    async function loadCatalog() {
      try {
        const result = await getAdminCatalog();
        if (!ignoreResult) {
          setCatalog(result);
          setDraft(createProductDraft(result.categories[0]?.id ?? ""));
        }
      } catch (error) {
        if (!ignoreResult) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "We could not load the catalog.",
          );
        }
      } finally {
        if (!ignoreResult) setIsLoading(false);
      }
    }

    loadCatalog();
    return () => {
      ignoreResult = true;
    };
  }, []);

  const activeCount = catalog.products.filter(
    (product) => product.is_active,
  ).length;
  const outOfStockCount = catalog.products.filter(
    (product) => product.is_active && product.stock_units === 0,
  ).length;

  const filteredProducts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return catalog.products.filter((product) => {
      const matchesSearch =
        !query ||
        product.name.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query) ||
        product.options.some((option) =>
          option.name.toLowerCase().includes(query),
        );
      const matchesCategory =
        !categoryFilter || String(product.category_id) === categoryFilter;
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" ? product.is_active : !product.is_active);

      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [catalog.products, searchTerm, categoryFilter, statusFilter]);

  function startNewProduct() {
    setEditingId(null);
    setDraft(createProductDraft(catalog.categories[0]?.id ?? ""));
    setFormError("");
    setNotice("");
  }

  function startEditing(product) {
    setEditingId(product.id);
    setDraft(toDraft(product));
    setFormError("");
    setNotice("");
  }

  function updateField(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    setFormError("");
    setNotice("");
  }

  function updatePackage(clientKey, field, value) {
    setDraft((current) => ({
      ...current,
      options: current.options.map((option) =>
        option.clientKey === clientKey
          ? { ...option, [field]: value }
          : option,
      ),
    }));
    setFormError("");
    setNotice("");
  }

  function removePackage(option) {
    if (option.id !== null) {
      updatePackage(option.clientKey, "is_active", false);
      return;
    }
    setDraft((current) => ({
      ...current,
      options: current.options.filter(
        (currentOption) => currentOption.clientKey !== option.clientKey,
      ),
    }));
    setFormError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
    setNotice("");

    if (draft.options.length === 0) {
      setFormError("Add at least one package option before saving.");
      return;
    }

    const product = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      category_id: Number(draft.category_id),
      stock_units: Number(draft.stock_units),
      is_active: draft.is_active,
      options: draft.options.map(
        ({ id, name, package_size, price, is_active }) => ({
          id,
          name: name.trim(),
          package_size: Number(package_size),
          price: Number(price),
          is_active,
        }),
      ),
    };

    setIsSaving(true);
    try {
      const result = editingId
        ? await updateProduct(editingId, product)
        : await createProduct(product);
      let latestCatalog;
      try {
        latestCatalog = await getAdminCatalog();
      } catch (refreshError) {
        setNotice(
          `${product.name} was saved, but the list could not refresh. ${refreshError instanceof Error ? refreshError.message : "Refresh the page to see the latest catalog."}`,
        );
        return;
      }
      const savedProduct = latestCatalog.products.find(
        (item) => item.id === result.id,
      );

      setCatalog(latestCatalog);
      if (savedProduct) {
        setEditingId(savedProduct.id);
        setDraft(toDraft(savedProduct));
      }
      setNotice(
        editingId
          ? `${savedProduct?.name ?? "Product"} was updated. The public catalog is current.`
          : `${savedProduct?.name ?? "Product"} was added to the catalog.`,
      );
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "We could not save this catalog item. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main className="catalog-page admin-catalog-page">
      <section className="admin-hero" aria-labelledby="admin-catalog-title">
        <div className="admin-hero__copy">
          <p className="eyebrow">
            <span className="eyebrow__dash" aria-hidden="true" />
            Shop administration
          </p>
          <h1 id="admin-catalog-title">Catalog, in good order.</h1>
          <p>
            Keep drinks, package prices, and shelf stock up to date for your
            customers.
          </p>
        </div>
        <a className="admin-preview-link" href="/#product-catalog">
          View public shop <span aria-hidden="true">↗</span>
        </a>
      </section>

      <section className="admin-summary" aria-label="Catalog overview">
        <article className="admin-summary-card">
          <span className="admin-summary-card__icon" aria-hidden="true">
            ◫
          </span>
          <div>
            <p>Total catalog items</p>
            <strong>{catalog.products.length}</strong>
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
            <p>Active products</p>
            <strong>{activeCount}</strong>
          </div>
        </article>
        <article className="admin-summary-card">
          <span
            className="admin-summary-card__icon admin-summary-card__icon--stock"
            aria-hidden="true"
          >
            ◌
          </span>
          <div>
            <p>Out of stock</p>
            <strong>{outOfStockCount}</strong>
          </div>
        </article>
      </section>

      <div className="admin-workspace">
        <section className="admin-panel admin-table-panel" aria-labelledby="admin-items-title">
          <div className="admin-panel__heading">
            <div>
              <p className="admin-panel__eyebrow">What customers can buy</p>
              <h2 id="admin-items-title">Catalog items</h2>
            </div>
            <button
              className="admin-primary-button admin-primary-button--compact"
              type="button"
              onClick={startNewProduct}
              disabled={catalog.categories.length === 0 || isLoading}
            >
              <span aria-hidden="true">＋</span> Add product
            </button>
          </div>

          <div className="admin-filters" aria-label="Filter catalog items">
            <label className="admin-search-field">
              <span className="sr-only">Search catalog</span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="10.8" cy="10.8" r="6.6" />
                <path d="m16 16 4.2 4.2" />
              </svg>
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search products or packages"
              />
            </label>
            <label className="admin-select-field">
              <span className="sr-only">Category</span>
              <select
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="">All categories</option>
                {catalog.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="admin-select-field admin-select-field--status">
              <span className="sr-only">Product status</span>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="all">Any status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>

          {isLoading && (
            <div className="admin-table-message" role="status">
              <span className="loading-dot" aria-hidden="true" />
              Loading catalog…
            </div>
          )}
          {!isLoading && loadError && (
            <p className="admin-inline-error" role="alert">
              We couldn’t load the catalog: {loadError}
            </p>
          )}
          {!isLoading && !loadError && (
            <>
              <p className="admin-results-count" role="status">
                Showing <strong>{filteredProducts.length}</strong> of{" "}
                {catalog.products.length} products
              </p>
              {filteredProducts.length > 0 ? (
                <div className="admin-table-scroll">
                  <table className="admin-catalog-table">
                    <thead>
                      <tr>
                        <th scope="col">Product</th>
                        <th scope="col">Stock</th>
                        <th scope="col">Package prices</th>
                        <th scope="col">Status</th>
                        <th scope="col">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProducts.map((product) => {
                        const activeOptions = product.options.filter(
                          (option) => option.is_active,
                        );
                        const shownOptions = activeOptions.slice(0, 2);
                        const extraOptions = activeOptions.length - shownOptions.length;

                        return (
                          <tr
                            className={
                              editingId === product.id
                                ? "admin-catalog-table__row admin-catalog-table__row--selected"
                                : "admin-catalog-table__row"
                            }
                            key={product.id}
                          >
                            <td>
                              <div className="admin-product-cell">
                                <span
                                  className={
                                    /water/i.test(product.category)
                                      ? "admin-product-avatar admin-product-avatar--water"
                                      : "admin-product-avatar"
                                  }
                                  aria-hidden="true"
                                >
                                  {product.name.slice(0, 1).toUpperCase()}
                                </span>
                                <div>
                                  <strong>{product.name}</strong>
                                  <span>{product.category}</span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div className="admin-stock-cell">
                                <strong>{product.stock_units}</strong>
                                <span>
                                  {product.stock_units === 1 ? "unit" : "units"}
                                </span>
                              </div>
                            </td>
                            <td>
                              <div className="admin-price-cell">
                                {shownOptions.length ? (
                                  shownOptions.map((option) => (
                                    <span key={option.id}>
                                      <span>{option.name}</span>
                                      <strong>{formatPrice(option.price)}</strong>
                                    </span>
                                  ))
                                ) : (
                                  <span className="admin-table-muted">
                                    No active packages
                                  </span>
                                )}
                                {extraOptions > 0 && (
                                  <small>+{extraOptions} more</small>
                                )}
                              </div>
                            </td>
                            <td>
                              <span
                                className={
                                  product.is_active
                                    ? "admin-status-badge admin-status-badge--active"
                                    : "admin-status-badge admin-status-badge--inactive"
                                }
                              >
                                <span aria-hidden="true" />
                                {product.is_active ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td className="admin-table-action-cell">
                              <button
                                className="admin-edit-button"
                                type="button"
                                onClick={() => startEditing(product)}
                                aria-label={`Edit ${product.name}`}
                              >
                                Edit <span aria-hidden="true">↗</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="admin-table-empty">
                  <span aria-hidden="true">⌕</span>
                  <strong>
                    {catalog.products.length === 0
                      ? "Your catalog is ready for its first drink."
                      : "No products match those filters."}
                  </strong>
                  <p>
                    {catalog.products.length === 0
                      ? "Add a product and its package options to put it on the shelf."
                      : "Try a different search or category."}
                  </p>
                  {catalog.products.length === 0 && (
                    <button
                      className="admin-text-button"
                      type="button"
                      onClick={startNewProduct}
                    >
                      Add your first product <span aria-hidden="true">↗</span>
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        <section className="admin-panel admin-editor-panel" aria-labelledby="product-editor-title">
          <div className="admin-panel__heading admin-editor-heading">
            <div>
              <p className="admin-panel__eyebrow">
                {editingId ? "Product details" : "New catalog item"}
              </p>
              <h2 id="product-editor-title">
                {editingId ? "Edit product" : "Add a product"}
              </h2>
            </div>
            {editingId && (
              <button
                className="admin-editor-new-button"
                type="button"
                onClick={startNewProduct}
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

          {draft && (
            <form
              className="admin-product-form"
              onSubmit={handleSubmit}
              aria-busy={isSaving}
            >
              <div className="admin-form-grid">
                <label className="admin-form-field admin-form-field--wide">
                  <span>Product name</span>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(event) => updateField("name", event.target.value)}
                    placeholder="e.g. Sparkling lime"
                    maxLength={120}
                    required
                  />
                </label>
                <label className="admin-form-field">
                  <span>Category</span>
                  <select
                    value={draft.category_id}
                    onChange={(event) =>
                      updateField("category_id", Number(event.target.value))
                    }
                    required
                    disabled={catalog.categories.length === 0}
                  >
                    {catalog.categories.length === 0 ? (
                      <option value="">No active categories</option>
                    ) : (
                      catalog.categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))
                    )}
                  </select>
                </label>
                <label className="admin-form-field">
                  <span>Stock on hand</span>
                  <span className="admin-number-input-wrap">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={draft.stock_units}
                      onChange={(event) =>
                        updateField("stock_units", event.target.value)
                      }
                      required
                    />
                    <span>units</span>
                  </span>
                </label>
                <label className="admin-form-field admin-form-field--wide">
                  <span>Description <small>Optional</small></span>
                  <textarea
                    value={draft.description}
                    onChange={(event) =>
                      updateField("description", event.target.value)
                    }
                    placeholder="A short note customers will see on the shop page"
                    rows="2"
                    maxLength={2000}
                  />
                </label>
              </div>

              <div className="admin-product-visibility">
                <span className="admin-visibility-mark" aria-hidden="true">
                  {draft.is_active && draft.options.some((option) => option.is_active)
                    ? "↗"
                    : "○"}
                </span>
                <span>
                  <strong>
                    {!draft.is_active
                      ? "Hidden from shop"
                      : draft.options.some((option) => option.is_active)
                        ? "Visible in shop"
                        : "No active packages"}
                  </strong>
                  <small>
                    {draft.is_active
                      ? draft.options.some((option) => option.is_active)
                        ? "Customers can see this product’s active packages."
                        : "Enable a package option before it appears in the shop."
                      : "This product and its packages are hidden from customers."}
                  </small>
                </span>
                <label className="admin-switch">
                  <input
                    type="checkbox"
                    checked={draft.is_active}
                    onChange={(event) =>
                      updateField("is_active", event.target.checked)
                    }
                    aria-label="Product active in public catalog"
                  />
                  <span aria-hidden="true" />
                </label>
              </div>

              <div className="admin-package-editor">
                <div className="admin-package-editor__heading">
                  <div>
                    <h3>Package options</h3>
                    <p>Set the pack size and price shoppers will see.</p>
                  </div>
                  <button
                    className="admin-add-package-button"
                    type="button"
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        options: [...current.options, createPackageDraft()],
                      }))
                    }
                  >
                    <span aria-hidden="true">＋</span> Add package
                  </button>
                </div>

                {draft.options.length === 0 ? (
                  <div className="admin-package-empty">
                    Add a package option to define what customers can buy.
                  </div>
                ) : (
                  <div className="admin-package-list">
                    {draft.options.map((option, index) => (
                      <fieldset
                        className={
                          option.is_active
                            ? "admin-package-card"
                            : "admin-package-card admin-package-card--inactive"
                        }
                        key={option.clientKey}
                      >
                        <legend>Package {index + 1}</legend>
                        <div className="admin-package-fields">
                          <label className="admin-form-field admin-form-field--wide">
                            <span>Package name</span>
                            <input
                              type="text"
                              value={option.name}
                              onChange={(event) =>
                                updatePackage(
                                  option.clientKey,
                                  "name",
                                  event.target.value,
                                )
                              }
                              placeholder="Single can"
                              maxLength={120}
                              required
                            />
                          </label>
                          <label className="admin-form-field">
                            <span>Pack size</span>
                            <span className="admin-number-input-wrap">
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={option.package_size}
                                onChange={(event) =>
                                  updatePackage(
                                    option.clientKey,
                                    "package_size",
                                    event.target.value,
                                  )
                                }
                                required
                              />
                              <span>units</span>
                            </span>
                          </label>
                          <label className="admin-form-field">
                            <span>Price in riel</span>
                            <span className="admin-price-input-wrap">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={option.price}
                                onChange={(event) =>
                                  updatePackage(
                                    option.clientKey,
                                    "price",
                                    event.target.value,
                                  )
                                }
                                placeholder="0"
                                required
                              />
                              <span>៛</span>
                            </span>
                          </label>
                        </div>
                        <div className="admin-package-card__footer">
                          <span>
                            {option.is_active ? "Available to customers" : "Hidden from customers"}
                          </span>
                          <div>
                            {option.id !== null && (
                              <label className="admin-package-toggle">
                                <input
                                  type="checkbox"
                                  checked={option.is_active}
                                  onChange={(event) =>
                                    updatePackage(
                                      option.clientKey,
                                      "is_active",
                                      event.target.checked,
                                    )
                                  }
                                  aria-label={`Package ${option.name || index + 1} active`}
                                />
                                <span aria-hidden="true" />
                              </label>
                            )}
                            <button
                              className="admin-remove-package-button"
                              type="button"
                              onClick={() =>
                                option.id !== null
                                  ? updatePackage(
                                      option.clientKey,
                                      "is_active",
                                      !option.is_active,
                                    )
                                  : removePackage(option)
                              }
                              aria-label={
                                option.id !== null
                                  ? `${option.is_active ? "Hide" : "Show"} ${option.name || "saved package"}`
                                  : `Remove package ${index + 1}`
                              }
                            >
                              {option.id !== null
                                ? option.is_active
                                  ? "Hide package"
                                  : "Show package"
                                : "Remove"}
                            </button>
                          </div>
                        </div>
                      </fieldset>
                    ))}
                  </div>
                )}
              </div>

              <div className="admin-form-footer">
                <p>
                  {editingId
                    ? "Saving updates the public catalog right away."
                    : "New products appear in the public catalog when active."}
                </p>
                <button
                  className="admin-primary-button admin-save-button"
                  type="submit"
                  disabled={isSaving || catalog.categories.length === 0}
                >
                  {isSaving
                    ? "Saving changes…"
                    : editingId
                      ? "Save changes"
                      : "Add to catalog"}
                  {!isSaving && <span aria-hidden="true">↗</span>}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
