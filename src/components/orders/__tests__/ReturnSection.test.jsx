import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../../utils/api', () => ({
  default: { post: vi.fn() },
}));
const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock('../../../context/useNotification', () => ({
  useNotification: () => notify,
  default: () => notify,
}));

import api from '../../../utils/api';
import ReturnSection from '../ReturnSection';

const future = () => new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
const past = () => new Date(Date.now() - 24 * 3600 * 1000).toISOString();

const baseOrder = (over = {}) => ({
  _id: '6b0827ab98ff8be7c2c16a26',
  orderStatus: 'Delivered',
  totalPrice: 2,
  paymentInfo: { method: 'Razorpay', status: 'Completed' },
  returnRequest: null,
  returnDeadline: future(),
  ...over,
});

describe('ReturnSection', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the return button for a delivered order inside the return window', () => {
    render(<ReturnSection order={baseOrder()} onChanged={() => {}} />);
    expect(screen.getByRole('button', { name: 'Return this order' })).toBeTruthy();
  });

  it('renders nothing when the window has ended or the order is not delivered', () => {
    const { container, rerender } = render(<ReturnSection order={baseOrder({ returnDeadline: past() })} onChanged={() => {}} />);
    expect(container.firstChild).toBeNull();
    rerender(<ReturnSection order={baseOrder({ orderStatus: 'Shipped', returnDeadline: null })} onChanged={() => {}} />);
    expect(container.firstChild).toBeNull();
  });

  it('requires a reason and posts an online-order return without payout details', async () => {
    api.post.mockResolvedValue({ data: { success: true } });
    const onChanged = vi.fn();
    render(<ReturnSection order={baseOrder()} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: 'Return this order' }));

    expect(screen.queryByPlaceholderText('yourname@bank')).toBeNull();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Defective' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit return request' }));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith('/orders/6b0827ab98ff8be7c2c16a26/return', { reason: 'Defective', note: '' });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('asks a Cash on Delivery customer for UPI details and sends them', async () => {
    api.post.mockResolvedValue({ data: { success: true } });
    const order = baseOrder({ paymentInfo: { method: 'COD', status: 'Pending' } });
    render(<ReturnSection order={order} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Return this order' }));

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ChangedMind' } });
    fireEvent.change(screen.getByPlaceholderText('yourname@bank'), { target: { value: 'ravi@okaxis' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit return request' }));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1]).toEqual({
      reason: 'ChangedMind',
      note: '',
      refundDetails: { upiId: 'ravi@okaxis' },
    });
  });

  it('shows the server error when the request is refused', async () => {
    api.post.mockRejectedValue({ response: { data: { message: 'The 7-day return window for this order has ended.' } } });
    render(<ReturnSection order={baseOrder()} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Return this order' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Defective' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit return request' }));
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('The 7-day return window for this order has ended.'));
  });

  it('shows status messages for an existing return', () => {
    const ret = (status, extra = {}) => ({
      _id: 'r1', status, reasonLabel: 'Defective or not working', refundMethod: 'Razorpay',
      refundAmount: 2, createdAt: new Date().toISOString(), ...extra,
    });
    const { rerender } = render(<ReturnSection order={baseOrder({ returnRequest: ret('Requested') })} onChanged={() => {}} />);
    expect(screen.getByText(/with our team/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel return request' })).toBeTruthy();

    rerender(<ReturnSection order={baseOrder({ returnRequest: ret('Approved', { returnAwbCode: 'RET777', returnCourierName: 'Delhivery' }) })} onChanged={() => {}} />);
    expect(screen.getByText(/RET777/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel return request' })).toBeNull();

    rerender(<ReturnSection order={baseOrder({ returnRequest: ret('Rejected', { adminNote: 'Used item' }) })} onChanged={() => {}} />);
    expect(screen.getByText(/Used item/)).toBeTruthy();

    rerender(<ReturnSection order={baseOrder({ returnRequest: ret('Refunded') })} onChanged={() => {}} />);
    expect(screen.getByText(/original payment method/i)).toBeTruthy();
  });

  it('asks in a dialog before cancelling a return, and sends nothing until confirmed', async () => {
    api.post.mockResolvedValue({ data: { success: true } });
    const onChanged = vi.fn();
    const requested = {
      _id: 'r1', status: 'Requested', reasonLabel: 'Defective or not working', refundMethod: 'Razorpay',
      refundAmount: 2, createdAt: new Date().toISOString(),
    };
    render(<ReturnSection order={baseOrder({ returnRequest: requested })} onChanged={onChanged} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel return request' }));
    expect(await screen.findByText('Cancel your return request?')).toBeTruthy();
    expect(api.post).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Keep request' }));
    await waitFor(() => expect(screen.queryByText('Cancel your return request?')).toBeNull());
    expect(api.post).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel return request' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, cancel request' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/orders/6b0827ab98ff8be7c2c16a26/return/cancel', {}));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(notify.success).toHaveBeenCalled();
  });
});
