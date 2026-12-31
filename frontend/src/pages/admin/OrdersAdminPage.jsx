import { useEffect, useMemo, useState } from "react";
import {
  cancelAdminOrder,
  getAdminOrders,
  updateAdminOrderStatus,
} from "../../api/client.js";
import DropdownSelect from "../../components/DropdownSelect.jsx";
import "./catalog-admin.css";
import "./orders-admin.css";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

const statusFlow = {
  delivery: ["Pending", "Confirmed", "Packed", "Out for delivery", "Completed"],
  pickup: ["Pending", "Confirmed", "Packed", "Ready for pickup", "Completed"],
};
const allStatuses = [...new Set([...Object.values(statusFlow).flat(), "Cancelled"])];

const actionLabels = {
  Confirmed: "Confirm order",
  Packed: "Mark packed",
  "Out for delivery": "Record rider handoff",
  "Ready for pickup": "Mark ready for pickup",
  Completed: "Complete order",
};

function formatMoney(amount) {
  return `${currencyFormatter.format(Number(amount) || 0)} ៛`;
}

function formatDate(value) {
  const parsed = new Date(`${String(value).replace(" ", "T")}Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function getNextStatus(order) {
  const steps = statusFlow[order.fulfillment_method] ?? [];
  const currentIndex = steps.indexOf(order.status);
  return currentIndex >= 0 ? steps[currentIndex + 1] ?? null : null;
}

function OrderProgress({ order }) {
  const steps = statusFlow[order.fulfillment_method] ?? [];
  const currentIndex = steps.indexOf(order.status);

  return (
    <ol className="order-admin-progress" aria-label={`Order progress: ${order.status}`}>
      {steps.map((step, index) => {
        const isCurrent = index === currentIndex;
        const isComplete = index < currentIndex || order.status === "Completed";

        return (
          <li
            className={[
              "order-admin-progress__step",
              isComplete ? "is-complete" : "",
              isCurrent ? "is-current" : "",
            ].filter(Boolean).join(" ")}
            aria-current={isCurrent ? "step" : undefined}
            key={step}
          >
            <span className="order-admin-progress__marker" aria-hidden="true">
              {isComplete ? (
                <svg viewBox="0 0 20 20" focusable="false">
                  <path d="m4.5 10.25 3.6 3.6 7.4-7.7" />
                </svg>
              ) : isCurrent ? (
                <span className="order-admin-progress__current-dot" />
              ) : (
                <span className="order-admin-progress__number">
                  {String(index + 1).padStart(2, "0")}
                </span>
              )}
            </span>
            <span className="order-admin-progress__label">{step}</span>
            <span className="sr-only">
              {isComplete ? "Completed" : isCurrent ? "Current step" : "Upcoming"}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function OrdersAdminPage() {
  const [orders, setOrders] = useState([]);
  const [fulfillmentFilter, setFulfillmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [savingOrderId, setSavingOrderId] = useState(null);
  const [cancellationReasons, setCancellationReasons] = useState({});
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let ignoreResult = false;

    async function loadOrders() {
      setIsLoading(true);
      setLoadError("");
      try {
        const result = await getAdminOrders();
        if (!ignoreResult) setOrders(result);
      } catch (error) {
        if (!ignoreResult) {
          setLoadError(
            error instanceof Error ? error.message : "We could not load orders.",
          );
        }
      } finally {
        if (!ignoreResult) setIsLoading(false);
      }
    }

    loadOrders();
    return () => {
      ignoreResult = true;
    };
  }, [loadAttempt]);

  useEffect(() => {
    if (isLoading || !window.location.hash) return;
    const targetId = decodeURIComponent(window.location.hash.slice(1));
    document.getElementById(targetId)?.scrollIntoView({ block: "start" });
  }, [isLoading, orders]);

  const filteredOrders = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return orders.filter((order) => {
      const matchesFulfillment =
        fulfillmentFilter === "all" || order.fulfillment_method === fulfillmentFilter;
      const matchesStatus = statusFilter === "all" || order.status === statusFilter;
      const searchableText = [
        order.order_number,
        order.customer?.login_name,
        order.cancellation_reason,
        ...order.items.map(
          (item) => `${item.product_name} ${item.flavor_name ?? ""} ${item.option_name}`,
        ),
      ].join(" ").toLowerCase();
      return matchesFulfillment && matchesStatus && (!query || searchableText.includes(query));
    });
  }, [orders, fulfillmentFilter, statusFilter, searchTerm]);

  const pendingCount = orders.filter((order) => order.status === "Pending").length;
  const completedOrders = orders.filter((order) => order.status === "Completed");
  const completedOrderValue = completedOrders.reduce(
    (total, order) => total + (Number(order.total) || 0),
    0,
  );

  async function advanceOrder(order) {
    const nextStatus = getNextStatus(order);
    if (!nextStatus) return;

    setSavingOrderId(order.id);
    setActionError("");
    setNotice("");
    try {
      const result = await updateAdminOrderStatus(order.id, nextStatus);
      setOrders((current) =>
        current.map((item) => item.id === result.order.id ? result.order : item),
      );
      setNotice(`${result.order.order_number} moved to ${result.order.status}.`);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "We could not update this order.",
      );
    } finally {
      setSavingOrderId(null);
    }
  }

  async function cancelOrder(order) {
    const reason = (cancellationReasons[order.id] ?? "").trim();
    if (!reason) {
      setActionError("Enter a reason before cancelling this order.");
      return;
    }

    setSavingOrderId(order.id);
    setActionError("");
    setNotice("");
    try {
      const result = await cancelAdminOrder(order.id, reason);
      setOrders((current) =>
        current.map((item) => item.id === result.order.id ? result.order : item),
      );
      setNotice(`${result.order.order_number} was cancelled and reserved stock was returned.`);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "We could not cancel this order.",
      );
    } finally {
      setSavingOrderId(null);
    }
  }

  return (
    <main className="catalog-page admin-catalog-page orders-admin-page">
      <section className="admin-hero" aria-labelledby="admin-orders-title">
        <div className="admin-hero__copy">
          <h1 id="admin-orders-title">Orders</h1>
          <p>
            Move each order through its next fulfillment step.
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
        <a href="/admin/orders" aria-current="page">Orders</a>
        <a href="/admin/business-applications">Business applications</a>
      </nav>

      <section className="admin-summary order-admin-overview" aria-label="Order overview">
        <article className="admin-summary-card">
          <span className="admin-summary-card__icon" aria-hidden="true">◫</span>
          <div><p>All orders</p><strong>{orders.length}</strong></div>
        </article>
        <article className="admin-summary-card">
          <span className="admin-summary-card__icon admin-summary-card__icon--stock" aria-hidden="true">◷</span>
          <div><p>Pending</p><strong>{pendingCount}</strong></div>
        </article>
        <article className="admin-summary-card">
          <span className="admin-summary-card__icon admin-summary-card__icon--live" aria-hidden="true">✓</span>
          <div><p>Completed</p><strong>{completedOrders.length}</strong></div>
        </article>
        <article className="admin-summary-card">
          <span className="admin-summary-card__icon admin-summary-card__icon--live" aria-hidden="true">៛</span>
          <div><p>Completed order value</p><strong>{formatMoney(completedOrderValue)}</strong></div>
        </article>
      </section>

      <section className="admin-panel order-admin-panel" aria-labelledby="order-list-title">
        <div className="admin-panel__heading">
          <div>
            <p className="admin-panel__eyebrow">Fulfillment queue</p>
            <h2 id="order-list-title">Customer orders</h2>
          </div>
          <span className="order-admin-total">{filteredOrders.length} shown</span>
        </div>

        <div className="admin-filters order-admin-filters" aria-label="Filter orders">
          <label className="admin-search-field">
            <span className="sr-only">Search orders</span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.6" />
              <path d="m16 16 4.2 4.2" />
            </svg>
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search order, customer, or item"
            />
          </label>
          <label className="admin-select-field">
            <span className="sr-only">Fulfillment method</span>
            <DropdownSelect
              value={fulfillmentFilter}
              onChange={setFulfillmentFilter}
              options={[
                { value: "all", label: "All methods" },
                { value: "delivery", label: "Delivery" },
                { value: "pickup", label: "Pickup" },
              ]}
            />
          </label>
          <label className="admin-select-field admin-select-field--status">
            <span className="sr-only">Order status</span>
            <DropdownSelect
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: "all", label: "All statuses" },
                ...allStatuses.map((status) => ({
                  value: status,
                  label: status,
                })),
              ]}
            />
          </label>
        </div>

        {notice && <p className="admin-save-notice order-admin-notice" role="status"><span aria-hidden="true">✓</span> {notice}</p>}
        {actionError && <p className="admin-inline-error order-admin-notice" role="alert"><span aria-hidden="true">!</span> {actionError}</p>}

        {isLoading && (
          <div className="admin-table-message" role="status">
            <span className="loading-dot" aria-hidden="true" /> Loading orders…
          </div>
        )}
        {!isLoading && loadError && (
          <div className="admin-table-message order-admin-load-error" role="alert">
            <p>We couldn’t load orders: {loadError}</p>
            <button className="admin-text-button" type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>
              Try again
            </button>
          </div>
        )}
        {!isLoading && !loadError && filteredOrders.length === 0 && (
          <div className="admin-table-empty order-admin-empty">
            <span aria-hidden="true">◫</span>
            <strong>{orders.length === 0 ? "No orders yet" : "No orders match these filters"}</strong>
            <p>{orders.length === 0 ? "New customer orders will appear here." : "Try another search or filter."}</p>
          </div>
        )}
        {!isLoading && !loadError && filteredOrders.length > 0 && (
          <div className="order-admin-list">
            {filteredOrders.map((order) => {
              const nextStatus = getNextStatus(order);
              const steps = statusFlow[order.fulfillment_method] ?? [];
              const currentIndex = steps.indexOf(order.status);
              const isSaving = savingOrderId === order.id;

              return (
                <article className="order-admin-card" id={`order-${order.id}`} key={order.id}>
                  <header className="order-admin-card__header">
                    <div>
                      <h3>{order.order_number}</h3>
                      <p>Placed <time dateTime={order.created_at.replace(" ", "T")}>{formatDate(order.created_at)}</time></p>
                    </div>
                    <div className="order-admin-card__tags">
                      <span className={`order-admin-status order-admin-status--${order.status.toLowerCase().replaceAll(" ", "-")}`}>{order.status}</span>
                      <span className="order-admin-method">{order.fulfillment_method}</span>
                    </div>
                  </header>

                  <div className="order-admin-customer">
                    <span className="order-admin-customer__avatar" aria-hidden="true">
                      {(order.customer?.login_name ?? "C").slice(0, 1).toUpperCase()}
                    </span>
                    <div><span>Customer</span><strong>{order.customer?.login_name ?? "Customer"}</strong></div>
                  </div>

                  {order.status === "Cancelled" ? (
                    <p className="order-admin-cancelled-note">Cancelled before packing.</p>
                  ) : (
                    <OrderProgress order={order} />
                  )}

                  <div className="order-admin-card__details">
                    <section className="order-admin-items" aria-label="Order items">
                      <h4>Items</h4>
                      <ul>
                        {order.items.map((item, index) => (
                          <li
                            key={`${order.id}-${item.option_id}-${item.flavor_id ?? "default"}-${index}`}
                          >
                            <div>
                              <strong>{item.product_name}</strong>
                              <span>
                                {item.flavor_name ? `${item.flavor_name} · ` : ""}
                                {item.option_name} · {item.package_size} {item.package_size === 1 ? "unit" : "units"}
                              </span>
                              {item.discount_amount > 0 && (
                                <small className="order-admin-item-discount">
                                  {item.discount_percent}% discount · −{formatMoney(item.discount_amount)}
                                </small>
                              )}
                            </div>
                            <span className="order-admin-item-quantity">× {item.quantity}</span>
                          </li>
                        ))}
                      </ul>
                    </section>

                    {order.fulfillment_method === "delivery" ? (
                      <section className="order-admin-delivery" aria-label="Delivery details">
                        <h4>Delivery details</h4>
                        <strong>{order.delivery_area?.name ?? "Delivery area unavailable"}</strong>
                        <p>{order.delivery_address || "No saved address"}</p>
                        {order.status === "Packed" && <small>Coordinate the rider, then record the handoff to start delivery.</small>}
                      </section>
                    ) : (
                      <section className="order-admin-delivery" aria-label="Pickup details">
                        <h4>Pickup</h4>
                        <strong>Customer pickup</strong>
                        <p>No delivery address is needed. Mark ready when the order is packed.</p>
                      </section>
                    )}
                  </div>

                  {order.status === "Cancelled" && order.cancellation_reason && (
                    <section className="order-admin-cancellation-reason" aria-label="Cancellation reason">
                      <h4>Cancellation reason</h4>
                      <p>{order.cancellation_reason}</p>
                    </section>
                  )}

                  {["Pending", "Confirmed"].includes(order.status) && (
                    <form
                      className="order-admin-cancel-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        cancelOrder(order);
                      }}
                    >
                      <label
                        className="admin-form-field"
                        htmlFor={`cancel-reason-${order.id}`}
                      >
                        Cancellation reason
                        <textarea
                          id={`cancel-reason-${order.id}`}
                          value={cancellationReasons[order.id] ?? ""}
                          onChange={(event) => {
                            const reason = event.target.value;
                            setCancellationReasons((current) => ({
                              ...current,
                              [order.id]: reason,
                            }));
                          }}
                          maxLength={500}
                          required
                          rows={2}
                          placeholder="Why is this order being cancelled?"
                          disabled={savingOrderId !== null}
                        />
                      </label>
                      <button
                        className="order-admin-cancel-button"
                        type="submit"
                        disabled={savingOrderId !== null}
                      >
                        {isSaving ? "Cancelling…" : "Cancel order"}
                      </button>
                    </form>
                  )}

                  <footer className="order-admin-card__footer">
                    <div className="order-admin-amounts">
                      <span>Subtotal {formatMoney(order.subtotal)}</span>
                      {order.discount_total > 0 && <span>Discount −{formatMoney(order.discount_total)}</span>}
                      {order.fulfillment_method === "delivery" && <span>Delivery {formatMoney(order.delivery_fee)}</span>}
                      <strong>Total {formatMoney(order.total)}</strong>
                    </div>
                    {nextStatus ? (
                      <button
                        className="admin-primary-button order-admin-action"
                        type="button"
                        onClick={() => advanceOrder(order)}
                        disabled={savingOrderId !== null}
                      >
                        {isSaving ? "Updating…" : actionLabels[nextStatus]}
                        {!isSaving && <span aria-hidden="true">↗</span>}
                      </button>
                    ) : order.status === "Cancelled" ? (
                      <span className="order-admin-cancelled">Order cancelled</span>
                    ) : order.status === "Completed" ? (
                      <span className="order-admin-complete">Order completed</span>
                    ) : (
                      <span className="order-admin-needs-attention">Needs attention</span>
                    )}
                  </footer>
                  {currentIndex < 0 && order.status !== "Cancelled" && <p className="admin-inline-error">This order has an unrecognized status and needs attention.</p>}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
