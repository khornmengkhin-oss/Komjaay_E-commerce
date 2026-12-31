const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api";

export class ApiError extends Error {
  constructor(message, status, body = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

/** Send a request to Flask and return its response body. */
export async function apiRequest(path, options = {}) {
  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body && !(options.body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    throw new Error(
      "Could not connect to Komjaay. Check that Flask is running and try again.",
      { cause: error },
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof body === "object" && body !== null
        ? (body.message ?? body.error)
        : contentType.includes("text/html")
          ? "The server returned an unexpected error. Please try again or check Flask."
          : body;

    throw new ApiError(
      message || `Request failed with status ${response.status}`,
      response.status,
      body,
    );
  }

  return body;
}

/** Create a customer account. Registration does not start a session. */
export async function registerAccount({ loginName, password }) {
  const result = await apiRequest("/auth/register", {
    method: "POST",
    body: JSON.stringify({ login_name: loginName, password }),
  });

  return result.user;
}

/** Start a Flask session and return the signed-in account. */
export async function signIn({ loginName, password }) {
  const result = await apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ login_name: loginName, password }),
  });

  return result.user;
}

/** Clear the current Flask session. */
export function signOut() {
  return apiRequest("/auth/logout", { method: "POST" });
}

/** Read the account attached to the browser's Flask session cookie. */
export async function getCurrentUser() {
  const result = await apiRequest("/auth/current-user");
  return result.user;
}

/** Load in-app notices for the signed-in account. */
export async function getNotifications() {
  const result = await apiRequest("/notifications");
  return result.notifications;
}

/** Mark one of the signed-in account's notices as read. */
export function markNotificationRead(notificationId) {
  return apiRequest(`/notifications/${notificationId}/read`, { method: "PATCH" });
}

/** Load the product list from Flask. */
export function getProducts() {
  return apiRequest("/products");
}

/** Load active delivery areas for customer checkout. */
export async function getDeliveryAreas() {
  return apiRequest("/delivery-areas");
}

/** Get a fresh checkout quote for the signed-in customer's saved cart. */
export async function getCheckoutQuote({
  fulfillmentMethod,
  deliveryAreaId = null,
  deliveryAddress = null,
}) {
  const result = await apiRequest("/orders/quote", {
    method: "POST",
    body: JSON.stringify({
      fulfillment_method: fulfillmentMethod,
      delivery_area_id: deliveryAreaId,
      delivery_address: deliveryAddress,
    }),
  });

  return result.quote;
}

/** Submit the reviewed quote with an idempotency key for safe retries. */
export async function submitOrder(checkoutKey, quote) {
  return apiRequest("/orders", {
    method: "POST",
    body: JSON.stringify({ checkout_key: checkoutKey, quote }),
  });
}

/** Load the signed-in customer's saved orders. */
export async function getMyOrders() {
  const result = await apiRequest("/orders");
  return result.orders;
}

/** Cancel one Pending order belonging to the signed-in customer. */
export function cancelMyOrder(orderId) {
  return apiRequest(`/orders/${orderId}/cancel`, { method: "POST" });
}

/** Load the latest business application for the signed-in customer. */
export async function getBusinessApplication() {
  const result = await apiRequest("/business/application");
  return result.application;
}

/** Submit a Pending business application for the signed-in customer. */
export async function submitBusinessApplication(application) {
  const result = await apiRequest("/business/application", {
    method: "POST",
    body: JSON.stringify(application),
  });
  return result.application;
}

/** Load the pending business application queue for an administrator. */
export async function getAdminBusinessApplications() {
  const result = await apiRequest("/business/admin/applications");
  return result.applications;
}

/** Approve or reject a pending application as the signed-in administrator. */
export function reviewBusinessApplication(applicationId, decision, reason = "") {
  return apiRequest(`/business/admin/applications/${applicationId}/review`, {
    method: "PATCH",
    body: JSON.stringify({ decision, reason }),
  });
}

/** Load all orders and customer details for an administrator. */
export async function getAdminOrders() {
  const result = await apiRequest("/orders/admin");
  return result.orders;
}

