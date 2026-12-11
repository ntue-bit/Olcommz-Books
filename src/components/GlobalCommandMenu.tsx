import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  FilePlus2,
  FileText,
  LayoutDashboard,
  Package,
  Receipt as ReceiptIcon,
  Search,
  Settings,
  ShoppingBag,
  Users,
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
import type { ReportTab } from '../views/ReportsView.tsx';
import type { SalesSubTab } from '../views/SalesView.tsx';
import type { PurchasesSubTab } from '../views/PurchasesView.tsx';
import { formatUsd } from '../utils/currency.ts';

export interface CommandItem {
  id: string;
  group: 'Quick Actions' | 'Reports' | 'Clients' | 'Documents' | 'Inventory' | 'Purchases' | 'Navigation';
  title: string;
  subtitle?: string;
  shortcut?: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

interface GlobalCommandMenuProps {
  open: boolean;
  onClose: () => void;
  customers: Customer[];
  invoices: Invoice[];
  estimates: Estimate[];
  receipts: Receipt[];
  creditNotes: CreditNote[];
  items: Item[];
  expenses: Expense[];
  vendors: Vendor[];
  onNewInvoice: () => void;
  onNewEstimate: () => void;
  onNavigateTab: (tab: 'dashboard' | 'sales' | 'purchases' | 'inventory' | 'accounting' | 'reports' | 'settings') => void;
  onNavigateSales: (subTab: SalesSubTab, searchQuery?: string) => void;
  onNavigateInventory: (searchQuery?: string) => void;
  onNavigatePurchases: (subTab: PurchasesSubTab, searchQuery?: string) => void;
  onNavigateAccounting: (subTab: 'ledger' | 'coa' | 'reconcile') => void;
  onNavigateReport: (reportTab: ReportTab) => void;
  onOpenInvoice: (inv: Invoice) => void;
  onOpenEstimate: (est: Estimate) => void;
  onOpenReceipt: (rcpt: Receipt) => void;
  onOpenCreditNote: (cn: CreditNote) => void;
}

export function GlobalCommandMenu({
  open,
  onClose,
  customers,
  invoices,
  estimates,
  receipts,
  creditNotes,
  items: itemsCatalog,
  expenses,
  vendors,
  onNewInvoice,
  onNewEstimate,
  onNavigateTab,
  onNavigateSales,
  onNavigateInventory,
  onNavigatePurchases,
  onNavigateAccounting,
  onNavigateReport,
  onOpenInvoice,
  onOpenEstimate,
  onOpenReceipt,
  onOpenCreditNote,
}: GlobalCommandMenuProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const allCommands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      {
        id: 'act-new-invoice',
        group: 'Quick Actions',
        title: 'Create New Invoice',
        subtitle: 'Open split-pane invoice builder & A4 preview',
        shortcut: 'N',
        keywords: 'new create invoice bill charge',
        icon: FilePlus2,
        run: () => {
          onClose();
          onNewInvoice();
        },
      },
      {
        id: 'act-new-estimate',
        group: 'Quick Actions',
        title: 'Create New Estimate',
        subtitle: 'Draft a dual-currency USD/ZiG quotation',
        keywords: 'new create estimate quote quotation',
        icon: FileText,
        run: () => {
          onClose();
          onNewEstimate();
        },
      },
      {
        id: 'act-purchases',
        group: 'Quick Actions',
        title: 'Record Expense or Vendor Bill',
        subtitle: 'Go to Purchases & Bills',
        keywords: 'new expense bill purchase vendor spend',
        icon: ShoppingBag,
        run: () => {
          onClose();
          onNavigateTab('purchases');
        },
      },
      {
        id: 'rep-pnl',
        group: 'Reports',
        title: 'Profit & Loss (Income Statement)',
        subtitle: 'Accrual & Cash basis revenue, COGS, and net profit',
        keywords: 'report profit loss income statement pnl p&l',
        icon: BarChart3,
        run: () => {
          onClose();
          onNavigateReport('pnl');
        },
      },
      {
        id: 'rep-balance',
        group: 'Reports',
        title: 'Balance Sheet',
        subtitle: 'Assets, Liabilities, and Equity verification',
        keywords: 'report balance sheet assets liabilities equity',
        icon: BarChart3,
        run: () => {
          onClose();
          onNavigateReport('balance');
        },
      },
      {
        id: 'rep-trial',
        group: 'Reports',
        title: 'Trial Balance',
        subtitle: 'All ledger accounts Debit vs. Credit parity',
        keywords: 'report trial balance debits credits',
        icon: BarChart3,
        run: () => {
          onClose();
          onNavigateReport('trial');
        },
      },
      {
        id: 'rep-cashflow',
        group: 'Reports',
        title: 'Cash Flow Summary',
        subtitle: 'USD Cash Drawer & TN Cybertech Bank ZiG movements',
        keywords: 'report cash flow bank inflows outflows',
        icon: BarChart3,
        run: () => {
          onClose();
          onNavigateReport('cashflow');
        },
      },
      {
        id: 'rep-aging',
        group: 'Reports',
        title: 'AR & AP Aging Report',
        subtitle: 'Overdue receivables by customer & unpaid vendor bills (30/60/90+ days)',
        keywords: 'report aging receivables payables ar ap overdue buckets statements',
        icon: BarChart3,
        run: () => {
          onClose();
          onNavigateReport('aging');
        },
      },
      {
        id: 'rep-statement',
        group: 'Reports',
        title: 'Customer Statements & Unpaid Invoices',
        subtitle: 'Aggregated unpaid invoices and balance due for any customer',
        keywords: 'report customer statement unpaid invoices balance due',
        icon: Users,
        run: () => {
          onClose();
          onNavigateReport('statement');
        },
      },
      {
        id: 'nav-dashboard',
        group: 'Navigation',
        title: 'Dashboard Overview',
        keywords: 'home dashboard overview kpis',
        icon: LayoutDashboard,
        run: () => {
          onClose();
          onNavigateTab('dashboard');
        },
      },
      {
        id: 'nav-invoices',
        group: 'Navigation',
        title: 'All Invoices',
        keywords: 'sales invoices list',
        icon: FileText,
        run: () => {
          onClose();
          onNavigateSales('invoices', '');
        },
      },
      {
        id: 'nav-estimates',
        group: 'Navigation',
        title: 'All Estimates',
        keywords: 'sales estimates quotes list',
        icon: FileText,
        run: () => {
          onClose();
          onNavigateSales('estimates', '');
        },
      },
      {
        id: 'nav-receipts',
        group: 'Navigation',
        title: 'Payment Receipts',
        keywords: 'sales receipts payments list',
        icon: ReceiptIcon,
        run: () => {
          onClose();
          onNavigateSales('receipts', '');
        },
      },
      {
        id: 'nav-credit-notes',
        group: 'Navigation',
        title: 'Credit Notes & Sales Returns',
        keywords: 'sales credit notes returns reversals',
        icon: FileText,
        run: () => {
          onClose();
          onNavigateSales('credit_notes', '');
        },
      },
      {
        id: 'nav-recurring',
        group: 'Navigation',
        title: 'Recurring Invoices & Contracts',
        subtitle: 'Manage scheduled SLA & retainer billing',
        keywords: 'sales recurring invoices contracts maintenance retainer schedule',
        icon: FileText,
        run: () => {
          onClose();
          onNavigateSales('recurring', '');
        },
      },
      {
        id: 'nav-po',
        group: 'Navigation',
        title: 'Purchase Orders & Stock Receiving',
        subtitle: 'Issue supplier orders and receive stock at WAC',
        keywords: 'purchase orders po supplier vendor stock receive restock',
        icon: ShoppingBag,
        run: () => {
          onClose();
          onNavigatePurchases('purchase_orders', '');
        },
      },
      {
        id: 'nav-inventory',
        group: 'Navigation',
        title: 'Inventory & Stock Catalog',
        keywords: 'inventory stock products skus cogs',
        icon: Package,
        run: () => {
          onClose();
          onNavigateTab('inventory');
        },
      },
      {
        id: 'nav-gl',
        group: 'Navigation',
        title: 'General Ledger & Journal Entries',
        keywords: 'accounting general ledger journal entries',
        icon: BookOpen,
        run: () => {
          onClose();
          onNavigateAccounting('ledger');
        },
      },
      {
        id: 'nav-coa',
        group: 'Navigation',
        title: 'Chart of Accounts',
        keywords: 'accounting chart accounts balances',
        icon: BookOpen,
        run: () => {
          onClose();
          onNavigateAccounting('coa');
        },
      },
      {
        id: 'nav-reconcile',
        group: 'Navigation',
        title: 'Bank Statement CSV Import & Reconciliation',
        subtitle: 'Match TN Cybertech ZiG or USD Cash bank statements to ledger',
        keywords: 'bank reconciliation csv import statement cybertech match',
        icon: BookOpen,
        run: () => {
          onClose();
          onNavigateAccounting('reconcile');
        },
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        title: 'Settings, FX Rate & SQLite Backup',
        keywords: 'settings backup sqlite exchange rate passcode',
        icon: Settings,
        run: () => {
          onClose();
          onNavigateTab('settings');
        },
      },
    ];

