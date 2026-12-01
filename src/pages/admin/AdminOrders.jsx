import { useState, useEffect, useRef } from 'react';
import { FiEye, FiX, FiCheckCircle, FiInfo } from 'react-icons/fi';
import useLocalConfirm from '../../hooks/useLocalConfirm';
import { useNotification } from '../../context/useNotification';
import adminApi from '../../utils/adminApi';
import { formatPrice } from '../../utils/formatPrice';
import { STATUS_COLORS } from '../../utils/constants';
import { formatISTDateTime } from '../../utils/dateFormatter';
import { Reveal } from '../../components/ui/animations';
import ReturnPanel from '../../components/admin/ReturnPanel';
import { TableSkeleton, PageSkeleton } from '../../components/ui/skeleton';

const STATUSES = ['AwaitingPayment', 'Placed', 'Processing', 'Packed', 'Shipped', 'OutForDelivery', 'Delivered', 'Returned', 'Cancelled'];

const SHIPPABLE = ['Placed', 'Processing', 'Packed'];

const CANCELLABLE = ['AwaitingPayment', 'Placed', 'Processing', 'Packed'];

const OrderDetailModal = ({ order: initialOrder, onClose, onChanged }) => {
  const notify = useNotification();
  const { ask, dialog } = useLocalConfirm();
  const [order, setOrder] = useState(initialOrder);
  const paymentInfo = order.paymentInfo || {};
  const isPaid = paymentInfo.status === 'Completed';
  const [shipment, setShipment] = useState(initialOrder.shipment || null);
  const [creatingShipment, setCreatingShipment] = useState(false);
  const [busy, setBusy] = useState(false);

  // Cancel / refund return a slim order (user is an id), so keep the populated customer.
  const applyUpdated = (updated) => {
    setOrder((prev) => ({ ...updated, user: prev.user }));
    onChanged?.();
  };

  const handleCancel = async () => {
    const paidOnline = paymentInfo.status === 'Completed' && paymentInfo.method === 'Razorpay';
    const confirmed = await ask({
      title: 'Cancel this order?',
      message: paidOnline
        ? `The courier shipment will be cancelled, the stock returned, and the customer refunded ${formatPrice(order.totalPrice || 0)} through Razorpay. This cannot be undone.`
        : 'The courier shipment (if any) will be cancelled and the stock returned. This cannot be undone.',
      confirmText: 'Yes, cancel order',
      cancelText: 'Keep order',
      variant: 'danger',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const { data } = await adminApi.put(`/orders/${order._id}/status`, { status: 'Cancelled' });
      applyUpdated(data.order);
      if (data.refund?.status === 'Failed') {
        notify.error('The order is cancelled, but the refund failed. Press "Retry refund".', 'Refund failed');
      } else {
        notify.success(data.refund?.status === 'Refunded' ? 'Order cancelled and refunded.' : 'Order cancelled.');
      }
    } catch (err) {
      notify.error(err.response?.data?.message || 'Failed to cancel order');
    } finally {
      setBusy(false);
    }
  };

  const handleRetryRefund = async () => {
    setBusy(true);
    try {
      const { data } = await adminApi.post(`/orders/${order._id}/refund`);
      applyUpdated(data.order);
      notify.success('Refund issued.');
    } catch (err) {
      notify.error(err.response?.data?.refund?.message || err.response?.data?.message || 'Refund failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateShipment = async () => {
    setCreatingShipment(true);
    try {
      const { data } = await adminApi.post(`/shipping/orders/${order._id}/create-shipment/`);
      setShipment({
        awbCode: data.shipment.awbCode,
        courierName: data.shipment.courierName,
        trackingUrl: data.shipment.trackingUrl,
        shippingStatus: data.shipment.shippingStatus,
      });
      notify.success('Shipment created.');
    } catch (err) {
      notify.error(err.response?.data?.message || 'Failed to create shipment');
    } finally {
      setCreatingShipment(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      {dialog}
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-slate-100 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Order #{order._id.slice(-8)}</h2>
            <p className="text-xs text-slate-500">{formatISTDateTime(order.createdAt)}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full text-slate-500"><FiX /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Status Badges */}
          <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase mb-1">Payment Status</p>
              <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full ${
                isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
              }`}>
                {isPaid ? <FiCheckCircle size={12} /> : <FiInfo size={12} />}
                {paymentInfo.status || 'Pending'}
              </span>
              {paymentInfo.razorpayPaymentId && (
                <p className="text-[11px] text-slate-500 font-mono mt-1">Txn: {paymentInfo.razorpayPaymentId}</p>
              )}
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase mb-1">Fulfilment Status</p>
              <span className={`inline-block text-xs font-bold rounded-full px-2.5 py-0.5 ${STATUS_COLORS[order.orderStatus] || 'bg-slate-100 text-slate-800'}`}>
                {order.orderStatus}
              </span>
            </div>
          </div>

          {order.returnRequest && <ReturnPanel orderId={order._id} onOrderUpdated={applyUpdated} />}

          {/* Cancel / refund */}
          {(CANCELLABLE.includes(order.orderStatus) || order.orderStatus === 'Cancelled') && (
            <div className="bg-slate-50 p-4 rounded-xl text-sm space-y-2">
              <p className="text-xs font-semibold text-slate-500 uppercase">Cancellation &amp; Refund</p>
              {CANCELLABLE.includes(order.orderStatus) && (
                <button
                  onClick={handleCancel}
                  disabled={busy}
                  className="py-2 px-4 text-sm font-bold rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                >
                  {busy ? 'Working...' : 'Cancel order'}
                </button>
              )}
              {order.orderStatus === 'Cancelled' && paymentInfo.refundStatus === 'Refunded' && (
                <p className="text-emerald-700">
                  Refunded {formatPrice(paymentInfo.refundAmount || order.totalPrice || 0)}
                  {paymentInfo.refundId ? ` (Razorpay ${paymentInfo.refundId})` : ''}
                </p>
              )}
              {order.orderStatus === 'Cancelled' && paymentInfo.refundStatus === 'Failed' && (
                <div className="space-y-2">
                  <p className="text-rose-700">Refund failed: {paymentInfo.refundError || 'gateway error'}</p>
                  <button
                    onClick={handleRetryRefund}
                    disabled={busy}
                    className="btn-primary py-2 px-4 text-sm font-bold disabled:opacity-60"
                  >
                    {busy ? 'Working...' : 'Retry refund'}
                  </button>
                </div>
              )}
              {order.orderStatus === 'Cancelled' && !paymentInfo.refundStatus && (
                <p className="text-slate-500">
                  {paymentInfo.status === 'Completed' ? 'Refund pending.' : 'No payment to refund.'}
                </p>
              )}
            </div>
          )}

          {/* Shipment (Shiprocket) */}
          <div className="bg-slate-50 p-4 rounded-xl text-sm">
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Shipment</p>
            {shipment?.awbCode ? (
              <div className="space-y-1">
                <p className="text-slate-700">Courier: <span className="font-semibold">{shipment.courierName || '—'}</span></p>
                <p className="text-slate-700">AWB: <span className="font-mono font-semibold">{shipment.awbCode}</span></p>
                {shipment.shippingStatus && <p className="text-slate-700">Status: {shipment.shippingStatus}</p>}
                {shipment.trackingUrl && (
                  <a href={shipment.trackingUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                    Open tracking page
                  </a>
                )}
              </div>
            ) : SHIPPABLE.includes(order.orderStatus) ? (
              <button
                onClick={handleCreateShipment}
                disabled={creatingShipment}
                className="btn-primary py-2 px-4 text-sm font-bold disabled:opacity-60"
              >
                {creatingShipment ? 'Creating shipment...' : 'Create shipment (Shiprocket)'}
              </button>
            ) : (
              <p className="text-slate-500">No shipment. Orders can be shipped once they are placed and paid.</p>
            )}
          </div>

          {/* Customer & shipping */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="bg-slate-50 rounded-lg p-4">
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Customer</p>
              <p className="font-medium text-slate-900">{order.user?.name || order.shippingAddress?.name}</p>
              <p className="text-slate-600">{order.user?.email || order.shippingAddress?.email}</p>
              <p className="text-slate-600">{order.shippingAddress?.phone}</p>
            </div>
            <div className="bg-slate-50 rounded-lg p-4">
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Shipping Address</p>
              <p className="text-slate-700">{order.shippingAddress?.addressLine1}</p>
              {order.shippingAddress?.addressLine2 && <p className="text-slate-700">{order.shippingAddress.addressLine2}</p>}
              <p className="text-slate-700">{order.shippingAddress?.city}, {order.shippingAddress?.state} {order.shippingAddress?.postalCode}</p>
            </div>
          </div>

          {/* Items */}
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Items</p>
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg">
              {(order.orderItems || []).map((it, idx) => (
                <div key={idx} className="flex items-center gap-3 p-3">
                  <div className="w-12 h-12 bg-slate-50 rounded border border-slate-100 p-1 shrink-0">
                    <img src={it.image} alt={it.name} className="w-full h-full object-contain" onError={(e) => { e.target.style.visibility = 'hidden'; }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{it.name}</p>
                    <p className="text-xs text-slate-500">Qty: {it.quantity} × {formatPrice(it.price)}</p>
                  </div>
                  <p className="text-sm font-bold text-slate-900">{formatPrice(it.price * it.quantity)}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Totals */}
          <div className="text-sm space-y-1 max-w-xs ml-auto">
            <div className="flex justify-between text-slate-600"><span>Items</span><span>{formatPrice(order.itemsPrice)}</span></div>
            <div className="flex justify-between text-slate-600"><span>Tax</span><span>{formatPrice(order.taxPrice)}</span></div>
            <div className="flex justify-between text-slate-600"><span>Shipping</span><span>{order.shippingPrice ? formatPrice(order.shippingPrice) : 'Free'}</span></div>
            <div className="flex justify-between font-bold text-slate-900 text-base pt-1 border-t border-slate-100">
              <span>{isPaid ? 'Total Paid' : 'Amount Due'}</span>
              <span className={isPaid ? 'text-slate-900' : 'text-rose-600'}>{formatPrice(order.totalPrice)}</span>
            </div>
          </div>

          {/* Status history */}
          {order.statusHistory?.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Status History</p>
              <div className="space-y-2">
                {order.statusHistory.map((h, i) => (
                  <div key={i} className="flex items-center gap-3 text-sm">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${STATUS_COLORS[h.status] || 'bg-slate-100 text-slate-800'}`}>{h.status}</span>
                    <span className="text-slate-500">{formatISTDateTime(h.date)}</span>
                    {h.description && <span className="text-slate-400 text-xs">— {h.description}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const AdminOrders = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [viewing, setViewing] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  // notify is a new object on every render; read it through a ref so the list does not reload.
  const notify = useNotification();
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  });

  useEffect(() => {
    let ignore = false;
    const params = new URLSearchParams({ page: String(page), limit: '15' });
    if (statusFilter === 'RETURNS_OPEN') params.set('returns', 'open');
    else if (statusFilter) params.set('status', statusFilter);

    adminApi.get(`/orders?${params.toString()}`)
      .then(({ data }) => {
        if (!ignore) {
          setOrders(data.orders || []);
          setPages(data.pages || 1);
          setTotal(data.total || 0);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          notifyRef.current.error(err.response?.data?.message || 'Failed to load orders');
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [page, statusFilter, reloadKey]);

  return (
    <>
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <p className="text-sm text-slate-500">{total} order{total === 1 ? '' : 's'} total</p>
        <select
          value={statusFilter}
          onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue bg-white"
        >
          <option value="">All Fulfilment Statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          <option value="RETURNS_OPEN">Returns needing action</option>
        </select>
      </div>

      {loading ? (
        <PageSkeleton label="Loading orders table">
          <TableSkeleton rows={8} cols={7} />
        </PageSkeleton>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-100 p-12 text-center text-slate-500">No orders found.</div>
      ) : (
        <Reveal className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[850px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
                  <th className="p-4 font-semibold">Order ID</th>
                  <th className="p-4 font-semibold">Customer</th>
                  <th className="p-4 font-semibold">Date</th>
                  <th className="p-4 font-semibold">Total</th>
                  <th className="p-4 font-semibold">Payment Status</th>
                  <th className="p-4 font-semibold">Fulfilment Status</th>
                  <th className="p-4 font-semibold text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => {
                  const paymentInfo = order.paymentInfo || {};
                  const isPaid = paymentInfo.status === 'Completed';

                  return (
                    <tr key={order._id} className="hover:bg-slate-50">
                      <td className="p-4 text-sm font-mono text-slate-600 whitespace-nowrap">{order._id.slice(-8)}</td>
                      <td className="p-4 text-sm whitespace-nowrap">
                        <p className="font-medium text-slate-900">{order.user?.name || order.shippingAddress?.name || 'Guest'}</p>
                        <p className="text-xs text-slate-400">{order.user?.email || order.shippingAddress?.email}</p>
                      </td>
                      <td className="p-4 text-sm text-slate-500 whitespace-nowrap">{formatISTDateTime(order.createdAt)}</td>
                      <td className="p-4 text-sm font-bold text-slate-900 whitespace-nowrap">{formatPrice(order.totalPrice)}</td>
                      <td className="p-4 whitespace-nowrap">
                        <span className={`inline-block text-xs font-bold rounded-full px-2.5 py-1 ${
                          isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {paymentInfo.status || 'Pending'}
                        </span>
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        <span className={`inline-block text-xs font-bold rounded-full px-2.5 py-1 ${STATUS_COLORS[order.orderStatus] || 'bg-slate-100 text-slate-800'}`}>
                          {order.orderStatus}
                        </span>
                        {order.returnRequest && ['Requested', 'Approved', 'Received'].includes(order.returnRequest.status) && (
                          <span className="ml-2 inline-block text-[10px] font-bold rounded-full px-2 py-0.5 bg-amber-100 text-amber-800 align-middle">
                            Return {order.returnRequest.status}
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-right">
                        <button onClick={() => setViewing(order)} className="p-2 text-slate-500 hover:text-brand-blue hover:bg-blue-50 rounded-lg" title="View details"><FiEye size={16} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Reveal>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg disabled:opacity-40 hover:bg-white">Prev</button>
          <span className="text-sm text-slate-500">Page {page} of {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg disabled:opacity-40 hover:bg-white">Next</button>
        </div>
      )}

      {viewing && <OrderDetailModal order={viewing} onClose={() => setViewing(null)} onChanged={() => setReloadKey((k) => k + 1)} />}
    </>
  );
};

export default AdminOrders;
