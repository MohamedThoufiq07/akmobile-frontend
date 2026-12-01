import { useState } from 'react';
import { FiRotateCcw, FiX } from 'react-icons/fi';
import useLocalConfirm from '../../hooks/useLocalConfirm';
import { useNotification } from '../../context/useNotification';
import api from '../../utils/api';
import { formatPrice } from '../../utils/formatPrice';
import { formatISTDateTime } from '../../utils/dateFormatter';

const RETURN_REASONS = [
  { value: 'Defective', label: 'Defective or not working' },
  { value: 'Damaged', label: 'Damaged in transit' },
  { value: 'WrongItem', label: 'Wrong item received' },
  { value: 'NotAsDescribed', label: 'Not as described' },
  { value: 'ChangedMind', label: 'Changed my mind' },
  { value: 'Other', label: 'Other' },
];

const PACK_STEPS = [
  'Pack the product in its original box with all accessories (charger, cable, earphones, manual).',
  'Keep the invoice / bill and any freebies that came with it.',
  'For mobiles, keep the IMEI sticker and seal intact on the box.',
  'Wrap it tightly so it does not get damaged on the way.',
  'Keep the parcel ready before the courier arrives. Do not hand over loose items.',
];

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-orange/40';

const ReturnRequestModal = ({ order, isCod, onClose, onDone }) => {
  const notify = useNotification();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [payoutMode, setPayoutMode] = useState('upi');
  const [upiId, setUpiId] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!reason) {
      notify.error('Please choose a reason for the return.');
      return;
    }
    const body = { reason, note: note.trim() };
    if (isCod) {
      body.refundDetails =
        payoutMode === 'upi'
          ? { upiId: upiId.trim() }
          : { accountName: accountName.trim(), accountNumber: accountNumber.trim(), ifsc: ifsc.trim() };
    }
    setSubmitting(true);
    try {
      await api.post(`/orders/${order._id}/return`, body);
      notify.success('We have received your return request. We will email you shortly.', 'Return requested');
      onDone();
    } catch (err) {
      notify.error(err.response?.data?.message || 'Could not submit the return request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4"
      >
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Return this order</h3>
            <p className="text-xs text-slate-500 mt-0.5">Order #{order._id.slice(-8)}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full text-slate-500" aria-label="Close">
            <FiX />
          </button>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Reason for return *</label>
          <select value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} required>
            <option value="">Select a reason</option>
            {RETURN_REASONS.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Tell us more (optional)</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className={inputClass} />
        </div>

        {isCod ? (
          <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-600">
              You paid cash on delivery, so we will send your refund of{' '}
              <b>{formatPrice(order.totalPrice || 0)}</b> to your UPI ID or bank account once we receive the item.
            </p>
            <div className="flex gap-2 text-xs font-semibold">
              {[['upi', 'UPI ID'], ['bank', 'Bank account']].map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPayoutMode(mode)}
                  className={`px-3 py-1.5 rounded-full border ${payoutMode === mode ? 'bg-brand-orange text-white border-brand-orange' : 'border-slate-300 text-slate-600'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {payoutMode === 'upi' ? (
              <input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="yourname@bank" className={inputClass} required />
            ) : (
              <div className="space-y-2">
                <input value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="Account holder name" className={inputClass} required />
                <input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="Account number" inputMode="numeric" className={inputClass} required />
                <input value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} placeholder="IFSC code (e.g. SBIN0001234)" maxLength={11} className={inputClass} required />
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3">
            Your refund of <b>{formatPrice(order.totalPrice || 0)}</b> will go back to your original payment method after we receive and check the item.
          </p>
        )}

        <button type="submit" disabled={submitting} className="w-full btn-primary py-2.5 text-sm font-bold disabled:opacity-60">
          {submitting ? 'Submitting...' : 'Submit return request'}
        </button>
      </form>
    </div>
  );
};

/** Return button / status card for the customer's order page. */
const ReturnSection = ({ order, onChanged }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const notify = useNotification();
  const { ask, dialog } = useLocalConfirm();
  const ret = order.returnRequest;
  const isCod = (order.paymentInfo?.method || 'Razorpay') !== 'Razorpay';
  const deadline = order.returnDeadline ? new Date(order.returnDeadline) : null;
  const canRequest = order.orderStatus === 'Delivered' && !ret && deadline && deadline > new Date();

  if (!canRequest && !ret) return null;

  const cancelRequest = async () => {
    const confirmed = await ask({
      title: 'Cancel your return request?',
      message: 'We will not collect the item and no refund will be made for this return.',
      confirmText: 'Yes, cancel request',
      cancelText: 'Keep request',
      variant: 'warning',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await api.post(`/orders/${order._id}/return/cancel`, {});
      notify.success('Your return request has been cancelled.', 'Return cancelled');
      onChanged();
    } catch (err) {
      notify.error(err.response?.data?.message || 'Could not cancel the return request.');
    } finally {
      setBusy(false);
    }
  };

  const messages = {
    Requested: 'Your return request is with our team. We will email you once it is reviewed.',
    Approved: ret?.returnAwbCode
      ? `Your return is approved. ${ret.returnCourierName || 'The courier'} will collect the parcel (tracking number ${ret.returnAwbCode}). Please pack the item with its accessories and original box.`
      : 'Your return is approved. We will arrange the pickup and email you. Please pack the item with its accessories and original box.',
    Rejected: `Your return request was not approved.${ret?.adminNote ? ` Reason: ${ret.adminNote}` : ''}`,
    Received:
      ret?.refundMethod === 'COD'
        ? `We received your item. Your refund of ${formatPrice(ret?.refundAmount || 0)} will be sent to your UPI / bank account within 2 working days.`
        : `We received your item. Your refund of ${formatPrice(ret?.refundAmount || 0)} is being processed.`,
    Refunded:
      ret?.refundMethod === 'COD'
        ? `Your refund of ${formatPrice(ret?.refundAmount || 0)} was sent to your UPI / bank account${ret?.refundReference ? ` (reference ${ret.refundReference})` : ''}.`
        : `Your refund of ${formatPrice(ret?.refundAmount || 0)} has been issued to your original payment method. It usually reaches your account in 5-7 working days.`,
    Cancelled: 'You cancelled this return request.',
  };

  const tone =
    ret?.status === 'Rejected'
      ? 'bg-rose-50 border-rose-200 text-rose-800'
      : ret?.status === 'Refunded'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
        : 'bg-sky-50 border-sky-200 text-sky-900';

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
      {dialog}
      <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
        <FiRotateCcw className="text-brand-orange" /> Return
      </h3>

      {ret ? (
        <div className={`rounded-xl border p-4 text-sm ${tone}`}>
          <p className="font-bold mb-1">
            {ret.status === 'Cancelled' ? 'Return cancelled' : `Return ${ret.status.toLowerCase()}`}
          </p>
          <p>{messages[ret.status]}</p>
          <p className="text-xs opacity-70 mt-2">
            Requested {formatISTDateTime(ret.createdAt)} · {ret.reasonLabel}
          </p>
          {(ret.status === 'Requested' || ret.status === 'Approved') && (
            <div className="mt-3 rounded-lg bg-white/70 border border-current/10 p-3">
              <p className="font-bold mb-1">How to pack your return</p>
              <ol className="list-decimal pl-5 space-y-0.5">
                {PACK_STEPS.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          )}
          {ret.status === 'Requested' && (
            <button
              onClick={cancelRequest}
              disabled={busy}
              className="mt-3 text-xs font-bold underline disabled:opacity-60"
            >
              {busy ? 'Cancelling...' : 'Cancel return request'}
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="text-sm text-slate-600">
            Not happy with your order? You can return it until{' '}
            <b>{deadline.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</b>.
          </p>
          <button
            onClick={() => setOpen(true)}
            className="mt-4 w-full py-2.5 text-sm font-bold rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50"
          >
            Return this order
          </button>
        </>
      )}

      {open && (
        <ReturnRequestModal
          order={order}
          isCod={isCod}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            onChanged();
          }}
        />
      )}
    </div>
  );
};

export default ReturnSection;