    for (const c of customers) {
      items.push({
        id: `client-${c.id}`,
        group: 'Clients',
        title: c.name,
        subtitle: `${c.email || 'No email'} · Outstanding ${formatUsd(c.outstandingUsdCents ?? 0)}`,
        keywords: `client customer ${c.name} ${c.email} ${c.phone}`,
        icon: Users,
        run: () => {
          onClose();
          onNavigateSales('customers', c.name);
        },
      });
    }

    for (const inv of invoices) {
      const lineText = inv.lines.map((l) => l.description).join(' ');
      items.push({
        id: `inv-${inv.id}`,
        group: 'Documents',
        title: `Invoice #${inv.invoiceNumber} — ${inv.customerName ?? ''}`,
        subtitle: `${inv.status} · ${formatUsd(inv.totalUsdCents)}`,
        keywords: `invoice #${inv.invoiceNumber} ${inv.invoiceNumber} ${inv.customerName ?? ''} ${inv.status} ${lineText}`,
        icon: FileText,
        run: () => {
          onClose();
          onOpenInvoice(inv);
        },
      });
    }

    for (const est of estimates) {
      const lineText = est.lines.map((l) => l.description).join(' ');
      items.push({
        id: `est-${est.id}`,
        group: 'Documents',
        title: `Estimate #${est.estimateNumber} — ${est.customerName ?? ''}`,
        subtitle: `${est.status} · ${formatUsd(est.totalUsdCents)}`,
        keywords: `estimate #${est.estimateNumber} ${est.estimateNumber} ${est.customerName ?? ''} ${est.status} ${lineText}`,
        icon: FileText,
        run: () => {
          onClose();
          onOpenEstimate(est);
        },
      });
    }

