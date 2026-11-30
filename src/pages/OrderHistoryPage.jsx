import AccountMessage from "../components/AccountMessage";
import AccountSectionHeading from "../components/AccountSectionHeading";
import StatusIcon from "../components/StatusIcon";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAccountUpdates } from "../context/AccountUpdatesContext";
import { supabase } from "../lib/supabaseClient";
import { FaEye } from "react-icons/fa";
import AccountLoading from "../components/AccountLoading";
import Header from "../components/Header";
import Footer from "../components/Footer";
import "../styles/OrderHistoryPage.css";

export default function OrderHistoryPage({ embedded = false, checkingAccess = false }) {
  const { user } = useAuth();
  const { acknowledge } = useAccountUpdates();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [activeTab, setActiveTab] = useState("All");
  const [paymentRetryByOrder, setPaymentRetryByOrder] = useState({});
  const [retryingOrderId, setRetryingOrderId] = useState(null);
  const ordersLoading = checkingAccess || loading;
  const Content = embedded ? "div" : "main";

  useEffect(() => {
    if (checkingAccess) return;
    let active = true;
    const fetchOrders = async () => {
      if (!user) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from("orders")
          .select(
            `
            *,
            order_items (
              *,
              product:product_id (
                id,
                name,
                product_images (image_url, is_primary)
              )
            )
          `,
          )
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });
        if (error) throw error;
        if (!active) return;
        setLoadError(false);
        const enriched = (data || []).map((order) => ({
          ...order,
          order_items: order.order_items?.map((item) => ({
            ...item,
            image_url:
              item.product?.product_images?.find((img) => img.is_primary)
                ?.image_url ||
              item.product?.product_images?.[0]?.image_url ||
              null,
          })),
        }));
        setOrders(enriched);
        const pendingOrders = enriched.filter((order) => order.order_status?.toLowerCase() === "pending");
        setPaymentRetryByOrder(Object.fromEntries(pendingOrders.map((order) => [order.id, { status: "checking" }])));

        const retryChecks = await Promise.all(pendingOrders.map(async (order) => {
          const { data: paymentData, error: paymentError } = await supabase.functions.invoke("create-paymongo-checkout", {
            body: { orderId: Number(order.id) },
          }).catch(() => ({ data: null, error: true }));
          if (paymentData?.paymentWindowExpired || paymentData?.orderNotPayable) {
            return [order.id, { status: "expired" }];
          }
          if (paymentData?.alreadyPaid || paymentData?.paymentConfirmationPending) {
            return [order.id, { status: "confirming" }];
          }
          if (paymentError || !paymentData?.checkoutUrl?.startsWith("https://checkout.paymongo.com/")) {
            return [order.id, { status: "unavailable" }];
          }
          return [order.id, { status: "available" }];
        }));
        if (active) {
          setPaymentRetryByOrder(Object.fromEntries(retryChecks));
          acknowledge("orders", enriched);
        }
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchOrders();
    return () => { active = false; };
  }, [user, acknowledge, checkingAccess, retry]);

  const handleRetryPayment = async (orderId) => {
    setRetryingOrderId(orderId);
    const { data, error } = await supabase.functions.invoke("create-paymongo-checkout", {
      body: { orderId: Number(orderId) },
    });
    if (data?.paymentWindowExpired || data?.orderNotPayable) {
      setPaymentRetryByOrder((current) => ({ ...current, [orderId]: { status: "expired" } }));
    } else if (data?.alreadyPaid || data?.paymentConfirmationPending) {
      setPaymentRetryByOrder((current) => ({ ...current, [orderId]: { status: "confirming" } }));
    } else if (error || !data?.checkoutUrl?.startsWith("https://checkout.paymongo.com/")) {
      setPaymentRetryByOrder((current) => ({ ...current, [orderId]: { status: "unavailable" } }));
    } else {
      window.location.assign(data.checkoutUrl);
      return;
    }
    setRetryingOrderId(null);
  };

  const counts = {
    All: orders.length,
    Pending: orders.filter((order) => order.order_status?.toLowerCase() === "pending").length,
    Processing: orders.filter((order) => order.order_status?.toLowerCase() === "processing").length,
    Completed: orders.filter((order) => order.order_status?.toLowerCase() === "completed").length,
  };

  const filteredOrders = orders.filter((order) => (
    activeTab === "All" || order.order_status?.toLowerCase() === activeTab.toLowerCase()
  ));

  const formatPrice = (price) => `₱${Number(price || 0).toFixed(2)}`;

  const formatOrderNumber = (order) => {
    const date = new Date(order.created_at);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const paddedId = String(order.id).padStart(4, "0");
    return `#APO-${year}${month}${day}-${paddedId}`;
  };

  const getStatusLabel = (status) => {
    switch (status?.toLowerCase()) {
      case "pending": return "Payment pending";
      case "processing": return "Processing";
      case "confirmed": return "Confirmed";
      case "ready_for_pickup": return "Ready for pickup";
      case "ready_for_delivery": return "Ready for delivery";
      case "out_for_delivery": return "Out for delivery";
      case "completed": return "Completed";
      case "cancelled": return "Cancelled";
      case "manual_review": return "On hold · review needed";
      default: return status || "Pending";
    }
  };

  const getStatusClass = (status) => {
    switch (status?.toLowerCase()) {
      case "completed":
      case "confirmed":
      case "ready_for_pickup": return "order-history__status--success";
      case "processing":
      case "ready_for_delivery":
      case "out_for_delivery": return "order-history__status--progress";
      case "cancelled": return "order-history__status--neutral";
      case "manual_review": return "order-history__status--review";
      case "pending": return "order-history__status--pending";
      default: return "order-history__status--neutral";
    }
  };

  return (
    <>
      {!embedded && <Header />}
      <Content className={`order-history ${embedded ? "order-history--embedded" : "order-history--standalone"}`}>
        <div className="order-history__inner">
          <AccountSectionHeading
            title="Order history"
            description="Track and manage all your eyewear orders."
            className={embedded ? undefined : "order-history__heading"}
          />

          <div className="order-history__filters" role="tablist" aria-label="Filter orders by status">
            {["All", "Pending", "Processing", "Completed"].map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                disabled={loadError && !ordersLoading}
                onClick={() => setActiveTab(tab)}
                className={activeTab === tab ? "order-history__filter is-active" : "order-history__filter"}
              >
                {tab} {(ordersLoading || !loadError) && <span>({ordersLoading ? 0 : counts[tab]})</span>}
              </button>
            ))}
          </div>

          {ordersLoading ? <AccountLoading section="orders" /> : loadError ? (
            <AccountMessage title="Could not load orders" onRetry={() => setRetry((count) => count + 1)} />
          ) : orders.length === 0 ? (
            <AccountMessage title="No orders yet" description="Your orders will appear here after checkout." to="/shop" actionLabel="Browse frames" />
          ) : filteredOrders.length === 0 ? (
            <AccountMessage title="No orders found" description="Try choosing a different order status." actionLabel="Clear filter" onAction={() => setActiveTab("All")} />
          ) : (
            <div className="order-history__list">
              {filteredOrders.map((order) => {
                const isPickup = order.fulfillment_method === "pickup";
                const paymentExpired = order.order_status?.toLowerCase() === "pending"
                  && paymentRetryByOrder[order.id]?.status === "expired";
                const paymentUnverified = order.order_status === "confirmed" && order.step_statuses?.["2"] !== "Completed";
                const displayStatus = paymentExpired ? "expired" : paymentUnverified ? "pending" : order.order_status?.toLowerCase();
                const statusClass = paymentExpired ? "order-history__status--expired" : getStatusClass(displayStatus);
                const orderItems = order.order_items || [];
                const totalQuantity = orderItems.reduce(
                  (sum, item) => sum + (item.quantity || 1),
                  0,
                );
                const orderDate = new Date(order.created_at).toLocaleDateString(
                  "en-PH",
                  {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  },
                );

                return (
                  <article key={order.id} className="order-history__card">
                    <header className="order-history__card-header">
                      <div className="order-history__order-meta">
                        <strong>{formatOrderNumber(order)}</strong>
                        <span>{orderDate}</span>
                      </div>
                      <span className={`order-history__status ${statusClass}`}>
                        <StatusIcon status={displayStatus} />
                        {paymentExpired
                          ? "Payment window expired"
                          : order.order_status?.toLowerCase() === "pending" && ["checking", "confirming"].includes(paymentRetryByOrder[order.id]?.status)
                            ? "Checking payment"
                          : order.order_status?.toLowerCase() === "pending"
                            ? paymentRetryByOrder[order.id]?.status === "unavailable" ? "Payment status unavailable" : "Awaiting payment"
                            : paymentUnverified
                              ? "Payment unverified"
                              : getStatusLabel(order.order_status)}
                      </span>
                      <strong className="order-history__total">{formatPrice(order.total)}</strong>
                    </header>

                    <div className="order-history__items">
                      {orderItems.map((item) => {
                        return (
                          <div key={item.id} className="order-history__item">
                            <div className="order-history__thumb">
                              {item.image_url ? (
                                <img
                                  src={item.image_url}
                                  alt={item.product_name}
                                  loading="lazy"
                                />
                              ) : (
                                <div className="order-history__thumb-placeholder">
                                  Product image unavailable
                                </div>
                              )}
                            </div>
                            <div className="order-history__product">
                              <h2>{item.product_name}</h2>
                              <p>{[item.selected_color, `Qty: ${item.quantity}`, item.lens_package_name && `Lens: ${item.lens_package_name}`].filter(Boolean).join(" · ")}</p>
                              {item.prescription_data && <span className="order-history__rx"><FaEye aria-hidden="true" /> Prescription uploaded</span>}
                            </div>
                            <strong className="order-history__item-total">{formatPrice(item.subtotal)}</strong>
                          </div>
                        );
                      })}
                    </div>

                    <footer className="order-history__card-footer">
                      <Link to={`/order-status/${order.id}`} className="order-history__details-link">View details</Link>
                      {["confirmed", "processing"].includes(order.order_status) && order.step_statuses?.["3"] === "Resubmission needed" && (
                        <span className="order-history__status order-history__status--resubmission"><StatusIcon status="rejected" />New prescription copy needed</span>
                      )}
                      {order.order_status?.toLowerCase() === "pending" && paymentRetryByOrder[order.id]?.status === "available" && (
                        <button
                          type="button"
                          className="order-history__retry-button"
                          onClick={() => handleRetryPayment(order.id)}
                          disabled={retryingOrderId === order.id}
                        >
                          {retryingOrderId === order.id ? "Opening QR Ph…" : "Try QR Ph again"}
                        </button>
                      )}
                      {order.order_status?.toLowerCase() === "pending" && ["checking", "confirming"].includes(paymentRetryByOrder[order.id]?.status) && (
                        <span className="order-history__payment-note">{paymentRetryByOrder[order.id]?.status === "checking" ? "Checking payment window…" : "Checking payment status…"}</span>
                      )}
                      {order.order_status?.toLowerCase() === "pending" && paymentRetryByOrder[order.id]?.status === "expired" && (
                        <span className="order-history__payment-note">This order can’t be paid now. Start a new order from your cart.</span>
                      )}
                      <span className="order-history__fulfillment">{isPickup ? "Store pickup · Rosario Branch" : "Delivery"}</span>
                      <span className="order-history__item-count">{totalQuantity} {totalQuantity === 1 ? "item" : "items"}</span>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </Content>
      {!embedded && <Footer />}
    </>
  );
}
