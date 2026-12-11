import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Package,
  Receipt as ReceiptIcon,
  Search,
  ShoppingBag,
  Store,
  Users,
  X,
} from 'lucide-react';
import type {
  CreditNote,
  Customer,
  Estimate,
  Expense,
  Invoice,
  Item,
  Receipt,
  Vendor,
} from '../types/accounting.ts';
import type { SalesSubTab } from '../views/SalesView.tsx';
import { formatShortDate, formatUsd } from '../utils/currency.ts';

interface SearchResult {
  id: string;
  group:
    | 'Invoices'
    | 'Estimates'
    | 'Receipts'
    | 'Credit Notes'
    | 'Inventory'
    | 'Customers'
    | 'Purchases & Vendors';
  title: string;
  subtitle: string;
  badge?: string;
  badgeRed?: boolean;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface GlobalSearchBarProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  invoices: Invoice[];
  estimates: Estimate[];
  receipts: Receipt[];
  creditNotes: CreditNote[];
  items: Item[];
  customers: Customer[];
  expenses: Expense[];
  vendors: Vendor[];
  onOpenInvoice: (inv: Invoice) => void;
  onOpenEstimate: (est: Estimate) => void;
  onOpenReceipt: (rcpt: Receipt) => void;
  onOpenCreditNote: (cn: CreditNote) => void;
  onNavigateSales: (subTab: SalesSubTab, searchQuery?: string) => void;
  onNavigateInventory: (searchQuery?: string) => void;
  onNavigatePurchases: (subTab: 'expenses' | 'vendors', searchQuery?: string) => void;
}