    for (const rcpt of receipts) {
      const methodLabel = rcpt.paymentMethod === 'USD_CASH' ? 'USD Cash' : 'ZiG Bank';
      items.push({
        id: `rcpt-${rcpt.id}`,
        group: 'Documents',
        title: `Receipt #${rcpt.receiptNumber} — ${rcpt.customerName ?? ''}`,
        subtitle: `Invoice #${rcpt.invoiceNumber ?? '—'} · ${methodLabel} · ${formatUsd(rcpt.amountPaidUsdCents)}`,
        keywords: `receipt #${rcpt.receiptNumber} ${rcpt.receiptNumber} ${rcpt.invoiceNumber ?? ''} ${rcpt.customerName ?? ''} ${methodLabel}`,
        icon: ReceiptIcon,
        run: () => {
          onClose();
          onOpenReceipt(rcpt);
        },
      });
    }

    for (const cn of creditNotes) {
      items.push({
        id: `cn-${cn.id}`,
        group: 'Documents',
        title: `Credit Note #${cn.creditNoteNumber} — ${cn.customerName ?? ''}`,
        subtitle: `Invoice #${cn.invoiceNumber ?? '—'} · ${formatUsd(cn.totalUsdCents)}`,
        keywords: `credit note return #${cn.creditNoteNumber} ${cn.creditNoteNumber} ${cn.invoiceNumber ?? ''} ${cn.customerName ?? ''} ${cn.reason}`,
        icon: FileText,
        run: () => {
          onClose();
          onOpenCreditNote(cn);
        },
      });
    }

