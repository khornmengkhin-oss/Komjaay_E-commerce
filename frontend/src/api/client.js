const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** Send a request to Flask and return its response body. */
export async function apiRequest(path, options = {}) {
  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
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
        : body;

    throw new ApiError(
      message || `Request failed with status ${response.status}`,
      response.status,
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

/** Load the product list from Flask. */
export function getProducts() {
  return apiRequest("/products");
}

/** Load the complete catalog and seeded categories for an administrator. */
export function getAdminCatalog() {
  return apiRequest("/products/admin");
}

/** Create a product and its package options as an administrator. */
export function createProduct(product) {
  return apiRequest("/products", {
    method: "POST",
    body: JSON.stringify(product),
  });
}

/** Update a product and its package options as an administrator. */
export function updateProduct(productId, product) {
  return apiRequest(`/products/${productId}`, {
    method: "PUT",
    body: JSON.stringify(product),
  });
}