export function GlobalSearchBar({
  inputRef: externalRef,
  invoices,
  estimates,
  receipts,
  creditNotes,
  items,
  customers,
  expenses,
  vendors,
  onOpenInvoice,
  onOpenEstimate,
  onOpenReceipt,
  onOpenCreditNote,
  onNavigateSales,
  onNavigateInventory,
  onNavigatePurchases,
}: GlobalSearchBarProps) {
  const internalRef = useRef<HTMLInputElement | null>(null);
  const inputRef = externalRef ?? internalRef;
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const index = useMemo<SearchResult[]>(() => {
    const results: SearchResult[] = [];

    for (const inv of invoices) {
      const lineText = inv.lines.map((l) => l.description).join(' ');
      results.push({
        id: `inv-${inv.id}`,
        group: 'Invoices',
        title: `Invoice #${inv.invoiceNumber} — ${inv.customerName ?? 'Customer'}`,
        subtitle: `${formatShortDate(inv.issueDate)} · ${inv.status} · ${formatUsd(inv.totalUsdCents)}`,
        badge: `#${inv.invoiceNumber}`,
        badgeRed: true,
        keywords: `invoice ${inv.invoiceNumber} #${inv.invoiceNumber} ${inv.customerName ?? ''} ${inv.customerEmail ?? ''} ${inv.status} ${inv.notes} ${lineText}`,
        icon: FileText,
        onSelect: () => {
          setOpen(false);
          onOpenInvoice(inv);
        },
      });
    }

    for (const est of estimates) {
      const lineText = est.lines.map((l) => l.description).join(' ');
      results.push({
        id: `est-${est.id}`,
        group: 'Estimates',
        title: `Estimate #${est.estimateNumber} — ${est.customerName ?? 'Customer'}`,
        subtitle: `${formatShortDate(est.issueDate)} · ${est.status} · ${formatUsd(est.totalUsdCents)}`,
        badge: `#${est.estimateNumber}`,
        badgeRed: true,
        keywords: `estimate quote quotation ${est.estimateNumber} #${est.estimateNumber} ${est.customerName ?? ''} ${est.status} ${est.notes} ${lineText}`,
        icon: FileText,
        onSelect: () => {
          setOpen(false);
          onOpenEstimate(est);
        },
      });
    }

    for (const rcpt of receipts) {
      const methodLabel =
        rcpt.paymentMethod === 'USD_CASH' ? 'USD Cash' : 'TN Cybertech Bank ZiG';
      results.push({
        id: `rcpt-${rcpt.id}`,
        group: 'Receipts',
        title: `Receipt #${rcpt.receiptNumber} — ${rcpt.customerName ?? 'Customer'}`,
        subtitle: `For Invoice #${rcpt.invoiceNumber ?? '—'} · ${methodLabel} · ${formatUsd(rcpt.amountPaidUsdCents)}`,
        badge: `#${rcpt.receiptNumber}`,
        badgeRed: true,
        keywords: `receipt payment ${rcpt.receiptNumber} #${rcpt.receiptNumber} ${rcpt.invoiceNumber ?? ''} ${rcpt.customerName ?? ''} ${methodLabel}`,
        icon: ReceiptIcon,
        onSelect: () => {
          setOpen(false);
          onOpenReceipt(rcpt);
        },
      });
    }

    for (const cn of creditNotes) {
      results.push({
        id: `cn-${cn.id}`,
        group: 'Credit Notes',
        title: `Credit Note #${cn.creditNoteNumber} — ${cn.customerName ?? 'Customer'}`,
        subtitle: `Against Invoice #${cn.invoiceNumber ?? '—'} · ${formatUsd(cn.totalUsdCents)}`,
        badge: `#${cn.creditNoteNumber}`,
        badgeRed: true,
        keywords: `credit note return ${cn.creditNoteNumber} #${cn.creditNoteNumber} ${cn.invoiceNumber ?? ''} ${cn.customerName ?? ''} ${cn.reason}`,
        icon: FileText,
        onSelect: () => {
          setOpen(false);
          onOpenCreditNote(cn);
        },
      });
    }

    for (const it of items) {
      results.push({
        id: `item-${it.id}`,
        group: 'Inventory',
        title: `${it.name} (${it.sku})`,
        subtitle:
          it.itemType === 'PRODUCT'
            ? `Stock: ${it.stockQty} on hand · Sell ${formatUsd(it.unitPriceUsdCents)}`
            : `Service · Sell ${formatUsd(it.unitPriceUsdCents)}`,
        badge: it.sku,
        keywords: `inventory item product service sku ${it.sku} ${it.name} ${it.description} ${it.itemType}`,
        icon: Package,
        onSelect: () => {
          setOpen(false);
          onNavigateInventory(it.sku || it.name);
        },
      });
    }

    for (const c of customers) {
      results.push({
        id: `cust-${c.id}`,
        group: 'Customers',
        title: c.name,
        subtitle: `${c.email || c.phone || 'Customer'} · Outstanding ${formatUsd(c.outstandingUsdCents ?? 0)}`,
        keywords: `customer client ${c.name} ${c.email} ${c.phone} ${c.address}`,
        icon: Users,
        onSelect: () => {
          setOpen(false);
          onNavigateSales('customers', c.name);
        },
      });
    }

    for (const ex of expenses) {
      results.push({
        id: `exp-${ex.id}`,
        group: 'Purchases & Vendors',
        title: ex.description || 'Expense',
        subtitle: `${ex.vendorName ?? 'Direct'} · ${ex.categoryAccountName ?? ''} · ${formatUsd(ex.amountUsdCents)}`,
        badge: ex.status,
        keywords: `expense bill purchase ${ex.description} ${ex.reference} ${ex.vendorName ?? ''} ${ex.categoryAccountName ?? ''}`,
        icon: ShoppingBag,
        onSelect: () => {
          setOpen(false);
          onNavigatePurchases('expenses', ex.description || ex.reference);
        },
      });
    }

    for (const v of vendors) {
      results.push({
        id: `vend-${v.id}`,
        group: 'Purchases & Vendors',
        title: v.name,
        subtitle: `Vendor · Total spend ${formatUsd(v.totalSpentUsdCents ?? 0)}`,
        keywords: `vendor supplier ${v.name} ${v.email} ${v.phone}`,
        icon: Store,
        onSelect: () => {
          setOpen(false);
          onNavigatePurchases('vendors', v.name);
        },
      });
    }

    return results;
  }, [
    invoices,
    estimates,
    receipts,
    creditNotes,
    items,
    customers,
    expenses,
    vendors,
    onOpenInvoice,
    onOpenEstimate,
    onOpenReceipt,
    onOpenCreditNote,
    onNavigateInventory,
    onNavigateSales,
    onNavigatePurchases,
  ]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Show compact recent quick-jump items when focused with empty query
      return index.slice(0, 8);
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return index
      .filter((entry) => {
        const hay = `${entry.title} ${entry.subtitle} ${entry.keywords}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 18);
  }, [index, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      if (matches.length > 0) {
        setActiveIndex((i) => (i + 1) % matches.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (matches.length > 0) {
        setActiveIndex((i) => (i - 1 + matches.length) % matches.length);
      }
    } else if (e.key === 'Enter' && open) {
      const chosen = matches[activeIndex];
      if (chosen) {
        e.preventDefault();
        chosen.onSelect();
      }
    }
  };

  let lastGroup: string | null = null;

  return (
    <div ref={containerRef} className="relative flex-1 max-w-md">
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search invoices, estimates, receipts, inventory, clients..."
          aria-label="Global search"
          className="w-full pl-8 pr-14 py-1.5 text-xs bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 focus:border-[#436B1E] rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-2 p-0.5 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-2 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-white border border-slate-200 rounded">
            /
          </kbd>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="max-h-[380px] overflow-y-auto p-1.5">
            {matches.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                No matching invoices, estimates, receipts, inventory items, or clients for "{query}".
              </div>
            ) : (
              matches.map((res, idx) => {
                const Icon = res.icon;
                const showGroup = res.group !== lastGroup;
                lastGroup = res.group;
                const active = idx === activeIndex;

                return (
                  <React.Fragment key={res.id}>
                    {showGroup && (
                      <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {res.group}
                      </div>
                    )}
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={res.onSelect}
                      className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                        active ? 'bg-[#EEF5E7] text-[#355616]' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active ? 'text-[#436B1E]' : 'text-slate-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{res.title}</div>
                          <div className="text-[11px] text-slate-500 truncate">{res.subtitle}</div>
                        </div>
                      </div>
                      {res.badge && (
                        <span
                          className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                            res.badgeRed
                              ? 'text-[#C62828] bg-red-50'
                              : 'text-slate-600 bg-slate-100'
                          }`}
                        >
                          {res.badge}
                        </span>
                      )}
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </div>
          <div className="px-3 py-1.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[10px] text-slate-500">
            <span>Searches invoices, estimates, receipts, inventory &amp; clients</span>
            <span>Enter to open · Esc to close</span>
          </div>
        </div>
      )}
    </div>
  );
}
