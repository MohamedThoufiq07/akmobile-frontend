import { useEffect, useState } from 'react';
import useLocalConfirm from '../../hooks/useLocalConfirm';
import { useNotification } from '../../context/useNotification';
import adminApi from '../../utils/adminApi';
import { formatPrice } from '../../utils/formatPrice';
import { formatISTDateTime } from '../../utils/dateFormatter';

const STATUS_STYLES = {
  Requested: 'bg-amber-100 text-amber-800',
  Approved: 'bg-blue-100 text-blue-800',
  Received: 'bg-violet-100 text-violet-800',
  Refunded: 'bg-emerald-100 text-emerald-800',
  Rejected: 'bg-rose-100 text-rose-800',
  Cancelled: 'bg-slate-200 text-slate-700',
};

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300';
const primaryBtn = 'btn-primary py-2 px-4 text-sm font-bold disabled:opacity-60';
const ghostBtn = 'py-2 px-4 text-sm font-bold rounded-lg border border-slate-300 text-slate-700 hover:bg-white disabled:opacity-60';

/**
 * Admin controls for a customer's return request:
 * approve / reject -> book pickup -> mark received (refunds online orders automatically)
 * -> for Cash on Delivery, record the manual UPI/bank refund.
 */
const ReturnPanel = ({ orderId, onOrderUpdated }) => {
  const notify = useNotification();
  const { ask, dialog } = useLocalConfirm();
  const [ret, setRet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [restock, setRestock] = useState(false);
  const [reference, setReference] = useState('');

  useEffect(() => {
    let ignore = false;
    adminApi
      .get(`/orders/${orderId}/return`)
      .then(({ data }) => {
        if (!ignore) setRet(data.return);
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [orderId]);

  const run = async (path, body, successMessage) => {
    setBusy(true);
    try {
      const { data } = await adminApi.post(`/orders/${orderId}/return/${path}`, body || {});
      setRet(data.return);
      onOrderUpdated?.(data.order);
      if (data.refund?.status === 'Failed') {
        notify.error('The item is marked as received, but the refund failed. Press "Retry refund".', 'Refund failed');
      } else {
        notify.success(successMessage);
      }
    } catch (err) {
      notify.error(err.response?.data?.message || 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  if (loading || !ret) return null;

  const d = ret.refundDetails || {};
  const isCod = ret.refundMethod === 'COD';

  return (
    <div className="bg-slate-50 p-4 rounded-xl text-sm space-y-3">
      {dialog}
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-500 uppercase">Return Request</p>
        <span className={`text-xs font-bold rounded-full px-2.5 py-0.5 ${STATUS_STYLES[ret.status] || 'bg-slate-100'}`}>
          {ret.status}
        </span>
      </div>

      <div className="space-y-1 text-slate-700">
        <p>Reason: <b>{ret.reasonLabel}</b></p>
        {ret.reasonNote && <p className="text-slate-600">&ldquo;{ret.reasonNote}&rdquo;</p>}
        <p className="text-xs text-slate-500">Requested {formatISTDateTime(ret.createdAt)}</p>
        <p>
          Refund: <b>{formatPrice(ret.refundAmount || 0)}</b>{' '}
          <span className="text-slate-500">({isCod ? 'Cash on Delivery: pay manually' : 'Razorpay: automatic'})</span>
        </p>
        {ret.adminNote && <p className="text-slate-600">Note: {ret.adminNote}</p>}
      </div>

      {isCod && (
        <div className="bg-white border border-slate-200 rounded-lg p-3 text-slate-700">
          <p className="text-xs font-semibold text-slate-500 uppercase mb-1">Customer payout details</p>
          {d.upiId ? (
            <p>UPI ID: <span className="font-mono font-semibold">{d.upiId}</span></p>
          ) : (
            <>
              <p>Name: <b>{d.accountName}</b></p>
              <p>Account: <span className="font-mono font-semibold">{d.accountNumber}</span></p>
              <p>IFSC: <span className="font-mono font-semibold">{d.ifsc}</span></p>
            </>
          )}
        </div>
      )}

      {ret.returnAwbCode && (
        <p className="text-slate-700">
          Return pickup: {ret.returnCourierName || 'Courier'} · AWB{' '}
          <span className="font-mono font-semibold">{ret.returnAwbCode}</span>{' '}
          {ret.returnTrackingUrl && (
            <a href={ret.returnTrackingUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
              Track
            </a>
          )}
        </p>
      )}

      {ret.status === 'Requested' && (
        <div className="space-y-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note to the customer (required to reject)"
            className={inputClass}
          />
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => run('approve', { note }, 'Return approved')} className={primaryBtn}>
              Approve return
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (!note.trim()) {
                  notify.error('Write the reason for rejecting in the note box.');
                  return;
                }
                run('reject', { note }, 'Return rejected');
              }}
              className={ghostBtn}
            >
              Reject
            </button>
          </div>
        </div>
      )}

      {ret.status === 'Approved' && (
        <div className="space-y-3">
          {!ret.returnAwbCode && (
            <div>
              <button disabled={busy} onClick={() => run('pickup', {}, 'Return pickup booked')} className={ghostBtn}>
                {busy ? 'Working...' : 'Book return pickup (Shiprocket)'}
              </button>
              <p className="text-xs text-slate-500 mt-1">
                Or arrange the pickup yourself and mark the item as received below when it arrives.
              </p>
            </div>
          )}
          <div className="border-t border-slate-200 pt-3 space-y-2">
            <label className="flex items-center gap-2 text-slate-700">
              <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
              Item is in good condition: add it back to stock
            </label>
            <button
              disabled={busy}
              onClick={async () => {
                const ok = await ask({
                  title: 'Mark item as received?',
                  message: isCod
                    ? 'The return will be closed as received. You will then pay the customer by UPI / bank transfer yourself.'
                    : `The customer will be refunded ${formatPrice(ret.refundAmount || 0)} through Razorpay right now. This cannot be undone.`,
                  confirmText: isCod ? 'Yes, item received' : 'Yes, received & refund',
                  cancelText: 'Not yet',
                  variant: 'warning',
                });
                if (ok) run('receive', { restock }, 'Item marked as received');
              }}
              className={primaryBtn}
            >
              {busy ? 'Working...' : isCod ? 'Mark item received' : 'Mark item received & refund'}
            </button>
          </div>
        </div>
      )}

      {ret.status === 'Received' && !isCod && (
        <div className="space-y-2">
          {ret.refundError && <p className="text-rose-700">Refund failed: {ret.refundError}</p>}
          <button disabled={busy} onClick={() => run('refund', {}, 'Refund issued')} className={primaryBtn}>
            {busy ? 'Working...' : 'Retry refund'}
          </button>
        </div>
      )}

      {ret.status === 'Received' && isCod && (
        <div className="space-y-2">
          <p className="text-slate-600">
            Send {formatPrice(ret.refundAmount || 0)} to the customer&apos;s UPI / bank account, then record the transfer reference.
          </p>
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="UPI / bank transfer reference (UTR)"
            className={inputClass}
          />
          <button
            disabled={busy}
            onClick={() => {
              if (!reference.trim()) {
                notify.error('Enter the transfer reference first.');
                return;
              }
              run('cod-refund', { reference }, 'Refund recorded');
            }}
            className={primaryBtn}
          >
            {busy ? 'Working...' : 'Mark refund paid'}
          </button>
        </div>
      )}

      {ret.status === 'Refunded' && (
        <p className="text-emerald-700">
          Refunded {formatPrice(ret.refundAmount || 0)}
          {ret.refundReference ? ` (ref ${ret.refundReference})` : ''}
          {ret.refundedAt ? ` · ${formatISTDateTime(ret.refundedAt)}` : ''}
        </p>
      )}
    </div>
  );
};

export default ReturnPanel;
