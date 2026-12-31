import { useEffect, useMemo, useRef, useState } from "react";
import {
  createProductCategory,
  createProduct,
  getAdminCatalog,
  removeProduct,
  removeProducts,
  updateProduct,
} from "../../api/client.js";
import { getProductImageSource } from "../../utils/productPresentation.js";
import { getProductImageFramingStyle } from "../../utils/productImageFraming.js";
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
    family_name: "",
    flavor_name: "",
    description: "",
    image_url: null,
    image_position_x: 50,
    image_position_y: 50,
    image_zoom: 100,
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
  const [statusFilter, setStatusFilter] = useState("active");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [selectedImagePreview, setSelectedImagePreview] = useState("");
  const [selectedProductIds, setSelectedProductIds] = useState(() => new Set());
  const [productsToRemove, setProductsToRemove] = useState([]);
  const [isRemovingProduct, setIsRemovingProduct] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const [catalogNotice, setCatalogNotice] = useState("");
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [categoryCreateError, setCategoryCreateError] = useState("");
  const selectVisibleRef = useRef(null);
  const imageDragRef = useRef(null);

  useEffect(() => {
    if (!selectedImage) {
      setSelectedImagePreview("");
      return undefined;
    }

    const previewUrl = URL.createObjectURL(selectedImage);
    setSelectedImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [selectedImage]);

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
  const hasAnyActiveProducts = catalog.products.some(
    (product) => product.is_active,
  );
  const outOfStockCount = catalog.products.filter(
    (product) => product.is_active && product.stock_units === 0,
  ).length;

  const filteredProducts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return catalog.products.filter((product) => {
      const matchesSearch =
        !query ||
        product.name.toLowerCase().includes(query) ||
        product.family_name?.toLowerCase().includes(query) ||
        product.flavor_name?.toLowerCase().includes(query) ||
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

  const visibleActiveProductIds = filteredProducts
    .filter((product) => product.is_active)
    .map((product) => product.id);
  const allVisibleProductsSelected =
    visibleActiveProductIds.length > 0 &&
    visibleActiveProductIds.every((id) => selectedProductIds.has(id));
  const someVisibleProductsSelected = visibleActiveProductIds.some((id) =>
    selectedProductIds.has(id),
  );
  const selectedActiveProducts = catalog.products.filter(
    (product) => selectedProductIds.has(product.id) && product.is_active,
  );

  useEffect(() => {
    if (selectVisibleRef.current) {
      selectVisibleRef.current.indeterminate =
        someVisibleProductsSelected && !allVisibleProductsSelected;
    }
  }, [someVisibleProductsSelected, allVisibleProductsSelected]);

  function startNewProduct() {
    setEditingId(null);
    setDraft(createProductDraft(catalog.categories[0]?.id ?? ""));
    setSelectedImage(null);
    setProductsToRemove([]);
    setRemoveError("");
    setFormError("");
    setNotice("");
    setCatalogNotice("");
    setIsAddingCategory(false);
    setNewCategoryName("");
    setCategoryCreateError("");
  }

  function startNewFlavor() {
    const familyName = draft?.family_name?.trim();
    if (!familyName) return;

    const packageDrafts = draft.options
      .filter((option) => option.is_active)
      .map((option) => ({
        ...createPackageDraft(),
        name: option.name,
        package_size: option.package_size,
        price: option.price,
      }));

    setEditingId(null);
    setDraft({
      ...createProductDraft(draft.category_id),
      family_name: familyName,
      description: draft.description,
      options: packageDrafts.length > 0 ? packageDrafts : [createPackageDraft()],
    });
    setSelectedImage(null);
    setProductsToRemove([]);
    setRemoveError("");
    setFormError("");
    setNotice("");
    setIsAddingCategory(false);
    setNewCategoryName("");
    setCategoryCreateError("");
  }

  function startEditing(product) {
    setEditingId(product.id);
    setDraft(toDraft(product));
    setSelectedImage(null);
    setProductsToRemove([]);
    setRemoveError("");
    setFormError("");
    setNotice("");
    setCatalogNotice("");
    setIsAddingCategory(false);
    setNewCategoryName("");
    setCategoryCreateError("");
  }

  async function confirmProductRemoval() {
    if (productsToRemove.length === 0 || isRemovingProduct) return;

    const removedProducts = productsToRemove;
    const removedProductIds = new Set(
      removedProducts.map((product) => product.id),
    );
    setIsRemovingProduct(true);
    setRemoveError("");

    try {
      if (removedProducts.length === 1) {
        await removeProduct(removedProducts[0].id);
      } else {
        await removeProducts(removedProducts.map((product) => product.id));
      }
      setCatalog((current) => ({
        ...current,
        products: current.products.map((product) =>
          removedProductIds.has(product.id)
            ? { ...product, is_active: false }
            : product,
        ),
      }));
      setSelectedProductIds((current) =>
        new Set([...current].filter((id) => !removedProductIds.has(id))),
      );
      setStatusFilter("active");
      setProductsToRemove([]);
      setCatalogNotice(
        removedProducts.length === 1
          ? `${removedProducts[0].name} was removed from the shop. Find it under Inactive to restore it later.`
          : `${removedProducts.length} products were removed from the shop. Find them under Inactive to restore them later.`,
      );
      setNotice("");

      if (removedProductIds.has(editingId)) {
        setEditingId(null);
        setDraft(createProductDraft(catalog.categories[0]?.id ?? ""));
        setSelectedImage(null);
      }
    } catch (error) {
      setRemoveError(
        error instanceof Error
          ? error.message
          : "We could not remove this product. Please try again.",
      );
    } finally {
      setIsRemovingProduct(false);
    }
  }

  function toggleProductSelection(productId, isSelected) {
    setSelectedProductIds((current) => {
      const next = new Set(current);
      if (isSelected) next.add(productId);
      else next.delete(productId);
      return next;
    });
    setProductsToRemove([]);
    setRemoveError("");
  }

  function toggleVisibleProductSelection(isSelected) {
    setSelectedProductIds((current) => {
      const next = new Set(current);
      for (const productId of visibleActiveProductIds) {
        if (isSelected) next.add(productId);
        else next.delete(productId);
      }
      return next;
    });
    setProductsToRemove([]);
    setRemoveError("");
  }

  function requestProductRemoval(products) {
    if (products.length === 0) return;
    setProductsToRemove(products);
    setRemoveError("");
    setCatalogNotice("");
  }

  async function handleCreateCategory() {
    const categoryName = newCategoryName.trim();
    if (!categoryName) {
      setCategoryCreateError("Enter a category name.");
      return;
    }
    if (categoryName.length > 80) {
      setCategoryCreateError("Category names must be 80 characters or fewer.");
      return;
    }

    setIsCreatingCategory(true);
    setCategoryCreateError("");
    try {
      const result = await createProductCategory(categoryName);
      setCatalog((current) => ({
        ...current,
        categories: [...current.categories, result.category].sort((left, right) =>
          left.name.localeCompare(right.name),
        ),
      }));
      setDraft((current) =>
        current ? { ...current, category_id: result.category.id } : current,
      );
      setIsAddingCategory(false);
      setNewCategoryName("");
      setFormError("");
      setNotice("");
      setCatalogNotice("");
    } catch (error) {
      setCategoryCreateError(
        error instanceof Error
          ? error.message
          : "We could not create this category. Please try again.",
      );
    } finally {
      setIsCreatingCategory(false);
    }
  }

  function updateField(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    setFormError("");
    setNotice("");
  }

  function handleImageSelection(event) {
    const image = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!image) return;

    const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!supportedTypes.includes(image.type)) {
      setSelectedImage(null);
      setFormError("Choose a PNG, JPG, or WEBP image.");
      return;
    }
    if (image.size > 5 * 1024 * 1024) {
      setSelectedImage(null);
      setFormError("Images must be 5 MB or smaller.");
      return;
    }

    setSelectedImage(image);
    setDraft((current) =>
      current
        ? {
            ...current,
            image_position_x: 50,
            image_position_y: 50,
            image_zoom: 100,
          }
        : current,
    );
    setFormError("");
    setNotice("");
  }

  function updateImagePosition(field, value) {
    updateField(field, Number(value));
  }

  function startImageDrag(event) {
    if (!selectedImagePreview && !draft.image_url) return;
    if (event.button !== 0) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    imageDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      positionX: Number(draft.image_position_x) || 50,
      positionY: Number(draft.image_position_y) || 50,
      width: bounds.width,
      height: bounds.height,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveImageWithPointer(event) {
    const drag = imageDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 3) return;
    drag.moved = true;

    setDraft((current) => ({
      ...current,
      image_position_x: Math.max(
        0,
        Math.min(100, Math.round(drag.positionX - (deltaX / drag.width) * 100)),
      ),
      image_position_y: Math.max(
        0,
        Math.min(100, Math.round(drag.positionY - (deltaY / drag.height) * 100)),
      ),
    }));
    setFormError("");
    setNotice("");
  }

  function finishImageDrag(event) {
    if (imageDragRef.current?.pointerId === event.pointerId) {
      imageDragRef.current = null;
    }
  }

  function resetImagePosition() {
    setDraft((current) => ({
      ...current,
      image_position_x: 50,
      image_position_y: 50,
      image_zoom: 100,
    }));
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
      family_name: draft.family_name.trim(),
      flavor_name: draft.flavor_name.trim(),
      description: draft.description.trim(),
      category_id: Number(draft.category_id),
      stock_units: Number(draft.stock_units),
      is_active: draft.is_active,
      image_position_x: Number(draft.image_position_x),
      image_position_y: Number(draft.image_position_y),
      image_zoom: Number(draft.image_zoom),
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
        ? await updateProduct(editingId, product, selectedImage)
        : await createProduct(product, selectedImage);
      setSelectedImage(null);
      setDraft((current) =>
        current ? { ...current, image_url: result.image_url ?? null } : current,
      );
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
      setSelectedProductIds((current) =>
        new Set(
          [...current].filter((id) =>
            latestCatalog.products.some(
              (item) => item.id === id && item.is_active,
            ),
          ),
        ),
      );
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
          <h1 id="admin-catalog-title">Products and pricing</h1>
          <p>
            Manage products, package options, and stock shown in the shop.
          </p>
        </div>
        <a className="admin-preview-link" href="/#product-catalog">
          View public shop <span aria-hidden="true">↗</span>
        </a>
      </section>

      <nav className="admin-section-nav" aria-label="Administrator settings">
        <a href="/admin/catalog" aria-current="page">Catalog</a>
        <a href="/admin/delivery-areas">Delivery areas</a>
        <a href="/admin/orders">Orders</a>
        <a href="/admin/business-applications">Business applications</a>
      </nav>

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
              disabled={
                isLoading ||
                isRemovingProduct ||
                isCreatingCategory
              }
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
                disabled={isRemovingProduct || isCreatingCategory}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setSelectedProductIds(new Set());
                  setProductsToRemove([]);
                  setRemoveError("");
                }}
              >
                <option value="all">Any status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>

          {selectedActiveProducts.length > 0 && (
            <div
              className="admin-selection-toolbar"
              role="region"
              aria-label="Selected products"
            >
              <p>
                <strong>{selectedActiveProducts.length}</strong>{" "}
                {selectedActiveProducts.length === 1
                  ? "product selected"
                  : "products selected"}
              </p>
              <div>
                <button
                  className="admin-selection-clear-button"
                  type="button"
                  disabled={isRemovingProduct || isCreatingCategory}
                  onClick={() => {
                    setSelectedProductIds(new Set());
                    setProductsToRemove([]);
                    setRemoveError("");
                  }}
                >
                  Clear selection
                </button>
                <button
                  className="admin-remove-confirm-button"
                  type="button"
                  disabled={isRemovingProduct || isCreatingCategory}
                  onClick={() => requestProductRemoval(selectedActiveProducts)}
                >
                  Remove selected
                </button>
              </div>
            </div>
          )}

          {catalogNotice && (
            <p className="admin-save-notice admin-catalog-notice" role="status">
              <span aria-hidden="true">✓</span> {catalogNotice}
            </p>
          )}

          {productsToRemove.length > 0 && (
            <section
              className="admin-remove-confirmation"
              aria-labelledby="admin-remove-confirmation-title"
            >
              <div className="admin-remove-confirmation__copy">
                <h3 id="admin-remove-confirmation-title">
                  {productsToRemove.length === 1
                    ? `Remove ${productsToRemove[0].name} from the shop?`
                    : `Remove ${productsToRemove.length} products from the shop?`}
                </h3>
                {productsToRemove.length > 1 && (
                  <p className="admin-remove-confirmation__items">
                    {productsToRemove
                      .slice(0, 4)
                      .map((product) => product.name)
                      .join(", ")}
                    {productsToRemove.length > 4
                      ? `, and ${productsToRemove.length - 4} more`
                      : ""}
                  </p>
                )}
                <p>
                  Customers won’t see{" "}
                  {productsToRemove.length === 1 ? "it" : "these products"} anymore.
                  Past orders stay intact, and you can restore{" "}
                  {productsToRemove.length === 1 ? "it" : "them"} from the
                  Inactive filter.
                </p>
                {removeError && (
                  <p className="admin-remove-confirmation__error" role="alert">
                    {removeError}
                  </p>
                )}
              </div>
              <div className="admin-remove-confirmation__actions">
                <button
                  className="admin-remove-cancel-button"
                  type="button"
                  onClick={() => {
                    setProductsToRemove([]);
                    setRemoveError("");
                  }}
                  disabled={isRemovingProduct || isCreatingCategory}
                >
                  Cancel
                </button>
                <button
                  className="admin-remove-confirm-button"
                  type="button"
                  onClick={confirmProductRemoval}
                  disabled={isRemovingProduct || isCreatingCategory}
                >
                  {isRemovingProduct ? "Removing…" : "Remove product"}
                </button>
              </div>
            </section>
          )}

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
                        <th scope="col" className="admin-select-column">
                          <span className="sr-only">Select visible products</span>
                          <input
                            ref={selectVisibleRef}
                            className="admin-select-checkbox"
                            type="checkbox"
                            checked={allVisibleProductsSelected}
                            onChange={(event) =>
                              toggleVisibleProductSelection(event.target.checked)
                            }
                            disabled={
                              visibleActiveProductIds.length === 0 ||
                              isRemovingProduct ||
                              isCreatingCategory
                            }
                            aria-label="Select all visible active products"
                            title="Select all visible active products"
                          />
                        </th>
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
                            <td className="admin-select-cell">
                              <input
                                className="admin-select-checkbox"
                                type="checkbox"
                                checked={selectedProductIds.has(product.id)}
                                onChange={(event) =>
                                  toggleProductSelection(
                                    product.id,
                                    event.target.checked,
                                  )
                                }
                                disabled={
                                  !product.is_active ||
                                  isRemovingProduct ||
                                  isCreatingCategory
                                }
                                aria-label={`Select ${product.name}`}
                              />
                            </td>
                            <td>
                              <div className="admin-product-cell">
                                {product.image_url ? (
                                  <img
                                    className="admin-product-thumbnail"
                                    src={getProductImageSource(product)}
                                    alt=""
                                    width="40"
                                    height="40"
                                    style={getProductImageFramingStyle(product)}
                                  />
                                ) : (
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
                                )}
                                <div>
                                  <strong>{product.name}</strong>
                                  <span>{product.category}</span>
                                  {product.flavor_name && (
                                    <span>
                                      {product.family_name} · {product.flavor_name}
                                    </span>
                                  )}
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
                              <div className="admin-row-actions">
                                <button
                                  className="admin-edit-button"
                                  type="button"
                                  onClick={() => startEditing(product)}
                                  disabled={isRemovingProduct || isCreatingCategory}
                                  aria-label={`Edit ${product.name}`}
                                >
                                  Edit <span aria-hidden="true">↗</span>
                                </button>
                                {product.is_active && (
                                  <button
                                    className="admin-remove-catalog-button"
                                    type="button"
                                    onClick={() => requestProductRemoval([product])}
                                    disabled={isRemovingProduct || isCreatingCategory}
                                    aria-label={`Remove ${product.name} from the shop`}
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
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
                      : statusFilter === "active" && !hasAnyActiveProducts
                        ? "No active products in the shop."
                      : "No products match those filters."}
                  </strong>
                  <p>
                    {catalog.products.length === 0
                      ? "Add a product and its package options to put it on the shelf."
                      : statusFilter === "active" && !hasAnyActiveProducts
                        ? "Removed products are saved under Inactive so you can restore them later."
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
                  {catalog.products.length > 0 &&
                    statusFilter === "active" &&
                    !hasAnyActiveProducts && (
                      <button
                        className="admin-text-button"
                        type="button"
                        onClick={() => setStatusFilter("inactive")}
                      >
                        View inactive products <span aria-hidden="true">↗</span>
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
              <div className="admin-editor-actions">
                {catalog.products.find((item) => item.id === editingId)
                  ?.family_name && (
                    <button
                      className="admin-editor-new-button"
                      type="button"
                      onClick={startNewFlavor}
                      disabled={
                        isRemovingProduct || isCreatingCategory || isSaving
                      }
                    >
                      <span aria-hidden="true">＋</span> Add flavor
                    </button>
                  )}
                <button
                  className="admin-editor-new-button"
                  type="button"
                  onClick={startNewProduct}
                  disabled={isRemovingProduct || isCreatingCategory || isSaving}
                >
                  <span aria-hidden="true">＋</span> New
                </button>
              </div>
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
                  <span>Flavor family <small>Optional</small></span>
                  <input
                    type="text"
                    value={draft.family_name ?? ""}
                    onChange={(event) =>
                      updateField("family_name", event.target.value)
                    }
                    placeholder="e.g. Jinro"
                    maxLength={120}
                  />
                  <small className="admin-field-help">
                    Products in the same family appear together.
                  </small>
                </label>
                <label className="admin-form-field">
                  <span>Flavor <small>Optional</small></span>
                  <input
                    type="text"
                    value={draft.flavor_name ?? ""}
                    onChange={(event) =>
                      updateField("flavor_name", event.target.value)
                    }
                    placeholder="e.g. Original, Apple, Peach"
                    maxLength={80}
                  />
                  <small className="admin-field-help">
                    Give each flavor its own product image and stock.
                  </small>
                </label>
                <div className="admin-form-field admin-category-field">
                  <label
                    className="admin-category-field__label"
                    htmlFor="admin-product-category"
                  >
                    Category
                  </label>
                  <div className="admin-category-control">
                    <select
                      id="admin-product-category"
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
                    <button
                      className="admin-category-add-button"
                      type="button"
                      onClick={() => {
                        setIsAddingCategory((current) => !current);
                        setCategoryCreateError("");
                      }}
                      aria-expanded={isAddingCategory}
                      aria-controls="admin-category-create-panel"
                      disabled={isCreatingCategory || isRemovingProduct}
                    >
                      {isAddingCategory ? "Close" : "+ Add category"}
                    </button>
                  </div>
                  {isAddingCategory && (
                    <div
                      className="admin-category-create-panel"
                      id="admin-category-create-panel"
                    >
                      <label
                        className="admin-form-field"
                        htmlFor="admin-new-category-name"
                      >
                        <span>New category name</span>
                        <input
                          id="admin-new-category-name"
                          type="text"
                          value={newCategoryName}
                          onChange={(event) => {
                            setNewCategoryName(event.target.value);
                            setCategoryCreateError("");
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              handleCreateCategory();
                            }
                          }}
                          placeholder="e.g. Energy drinks"
                          maxLength={80}
                          disabled={isCreatingCategory}
                        />
                      </label>
                      {categoryCreateError && (
                        <p className="admin-inline-error" role="alert">
                          {categoryCreateError}
                        </p>
                      )}
                      <div className="admin-category-create-actions">
                        <button
                          className="admin-category-cancel-button"
                          type="button"
                          onClick={() => {
                            setIsAddingCategory(false);
                            setNewCategoryName("");
                            setCategoryCreateError("");
                          }}
                          disabled={isCreatingCategory}
                        >
                          Cancel
                        </button>
                        <button
                          className="admin-primary-button admin-category-save-button"
                          type="button"
                          onClick={handleCreateCategory}
                          disabled={
                            isCreatingCategory || !newCategoryName.trim()
                          }
                        >
                          {isCreatingCategory ? "Creating…" : "Create category"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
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
                <div className="admin-image-field admin-form-field--wide">
                  <span className="admin-image-field__label">
                    {draft.family_name?.trim() ? "Flavor image" : "Product image"}{" "}
                    <small>Optional</small>
                  </span>
                  {draft.family_name?.trim() && (
                    <p className="admin-field-help">
                      This flavor’s image appears in the flavor picker and on its
                      product card.
                    </p>
                  )}
                  <div className="admin-image-upload">
                    <div
                      className={
                        selectedImagePreview || draft.image_url
                          ? "admin-image-upload__preview admin-image-upload__preview--positionable"
                          : "admin-image-upload__preview"
                      }
                      onPointerDown={startImageDrag}
                      onPointerMove={moveImageWithPointer}
                      onPointerUp={finishImageDrag}
                      onPointerCancel={finishImageDrag}
                      role={
                        selectedImagePreview || draft.image_url ? "img" : undefined
                      }
                      aria-label={
                        selectedImagePreview || draft.image_url
                          ? "Product card image preview. Drag to move the photo."
                          : undefined
                      }
                    >
                      {selectedImagePreview || draft.image_url ? (
                        <img
                          src={
                            selectedImagePreview ||
                            getProductImageSource(draft)
                          }
                          alt={`Preview of ${draft.name || "new product"}`}
                          draggable="false"
                          style={getProductImageFramingStyle({
                            ...draft,
                            image_url: selectedImagePreview || draft.image_url,
                          })}
                        />
                      ) : (
                        <span aria-hidden="true">＋</span>
                      )}
                    </div>
                    <div className="admin-image-upload__content">
                      <strong>
                        {selectedImage
                          ? selectedImage.name
                          : draft.image_url
                            ? draft.family_name?.trim()
                              ? "Flavor image saved"
                              : "Product image saved"
                            : draft.family_name?.trim()
                              ? "Add an image for this flavor"
                              : "Add a photo to this product card"}
                      </strong>
                      <p>
                        PNG, JPG, or WEBP · up to 5 MB
                        {selectedImagePreview || draft.image_url
                          ? " · drag the preview to reposition"
                          : ""}
                      </p>
                      <label className="admin-image-upload__button">
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleImageSelection}
                          disabled={isSaving}
                          aria-label={
                            draft.family_name?.trim()
                              ? draft.image_url
                                ? "Replace flavor image"
                                : "Upload flavor image"
                              : draft.image_url
                                ? "Replace product image"
                                : "Upload product image"
                          }
                        />
                        <span>
                          {selectedImage || draft.image_url
                            ? draft.family_name?.trim()
                              ? "Change flavor image"
                              : "Choose another image"
                            : "Choose image"}
                        </span>
                      </label>
                    </div>
                  </div>
                  {(selectedImagePreview || draft.image_url) && (
                    <div className="admin-image-framing">
                      <div className="admin-image-framing__heading">
                        <div>
                          <strong>Adjust the card image</strong>
                          <p>Position and zoom are separate controls.</p>
                        </div>
                        <button
                          className="admin-image-framing__reset"
                          type="button"
                          onClick={resetImagePosition}
                          disabled={isSaving}
                        >
                          Reset
                        </button>
                      </div>
                      <div className="admin-image-framing__controls">
                        <label>
                          <span>
                            Horizontal <output>{draft.image_position_x ?? 50}%</output>
                          </span>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="1"
                            value={draft.image_position_x ?? 50}
                            onChange={(event) =>
                              updateImagePosition(
                                "image_position_x",
                                event.target.value,
                              )
                            }
                            disabled={isSaving}
                          />
                        </label>
                        <label>
                          <span>
                            Vertical <output>{draft.image_position_y ?? 50}%</output>
                          </span>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="1"
                            value={draft.image_position_y ?? 50}
                            onChange={(event) =>
                              updateImagePosition(
                                "image_position_y",
                                event.target.value,
                              )
                            }
                            disabled={isSaving}
                          />
                        </label>
                        <label>
                          <span>
                            Zoom <output>{draft.image_zoom ?? 100}%</output>
                          </span>
                          <input
                            type="range"
                            min="100"
                            max="200"
                            step="5"
                            value={draft.image_zoom ?? 100}
                            onChange={(event) =>
                              updateImagePosition("image_zoom", event.target.value)
                            }
                            disabled={isSaving}
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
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
                  disabled={
                    isSaving ||
                    isRemovingProduct ||
                    isCreatingCategory ||
                    catalog.categories.length === 0
                  }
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
