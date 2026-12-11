import React, { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Eye, PackagePlus, Plus, Search, X, XCircle } from 'lucide-react';
import {
  markBillPaid,
  receivePurchaseOrder,
  recordExpense,
  saveVendor,
  updatePurchaseOrderStatus,
} from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { PurchaseOrder } from '../types/accounting.ts';
import type { ViewableDoc } from '../components/DocumentViewerModal.tsx';
import { PurchaseOrderModal } from '../components/PurchaseOrderModal.tsx';
import { formatFxRate, formatShortDate, formatUsd, formatZig, todayIso } from '../utils/currency.ts';

export type PurchasesSubTab = 'expenses' | 'purchase_orders' | 'vendors';

interface PurchasesViewProps {
  initialSubTab?: PurchasesSubTab;
  initialSearch?: string;
  onPreviewDocument?: (doc: ViewableDoc) => void;
}

export function PurchasesView({
  initialSubTab,
  initialSearch,
  onPreviewDocument,
}: PurchasesViewProps = {}) {
  const { data, mutate } = useBooks();
  const [subTab, setSubTab] = useState<PurchasesSubTab>(initialSubTab ?? 'expenses');
  const [search, setSearch] = useState(initialSearch ?? '');
  const [showExpModal, setShowExpModal] = useState(false);
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [poModal, setPoModal] = useState<PurchaseOrder | null | 'NEW'>(null);
  const [receivingPo, setReceivingPo] = useState<PurchaseOrder | null>(null);
  const [receivePayAcc, setReceivePayAcc] = useState('acc_ap');
  const [receiveDate, setReceiveDate] = useState(todayIso());
  const [feedback, setFeedback] = useState<string | null>(null);

  React.useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  React.useEffect(() => {
    if (initialSearch !== undefined) setSearch(initialSearch);
  }, [initialSearch]);

  const [expForm, setExpForm] = useState({
    vendorId: '',
    expenseDate: todayIso(),
    categoryAccountId: 'acc_fuel',
    paymentAccountId: 'acc_cash_usd',
    currencyCode: 'USD' as 'USD' | 'ZIG',
    fxRateStr: '33',
    amountStr: '',
    reference: '',
    description: '',
  });

  const [vendForm, setVendForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    notes: '',
  });
  const [err, setErr] = useState<string | null>(null);

  const expenses = data?.expenses ?? [];
  const purchaseOrders = data?.purchaseOrders ?? [];
  const vendors = data?.vendors ?? [];
  const q = search.trim().toLowerCase();

  const filteredExpenses = useMemo(() => {
    if (!q) return expenses;
    return expenses.filter(
      (ex) =>
        ex.description.toLowerCase().includes(q) ||
        ex.reference.toLowerCase().includes(q) ||
        (ex.vendorName ?? '').toLowerCase().includes(q) ||
        (ex.categoryAccountName ?? '').toLowerCase().includes(q) ||
        ex.status.toLowerCase().includes(q)
    );
  }, [expenses, q]);

  const filteredPos = useMemo(() => {
    if (!q) return purchaseOrders;
    return purchaseOrders.filter(
      (po) =>
        po.poNumber.toLowerCase().includes(q) ||
        (po.vendorName ?? '').toLowerCase().includes(q) ||
        po.status.toLowerCase().includes(q) ||
        po.notes.toLowerCase().includes(q)
    );
  }, [purchaseOrders, q]);

  const filteredVendors = useMemo(() => {
    if (!q) return vendors;
    return vendors.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.email.toLowerCase().includes(q) ||
        v.phone.toLowerCase().includes(q)
    );
  }, [vendors, q]);

  if (!data) return null;
  const { accounts, settings } = data;

  const expenseCategories = accounts.filter(
    (a) => a.type === 'EXPENSE' || a.type === 'COGS' || a.id === 'acc_inventory'
  );

  const openNewExpense = () => {
    setExpForm({
      vendorId: vendors[0]?.id ?? '',
      expenseDate: todayIso(),
      categoryAccountId: expenseCategories[0]?.id ?? 'acc_fuel',
      paymentAccountId: 'acc_cash_usd',
      currencyCode: 'USD',
      fxRateStr: formatFxRate(settings.defaultFxRateMicros),
      amountStr: '',
      reference: '',
      description: '',
    });
    setErr(null);
    setShowExpModal(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const amountCents = Math.round((Number.parseFloat(expForm.amountStr) || 0) * 100);
    const fxRateMicros = Math.round(
      (Number.parseFloat(expForm.fxRateStr) || 33) * 1_000_000
    );
    if (amountCents <= 0) {
      setErr('Enter a positive expense amount.');
      return;
    }
    try {
      await mutate((db) =>
        recordExpense(db, {
          vendorId: expForm.vendorId || null,
          expenseDate: expForm.expenseDate,
          categoryAccountId: expForm.categoryAccountId,
          paymentAccountId: expForm.paymentAccountId,
          currencyCode: expForm.currencyCode,
          fxRateMicros,
          amountCents,
          reference: expForm.reference,
          description: expForm.description,
        })
      );
      setShowExpModal(false);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to save expense');
    }
  };

  const handlePayBill = async (expId: string, payAccId: string) => {
    await mutate((db) => markBillPaid(db, expId, payAccId, todayIso()));
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendForm.name.trim()) return;
    await mutate((db) => saveVendor(db, vendForm));
    setVendForm({ name: '', email: '', phone: '', address: '', notes: '' });
    setShowVendorModal(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Purchases &amp; Expenses
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Operating expenses, supplier bills, and Accounts Payable tracking
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowVendorModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Vendor
          </button>
          <button
            type="button"
            onClick={() => setPoModal('NEW')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
          >
            <PackagePlus className="w-3.5 h-3.5" />
            New Purchase Order
          </button>
          <button
            type="button"
            onClick={openNewExpense}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Expense / Bill
          </button>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 bg-[#EEF5E7] border border-[#436B1E]/30 rounded-lg text-xs text-[#355616] flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="font-medium hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('expenses')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              subTab === 'expenses' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Expenses &amp; Bills ({expenses.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('purchase_orders')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              subTab === 'purchase_orders' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Purchase Orders ({purchaseOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('vendors')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              subTab === 'vendors' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Vendors ({vendors.length})
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search expenses, vendors, ref..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-md bg-white w-60"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear purchases search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {subTab === 'expenses' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">Date</th>
                  <th className="py-2.5 px-4 text-left font-medium">Description &amp; Vendor</th>
                  <th className="py-2.5 px-4 text-left font-medium">Category</th>
                  <th className="py-2.5 px-4 text-left font-medium">Payment Account</th>
                  <th className="py-2.5 px-4 text-right font-medium">Amount (USD / ZiG)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredExpenses.map((ex) => (
                  <tr
                    key={ex.id}
                    className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                  >
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {formatShortDate(ex.expenseDate)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{ex.description}</div>
                      <div className="text-[11px] text-slate-500">
                        {ex.vendorName}
                        {ex.reference ? ` · Ref ${ex.reference}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{ex.categoryAccountName}</td>
                    <td className="py-3 px-4 text-slate-700">{ex.paymentAccountName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div className="font-medium text-slate-900">
                        {formatUsd(ex.amountUsdCents)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatZig(ex.amountZigCents)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {ex.status === 'PAID' ? (
                        <span className="inline-flex items-center gap-1 text-[#16A34A] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          PAID
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <span className="text-amber-600 font-medium">UNPAID</span>
                          <button
                            type="button"
                            onClick={() => handlePayBill(ex.id, 'acc_cash_usd')}
                            className="px-2 py-1 text-[11px] font-medium text-[#436B1E] bg-[#EEF5E7] rounded"
                          >
                            Pay USD
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePayBill(ex.id, 'acc_bank_zig')}
                            className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 rounded"
                          >
                            Pay ZiG
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'purchase_orders' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredPos.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-xs text-slate-600 font-medium">
                No purchase orders created yet.
              </p>
              <p className="text-xs text-slate-400">
                Issue a Purchase Order to a supplier, then receive stock into inventory with automatic Weighted Average Cost &amp; GL posting.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-medium">PO #</th>
                    <th className="py-2.5 px-4 text-left font-medium">Supplier</th>
                    <th className="py-2.5 px-4 text-left font-medium">Dates</th>
                    <th className="py-2.5 px-4 text-left font-medium">Status</th>
                    <th className="py-2.5 px-4 text-right font-medium">Total (USD / ZiG)</th>
                    <th className="py-2.5 px-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPos.map((po) => (
                    <tr
                      key={po.id}
                      className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#C62828]">
                        {po.poNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{po.vendorName}</div>
                        <div className="text-[11px] text-slate-400">
                          {po.lines.length} line{po.lines.length === 1 ? '' : 's'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        <div>Ordered {formatShortDate(po.orderDate)}</div>
                        <div className="text-[11px] text-slate-400">
                          {po.receivedDate
                            ? `Received ${formatShortDate(po.receivedDate)}`
                            : `Expected ${formatShortDate(po.expectedDate)}`}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium">
                        <span
                          className={
                            po.status === 'RECEIVED'
                              ? 'text-[#16A34A]'
                              : po.status === 'CANCELLED'
                                ? 'text-slate-400 line-through'
                                : po.status === 'SENT'
                                  ? 'text-blue-700'
                                  : 'text-slate-700'
                          }
                        >
                          {po.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-medium text-slate-900">
                          {formatUsd(po.totalUsdCents)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatZig(po.totalZigCents)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {onPreviewDocument && (
                            <button
                              type="button"
                              onClick={() => onPreviewDocument({ type: 'PURCHASE_ORDER', doc: po })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                            >
                              <Eye className="w-3 h-3" />
                              PDF
                            </button>
                          )}
                          {(po.status === 'DRAFT' || po.status === 'SENT') && (
                            <>
                              <button
                                type="button"
                                onClick={() => setPoModal(po)}
                                className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReceivingPo(po);
                                  setReceivePayAcc('acc_ap');
                                  setReceiveDate(todayIso());
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded"
                              >
                                <ClipboardCheck className="w-3 h-3" />
                                Receive Stock
                              </button>
                              <button
                                type="button"
                                title="Cancel PO"
                                onClick={() =>
                                  mutate((db) => updatePurchaseOrderStatus(db, po.id, 'CANCELLED'))
                                }
                                className="p-1 text-slate-400 hover:text-red-600"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'vendors' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">Vendor</th>
                  <th className="py-2.5 px-4 text-left font-medium">Contact</th>
                  <th className="py-2.5 px-4 text-right font-medium">Total Spend (USD)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Payable (USD)</th>
                </tr>
              </thead>
              <tbody>
                {filteredVendors.map((v) => (
                  <tr key={v.id} className="border-b border-slate-100 last:border-none">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{v.name}</div>
                      <div className="text-[11px] text-slate-500">{v.address}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>{v.email || '—'}</div>
                      <div className="text-[11px] text-slate-400">{v.phone}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {formatUsd(v.totalSpentUsdCents ?? 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatUsd(v.unpaidUsdCents ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Record Expense Modal */}
      {showExpModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Record Expense or Vendor Bill
              </h3>
              <button
                type="button"
                onClick={() => setShowExpModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="p-5 space-y-3.5 text-xs">
              {err && (
                <div className="p-2.5 text-red-700 bg-red-50 border border-red-200 rounded-md">
                  {err}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={expForm.expenseDate}
                    onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Vendor</label>
                  <select
                    value={expForm.vendorId}
                    onChange={(e) => setExpForm({ ...expForm, vendorId: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Direct Purchase (No Vendor)</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Expense Category
                </label>
                <select
                  value={expForm.categoryAccountId}
                  onChange={(e) =>
                    setExpForm({ ...expForm, categoryAccountId: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {expenseCategories.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.code} · {acc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Paid From / Accounts Payable
                </label>
                <select
                  value={expForm.paymentAccountId}
                  onChange={(e) =>
                    setExpForm({
                      ...expForm,
                      paymentAccountId: e.target.value,
                      currencyCode: e.target.value === 'acc_bank_zig' ? 'ZIG' : 'USD',
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="acc_cash_usd">1000 · Cash on Hand (USD)</option>
                  <option value="acc_bank_zig">1010 · TN Cybertech Bank (ZiG)</option>
                  <option value="acc_ap">2000 · Unpaid Bill (Accounts Payable)</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Currency</label>
                  <select
                    value={expForm.currencyCode}
                    onChange={(e) =>
                      setExpForm({
                        ...expForm,
                        currencyCode: e.target.value as 'USD' | 'ZIG',
                      })
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="USD">USD</option>
                    <option value="ZIG">ZiG</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={expForm.amountStr}
                    onChange={(e) => setExpForm({ ...expForm, amountStr: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">1 USD = ZiG</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={expForm.fxRateStr}
                    onChange={(e) => setExpForm({ ...expForm, fxRateStr: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <input
                  required
                  value={expForm.description}
                  onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                  placeholder="e.g. Monthly office electricity or fuel"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Reference #</label>
                <input
                  value={expForm.reference}
                  onChange={(e) => setExpForm({ ...expForm, reference: e.target.value })}
                  placeholder="Receipt or supplier bill #"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowExpModal(false)}
                  className="px-3.5 py-2 bg-slate-100 text-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#436B1E] text-white font-medium rounded-md"
                >
                  Post Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Vendor Modal */}
      {showVendorModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 shadow-xl">
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
              Add Vendor
            </h3>
            <form onSubmit={handleSaveVendor} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Vendor Name</label>
                <input
                  required
                  value={vendForm.name}
                  onChange={(e) => setVendForm({ ...vendForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={vendForm.email}
                  onChange={(e) => setVendForm({ ...vendForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone</label>
                <input
                  value={vendForm.phone}
                  onChange={(e) => setVendForm({ ...vendForm, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowVendorModal(false)}
                  className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#436B1E] text-white font-medium rounded-md"
                >
                  Save Vendor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receive Stock Modal */}
      {receivingPo && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Receive Stock · {receivingPo.poNumber}
              </h3>
              <button
                type="button"
                onClick={() => setReceivingPo(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await mutate((db) =>
                  receivePurchaseOrder(db, {
                    poId: receivingPo.id,
                    receiveDate,
                    paymentAccountId: receivePayAcc,
                    fxRateMicros: settings.defaultFxRateMicros,
                  })
                );
                setFeedback(
                  `${receivingPo.poNumber} received: Inventory updated at Weighted Average Cost & posted to General Ledger.`
                );
                setReceivingPo(null);
              }}
              className="p-5 space-y-3.5 text-xs"
            >
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                <div className="font-medium text-slate-900">{receivingPo.vendorName}</div>
                <div className="text-slate-600">
                  {receivingPo.lines.length} line item(s) totaling{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {formatUsd(receivingPo.totalUsdCents)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Receive Date</label>
                <input
                  type="date"
                  required
                  value={receiveDate}
                  onChange={(e) => setReceiveDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Settlement / Payable Account
                </label>
                <select
                  value={receivePayAcc}
                  onChange={(e) => setReceivePayAcc(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="acc_ap">2000 · Supplier Credit (Unpaid AP Bill)</option>
                  <option value="acc_cash_usd">1000 · Cash on Hand (USD Paid)</option>
                  <option value="acc_bank_zig">1010 · TN Cybertech Bank (ZiG Paid)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReceivingPo(null)}
                  className="px-3.5 py-2 bg-slate-100 text-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#436B1E] text-white font-medium rounded-md"
                >
                  Confirm Receive &amp; Post GL
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {poModal && (
        <PurchaseOrderModal
          editing={poModal === 'NEW' ? null : poModal}
          onClose={() => setPoModal(null)}
          onSaved={() => {
            setPoModal(null);
            setSubTab('purchase_orders');
            setFeedback('Purchase Order saved.');
          }}
        />
      )}
    </div>
  );
}
