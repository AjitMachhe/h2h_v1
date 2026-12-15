import React, { useState } from 'react';
import { Printer, X, FileText, Utensils } from 'lucide-react';

export interface ReceiptLineItem {
  item_name: string;
  variant_name?: string | null;
  addons?: { name: string; price: number }[];
  unit_price: number;
  quantity: number;
  total_price: number;
}

export interface PrintableOrderData {
  id: string;
  order_number: string;
  order_type: string;
  table_number?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  delivery_address?: string | null;
  subtotal: number;
  coupon_code?: string | null;
  coupon_discount: number;
  wallet_discount: number;
  delivery_fee: number;
  tax_amount: number;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  created_at: string;
  items: ReceiptLineItem[];
}

interface ThermalReceiptPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'kot' | 'bill';
  order: PrintableOrderData | null;
  brandName: string;
  outletName: string;
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  gstin?: string | null;
  fssaiNumber?: string | null;
}

function maskCustomerPhone(raw?: string | null): string {
  if (!raw) return 'Walk-in Guest';
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 6) return raw;
  return `+91 ${digits.slice(0, 2)}****${digits.slice(-4)}`;
}

export const ThermalReceiptPrintModal: React.FC<ThermalReceiptPrintModalProps> = ({
  isOpen,
  onClose,
  mode,
  order,
  brandName,
  outletName,
  address,
  city,
  phone,
  gstin,
  fssaiNumber,
}) => {
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');

  if (!isOpen || !order) return null;

  const handlePrint = () => {
    window.print();
  };

  const halfTax = Number((Number(order.tax_amount || 0) / 2).toFixed(2));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 print:static print:bg-white print:p-0">
      <div className="flex max-h-[92vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-2xl print:max-h-none print:w-auto print:shadow-none">
        {/* Modal Controls (Hidden when printing) */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 print:hidden">
          <div className="flex items-center gap-2">
            {mode === 'kot' ? (
              <Utensils className="h-4 w-4 text-orange-600" />
            ) : (
              <FileText className="h-4 w-4 text-orange-600" />
            )}
            <h3 className="text-sm font-bold text-slate-900">
              {mode === 'kot' ? 'Kitchen Order Ticket (KOT)' : 'Customer Tax Invoice / GST Bill'}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setPaperWidth('80mm')}
                className={`rounded-md px-2 py-1 ${
                  paperWidth === '80mm' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                80mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth('58mm')}
                className={`rounded-md px-2 py-1 ${
                  paperWidth === '58mm' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                58mm
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Thermal Receipt Paper Preview */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-5 print:overflow-visible print:bg-white print:p-0">
          <div
            className={`mx-auto bg-white p-4 font-mono text-slate-950 shadow-sm print:mx-0 print:p-1 print:shadow-none ${
              paperWidth === '58mm' ? 'w-[220px] text-[10px]' : 'w-[302px] text-xs'
            }`}
          >
            {/* Header */}
            <div className="border-b border-dashed border-slate-400 pb-2 text-center">
              {mode === 'kot' ? (
                <>
                  <div className="text-sm font-extrabold uppercase tracking-wider">
                    *** KITCHEN KOT ***
                  </div>
                  <div className="mt-0.5 font-bold">{outletName}</div>
                </>
              ) : (
                <>
                  <div className="text-sm font-extrabold uppercase">{brandName}</div>
                  <div className="font-semibold">{outletName}</div>
                  {address && <div className="mt-0.5 text-[10px]">{address}</div>}
                  {city && <div className="text-[10px]">{city}</div>}
                  {phone && <div className="text-[10px]">Ph: {phone}</div>}
                  {gstin && <div className="mt-0.5 font-bold">GSTIN: {gstin}</div>}
                  {fssaiNumber && <div className="text-[10px]">FSSAI: {fssaiNumber}</div>}
                </>
              )}
            </div>

            {/* Order Metadata */}
            <div className="space-y-0.5 border-b border-dashed border-slate-400 py-2">
              <div className="flex justify-between font-bold">
                <span>Order: {order.order_number}</span>
                <span className="uppercase">{order.order_type.replace('_', ' ')}</span>
              </div>
              {order.table_number && (
                <div className="text-sm font-extrabold">TABLE: #{order.table_number}</div>
              )}
              <div>
                Date: {new Date(order.created_at).toLocaleString('en-IN', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </div>
              {order.customer_name && <div>Cust: {order.customer_name}</div>}
              <div>Phone: {maskCustomerPhone(order.customer_phone)}</div>
              {mode === 'bill' && order.delivery_address && (
                <div className="pt-0.5 text-[10px]">Addr: {order.delivery_address}</div>
              )}
            </div>

            {/* Line Items */}
            <div className="border-b border-dashed border-slate-400 py-2">
              <div className="mb-1 flex justify-between border-b border-slate-300 pb-1 font-bold">
                <span className="flex-1">ITEM</span>
                <span className="w-8 text-center">QTY</span>
                {mode === 'bill' && <span className="w-14 text-right">AMT</span>}
              </div>

              <div className="space-y-1.5">
                {order.items.map((item, idx) => (
                  <div key={idx}>
                    <div className="flex items-start justify-between">
                      <span className="flex-1 font-bold">
                        {item.item_name}
                        {item.variant_name ? ` (${item.variant_name})` : ''}
                      </span>
                      <span className="w-8 text-center font-extrabold">x{item.quantity}</span>
                      {mode === 'bill' && (
                        <span className="w-14 text-right">
                          {Number(item.total_price).toFixed(0)}
                        </span>
                      )}
                    </div>
                    {item.addons && item.addons.length > 0 && (
                      <div className="pl-2 text-[10px] text-slate-600">
                        + {item.addons.map((a) => a.name).join(', ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Totals (Bill Mode Only) */}
            {mode === 'bill' ? (
              <div className="space-y-1 border-b border-dashed border-slate-400 py-2">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>₹{Number(order.subtotal).toFixed(2)}</span>
                </div>
                {Number(order.coupon_discount) > 0 && (
                  <div className="flex justify-between">
                    <span>Promo ({order.coupon_code})</span>
                    <span>-₹{Number(order.coupon_discount).toFixed(2)}</span>
                  </div>
                )}
                {Number(order.wallet_discount) > 0 && (
                  <div className="flex justify-between">
                    <span>Wallet Redeemed</span>
                    <span>-₹{Number(order.wallet_discount).toFixed(2)}</span>
                  </div>
                )}
                {Number(order.delivery_fee) > 0 && (
                  <div className="flex justify-between">
                    <span>Delivery Fee</span>
                    <span>₹{Number(order.delivery_fee).toFixed(2)}</span>
                  </div>
                )}
                {Number(order.tax_amount) > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span>CGST (2.5%)</span>
                      <span>₹{halfTax.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>SGST (2.5%)</span>
                      <span>₹{halfTax.toFixed(2)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between border-t border-slate-400 pt-1 text-sm font-extrabold">
                  <span>GRAND TOTAL</span>
                  <span>₹{Number(order.total_amount).toFixed(2)}</span>
                </div>
                <div className="pt-1 text-[10px] uppercase">
                  Payment: {order.payment_method} ({order.payment_status})
                </div>
              </div>
            ) : (
              <div className="py-2 text-center font-bold">
                Total Items: {order.items.reduce((s, i) => s + Number(i.quantity), 0)}
              </div>
            )}

            {/* Footer */}
            <div className="pt-2 text-center text-[10px]">
              {mode === 'bill' ? (
                <>
                  <div>Thank you for dining with {brandName}!</div>
                  <div className="mt-0.5 text-slate-500">Powered by MenuOrbit POS</div>
                </>
              ) : (
                <div>--- END OF KOT ---</div>
              )}
            </div>
          </div>
        </div>

        {/* Print CTA (Hidden when printing) */}
        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3.5 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2 text-xs font-bold text-white hover:bg-orange-700"
          >
            <Printer className="h-4 w-4" />
            Print {paperWidth} {mode === 'kot' ? 'KOT' : 'GST Bill'}
          </button>
        </div>
      </div>
    </div>
  );
};