    for (const catalogItem of itemsCatalog) {
      items.push({
        id: `item-${catalogItem.id}`,
        group: 'Inventory',
        title: `${catalogItem.name} (${catalogItem.sku})`,
        subtitle:
          catalogItem.itemType === 'PRODUCT'
            ? `On hand: ${catalogItem.stockQty} · Sell ${formatUsd(catalogItem.unitPriceUsdCents)}`
            : `Service · Sell ${formatUsd(catalogItem.unitPriceUsdCents)}`,
        keywords: `inventory item sku ${catalogItem.sku} ${catalogItem.name} ${catalogItem.description} ${catalogItem.itemType}`,
        icon: Package,
        run: () => {
          onClose();
          onNavigateInventory(catalogItem.sku || catalogItem.name);
        },
      });
    }

    for (const ex of expenses) {
      items.push({
        id: `exp-${ex.id}`,
        group: 'Purchases',
        title: `${ex.description || 'Expense'} — ${ex.vendorName ?? 'Direct'}`,
        subtitle: `${ex.status} · ${formatUsd(ex.amountUsdCents)}`,
        keywords: `expense bill ${ex.description} ${ex.reference} ${ex.vendorName ?? ''} ${ex.categoryAccountName ?? ''}`,
        icon: ShoppingBag,
        run: () => {
          onClose();
          onNavigatePurchases('expenses', ex.description || ex.reference);
        },
      });
    }

    for (const v of vendors) {
      items.push({
        id: `vend-${v.id}`,
        group: 'Purchases',
        title: `Vendor: ${v.name}`,
        subtitle: `${v.email || v.phone || 'Supplier'} · Spend ${formatUsd(v.totalSpentUsdCents ?? 0)}`,
        keywords: `vendor supplier ${v.name} ${v.email} ${v.phone}`,
        icon: ShoppingBag,
        run: () => {
          onClose();
          onNavigatePurchases('vendors', v.name);
        },
      });
    }

    return items;
  }, [
    customers,
    invoices,
    estimates,
    receipts,
    creditNotes,
    itemsCatalog,
    expenses,
    vendors,
    onClose,
    onNewInvoice,
    onNewEstimate,
    onNavigateTab,
    onNavigateSales,
    onNavigateInventory,
    onNavigatePurchases,
    onNavigateAccounting,
    onNavigateReport,
    onOpenInvoice,
    onOpenEstimate,
    onOpenReceipt,
    onOpenCreditNote,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Show concise curated top set when query is empty
      return allCommands.filter(
        (c) =>
          c.group === 'Quick Actions' ||
          c.group === 'Reports' ||
          c.group === 'Clients' ||
          c.id === 'inv-inv_0644'
      );
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return allCommands.filter((c) => {
      const hay = `${c.title} ${c.subtitle ?? ''} ${c.keywords}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [allCommands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector(`[data-cmd-index="${activeIndex}"]`);
    if (activeEl && 'scrollIntoView' in activeEl) {
      (activeEl as HTMLElement).scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((i) => (i + 1) % filtered.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((i) => (i - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIndex];
      if (target) {
        target.run();
      }
    }
  };

  let lastGroup: string | null = null;

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global Command Menu"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search invoices, estimates, receipts, inventory, clients, reports..."
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-slate-500 bg-slate-100 border border-slate-200 rounded">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[380px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No matching commands, clients, invoices, or reports.
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const Icon = cmd.icon;
              const showGroup = cmd.group !== lastGroup;
              lastGroup = cmd.group;
              const isSelected = idx === activeIndex;

              return (
                <React.Fragment key={cmd.id}>
                  {showGroup && (
                    <div className="px-2.5 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {cmd.group}
                    </div>
                  )}
                  <button
                    type="button"
                    data-cmd-index={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={cmd.run}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
                      isSelected
                        ? 'bg-[#EEF5E7] text-[#355616]'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isSelected ? 'text-[#436B1E]' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{cmd.title}</div>
                        {cmd.subtitle && (
                          <div className="text-[11px] text-slate-500 truncate">
                            {cmd.subtitle}
                          </div>
                        )}
                      </div>
                    </div>
                    {cmd.shortcut && (
                      <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-slate-500 bg-white border border-slate-200 rounded shrink-0">
                        {cmd.shortcut}
                      </kbd>
                    )}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
          <span>Use ↑ ↓ to navigate · Enter to run</span>
          <span className="font-mono">⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
