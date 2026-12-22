const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api";

/** Send a request to Flask and return its response body. */
export async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof body === "object" && body !== null
        ? (body.message ?? body.error)
        : body;

    throw new Error(message || `Request failed with status ${response.status}`);
  }

  return body;
}

/** Load the product list from Flask. */
export function getProducts() {
  return apiRequest("/products");
}