/** Advance an order to its next valid fulfillment status. */
export function updateAdminOrderStatus(orderId, status) {
  return apiRequest(`/orders/${orderId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

/** Cancel an eligible order as an administrator and save the reason. */
export function cancelAdminOrder(orderId, reason) {
  return apiRequest(`/orders/admin/${orderId}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

/** Load all delivery areas, including inactive ones, for an administrator. */
export function getAdminDeliveryAreas() {
  return apiRequest("/delivery-areas/admin");
}

/** Add a delivery area as an administrator. */
export function createDeliveryArea(area) {
  return apiRequest("/delivery-areas", {
    method: "POST",
    body: JSON.stringify(area),
  });
}

/** Update a delivery area as an administrator. */
export function updateDeliveryArea(areaId, area) {
  return apiRequest(`/delivery-areas/${areaId}`, {
    method: "PUT",
    body: JSON.stringify(area),
  });
}

/** Deactivate an area while keeping its saved record available to admins. */
export function deactivateDeliveryArea(areaId) {
  return apiRequest(`/delivery-areas/${areaId}`, { method: "DELETE" });
}

/** Load the signed-in customer's saved cart. */
export async function getCart() {
  const result = await apiRequest("/cart");
  return result.cart;
}

/** Add one or more packages of an option to the signed-in customer's cart. */
export async function addCartItem(optionId, quantity = 1, flavorId = null) {
  const result = await apiRequest("/cart/items", {
    method: "POST",
    body: JSON.stringify({ option_id: optionId, quantity, flavor_id: flavorId }),
  });

  return result.cart;
}

/** Set the saved quantity for a packaging option. */
export async function updateCartItemQuantity(cartItemId, quantity) {
  const result = await apiRequest(`/cart/items/${cartItemId}`, {
    method: "PUT",
    body: JSON.stringify({ quantity }),
  });

  return result.cart;
}

/** Remove a packaging option from the signed-in customer's cart. */
export async function removeCartItem(cartItemId) {
  const result = await apiRequest(`/cart/items/${cartItemId}`, {
    method: "DELETE",
  });

  return result.cart;
}

/** Load the complete catalog and seeded categories for an administrator. */
export function getAdminCatalog() {
  return apiRequest("/products/admin");
}

/** Load configured quantity discount tiers as an administrator. */
export function getAdminDiscountTiers() {
  return apiRequest("/products/discount-tiers");
}

/** Create one quantity discount tier for a packaging option. */
export function createDiscountTier(tier) {
  return apiRequest("/products/discount-tiers", {
    method: "POST",
    body: JSON.stringify(tier),
  });
}

/** Update one saved quantity discount tier. */
export function updateDiscountTier(tierId, tier) {
  return apiRequest(`/products/discount-tiers/${tierId}`, {
    method: "PUT",
    body: JSON.stringify(tier),
  });
}

/** Delete one saved quantity discount tier. */
export function deleteDiscountTier(tierId) {
  return apiRequest(`/products/discount-tiers/${tierId}`, {
    method: "DELETE",
  });
}

/** Create a new product category as an administrator. */
export function createProductCategory(name) {
  return apiRequest("/products/categories", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

/** Create a product and its package options as an administrator. */
export function createProduct(product, imageFile = null, flavorImages = []) {
  return saveProductRequest("/products", "POST", product, imageFile, flavorImages);
}

/** Update a product and its package options as an administrator. */
export function updateProduct(productId, product, imageFile = null, flavorImages = []) {
  return saveProductRequest(
    `/products/${productId}`,
    "PUT",
    product,
    imageFile,
    flavorImages,
  );
}

/** Hide a product from the public shop while preserving its history. */
export function removeProduct(productId) {
  return apiRequest(`/products/${productId}`, { method: "DELETE" });
}

/** Hide multiple products from the public shop in one admin action. */
export function removeProducts(productIds) {
  return apiRequest("/products/bulk-remove", {
    method: "POST",
    body: JSON.stringify({ product_ids: productIds }),
  });
}

function saveProductRequest(path, method, product, imageFile = null, flavorImages = []) {
  let body = JSON.stringify(product);
  if (imageFile || flavorImages.length > 0) {
    body = new FormData();
    body.set("product", JSON.stringify(product));
    if (imageFile) body.set("image", imageFile);
    for (const { index, file } of flavorImages) {
      body.set(`flavor-${index}`, file);
    }
  }

  return apiRequest(path, { method, body });
}
