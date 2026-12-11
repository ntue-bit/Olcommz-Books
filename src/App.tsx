import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Command,
  FileText,
  LayoutDashboard,
  Lock,
  Package,
  Plus,
  Receipt as ReceiptIcon,
  Settings,
  ShoppingBag,
} from 'lucide-react';
import { BooksProvider, useBooks } from './context/BooksContext.tsx';
import { OlcommzLogo } from './components/OlcommzLogo.tsx';
import { DocumentEditorModal } from './components/DocumentEditorModal.tsx';
import { DocumentViewerModal, type ViewableDoc } from './components/DocumentViewerModal.tsx';
import { RecordPaymentModal } from './components/RecordPaymentModal.tsx';
import { GlobalCommandMenu } from './components/GlobalCommandMenu.tsx';
import { GlobalSearchBar } from './components/GlobalSearchBar.tsx';
import { convertEstimateToInvoice } from './db/engine.ts';
import type { Estimate, Invoice } from './types/accounting.ts';
import { formatFxRate } from './utils/currency.ts';
import { DashboardView } from './views/DashboardView.tsx';
import { SalesView, type SalesSubTab } from './views/SalesView.tsx';
import { PurchasesView, type PurchasesSubTab } from './views/PurchasesView.tsx';
import { InventoryView } from './views/InventoryView.tsx';
import { AccountingView } from './views/AccountingView.tsx';
import { ReportsView, type ReportTab } from './views/ReportsView.tsx';
import { SettingsView } from './views/SettingsView.tsx';

type NavKey =
  | 'dashboard'
  | 'sales'
  | 'purchases'
  | 'inventory'
  | 'accounting'
  | 'reports'
  | 'settings';

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'sales', label: 'Sales & Receipts', icon: FileText },
  { key: 'purchases', label: 'Purchases & Bills', icon: ShoppingBag },
  { key: 'inventory', label: 'Inventory', icon: Package },
  { key: 'accounting', label: 'Accounting & GL', icon: BookOpen },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
  { key: 'settings', label: 'Settings', icon: Settings },
];

function PasscodeLockScreen() {
  const { unlockWithPasscode } = useBooks();
  const [pin, setPin] = useState('');
  const [badPin, setBadPin] = useState(false);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await unlockWithPasscode(pin);
    if (!ok) {
      setBadPin(true);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-6 shadow-sm text-center space-y-4">
        <div className="flex justify-center">
          <OlcommzLogo compact />
        </div>
        <div>
          <h1 className="font-display text-base font-semibold text-slate-900">
            Workspace Locked
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Enter your local workspace passcode to access Olcommz Books.
          </p>
        </div>
        <form onSubmit={handleUnlock} className="space-y-3">
          <input
            type="password"
            autoFocus
            value={pin}
            onChange={(e) => {
              setPin(e.target.value);
              setBadPin(false);
            }}
            placeholder="Passcode"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md text-center"
          />
          {badPin && <p className="text-xs text-red-600">Incorrect passcode.</p>}
          <button
            type="submit"
            className="w-full py-2 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md"
          >
            Unlock Workspace
          </button>
        </form>
      </div>
    </div>
  );
}

function WorkspaceShell() {
  const { loading, error, locked, hasPasscode, lockNow, data, mutate, syncStatus } = useBooks();
  const [activeTab, setActiveTab] = useState<NavKey>('dashboard');
  const [salesRoute, setSalesRoute] = useState<{ subTab: SalesSubTab; search: string }>({
    subTab: 'invoices',
    search: '',
  });
  const [inventorySearch, setInventorySearch] = useState('');
  const [purchasesRoute, setPurchasesRoute] = useState<{
    subTab: PurchasesSubTab;
    search: string;
  }>({ subTab: 'expenses', search: '' });
  const [reportRoute, setReportRoute] = useState<ReportTab>('pnl');
  const [accountingRoute, setAccountingRoute] = useState<'ledger' | 'coa' | 'reconcile'>('ledger');
  const [commandOpen, setCommandOpen] = useState(false);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  const [editorState, setEditorState] = useState<{
    mode: 'INVOICE' | 'ESTIMATE';
    invoice?: Invoice | null;
    estimate?: Estimate | null;
  } | null>(null);
  const [viewerDoc, setViewerDoc] = useState<ViewableDoc | null>(null);
  const [payingInvoice, setPayingInvoice] = useState<Invoice | null>(null);
  const [pendingView, setPendingView] = useState<{
    type: 'INVOICE' | 'ESTIMATE' | 'RECEIPT';
    id: string;
  } | null>(null);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (locked) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }
      if (e.key === '/' && !commandOpen) {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          e.preventDefault();
          searchInputRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [locked, commandOpen]);

  React.useEffect(() => {
    if (!pendingView || !data) return;
    if (pendingView.type === 'INVOICE') {
      const inv = data.invoices.find((i) => i.id === pendingView.id);
      if (inv) {
        setViewerDoc({ type: 'INVOICE', doc: inv });
        setPendingView(null);
      }
    } else if (pendingView.type === 'ESTIMATE') {
      const est = data.estimates.find((e) => e.id === pendingView.id);
      if (est) {
        setViewerDoc({ type: 'ESTIMATE', doc: est });
        setPendingView(null);
      }
    } else if (pendingView.type === 'RECEIPT') {
      const rcpt = data.receipts.find((r) => r.id === pendingView.id);
      if (rcpt) {
        setViewerDoc({ type: 'RECEIPT', doc: rcpt });
        setPendingView(null);
      }
    }
  }, [pendingView, data]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <OlcommzLogo compact />
          </div>
          <p className="text-xs text-slate-500">Loading local SQLite accounting ledger...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-lg p-6 max-w-md text-center space-y-2">
          <h1 className="font-display text-sm font-semibold text-red-700">
            Database Initialization Error
          </h1>
          <p className="text-xs text-slate-600">{error ?? 'Unknown database error.'}</p>
        </div>
      </div>
    );
  }

  if (locked) {
    return <PasscodeLockScreen />;
  }

  const currentNav = NAV_ITEMS.find((n) => n.key === activeTab);

  const handleSavedDocument = (id: string) => {
    const wasMode = editorState?.mode;
    setEditorState(null);
    setActiveTab('sales');
    if (wasMode) {
      setPendingView({ type: wasMode, id });
    }
  };

  const handleConvertEstimateFromViewer = async (estimateId: string) => {
    const newInvId = await mutate((db) => convertEstimateToInvoice(db, estimateId));
    setViewerDoc(null);
    setActiveTab('sales');
    setPendingView({ type: 'INVOICE', id: newInvId });
  };

  const handlePaymentRecorded = (receiptId: string) => {
    setPayingInvoice(null);
    setViewerDoc(null);
    setPendingView({ type: 'RECEIPT', id: receiptId });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Fixed Left Sidebar (256px) */}
      <aside className="no-print w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between">
        <div>
          <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
            <OlcommzLogo compact />
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#EEF5E7] text-[#355616]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Reference Invoice #0644 Quick Shortcut */}
          <div className="mx-3 mt-4 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <p className="text-[11px] font-semibold text-slate-700">
              Reference Template
            </p>
            <p className="text-[11px] text-slate-500">
              Inspect or print the exact Olcommz #0644 layout.
            </p>
            <button
              type="button"
              onClick={() => {
                const refInv = data.invoices.find((i) => i.invoiceNumber === '0644') ?? data.invoices[0];
                if (refInv) setViewerDoc({ type: 'INVOICE', doc: refInv });
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#436B1E] bg-white border border-slate-200 hover:bg-[#EEF5E7] rounded"
            >
              <ReceiptIcon className="w-3.5 h-3.5" />
              Open Invoice #0644
            </button>
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 text-[11px] text-slate-500 space-y-1">
          <div className="flex items-center justify-between">
            <span>1 USD = {formatFxRate(data.settings.defaultFxRateMicros)} ZiG</span>
            <span>{syncStatus === 'offline' ? 'Offline Local' : 'Local Synced'}</span>
          </div>
          <p className="truncate">{data.settings.bpnNumber}</p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="no-print h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap shrink-0">
            <span className="font-medium text-slate-900">Olcommz Books</span>
            <span aria-hidden="true">/</span>
            <span>{currentNav?.label}</span>
          </div>

          <GlobalSearchBar
            inputRef={searchInputRef}
            invoices={data.invoices}
            estimates={data.estimates}
            receipts={data.receipts}
            creditNotes={data.creditNotes}
            items={data.items}
            customers={data.customers}
            expenses={data.expenses}
            vendors={data.vendors}
            onOpenInvoice={(inv) => setViewerDoc({ type: 'INVOICE', doc: inv })}
            onOpenEstimate={(est) => setViewerDoc({ type: 'ESTIMATE', doc: est })}
            onOpenReceipt={(rcpt) => setViewerDoc({ type: 'RECEIPT', doc: rcpt })}
            onOpenCreditNote={(cn) => setViewerDoc({ type: 'CREDIT_NOTE', doc: cn })}
            onNavigateSales={(subTab, searchQuery = '') => {
              setSalesRoute({ subTab, search: searchQuery });
              setActiveTab('sales');
            }}
            onNavigateInventory={(searchQuery = '') => {
              setInventorySearch(searchQuery);
              setActiveTab('inventory');
            }}
            onNavigatePurchases={(subTab, searchQuery = '') => {
              setPurchasesRoute({ subTab, search: searchQuery });
              setActiveTab('purchases');
            }}
          />

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
            >
              <Command className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">Commands</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-slate-500 bg-white border border-slate-200 rounded">
                ⌘K
              </kbd>
            </button>

            {hasPasscode && (
              <button
                type="button"
                onClick={lockNow}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
                Lock
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditorState({ mode: 'INVOICE', invoice: null })}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Invoice
            </button>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="no-print flex-1 p-6 max-w-[1320px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              onNavigate={(t) => setActiveTab(t as NavKey)}
              onNewInvoice={() => setEditorState({ mode: 'INVOICE', invoice: null })}
              onViewInvoice={(inv) => setViewerDoc({ type: 'INVOICE', doc: inv })}
              onRecordPayment={(inv) => setPayingInvoice(inv)}
            />
          )}

          {activeTab === 'sales' && (
            <SalesView
              initialSubTab={salesRoute.subTab}
              initialSearch={salesRoute.search}
              onNewInvoice={() => setEditorState({ mode: 'INVOICE', invoice: null })}
              onEditInvoice={(inv) => setEditorState({ mode: 'INVOICE', invoice: inv })}
              onNewEstimate={() => setEditorState({ mode: 'ESTIMATE', estimate: null })}
              onEditEstimate={(est) => setEditorState({ mode: 'ESTIMATE', estimate: est })}
              onPreviewDocument={(doc) => setViewerDoc(doc)}
              onRecordPayment={(inv) => setPayingInvoice(inv)}
            />
          )}

          {activeTab === 'purchases' && (
            <PurchasesView
              initialSubTab={purchasesRoute.subTab}
              initialSearch={purchasesRoute.search}
              onPreviewDocument={(doc) => setViewerDoc(doc)}
            />
          )}
          {activeTab === 'inventory' && <InventoryView initialSearch={inventorySearch} />}
          {activeTab === 'accounting' && <AccountingView initialSubTab={accountingRoute} />}
          {activeTab === 'reports' && (
            <ReportsView
              initialTab={reportRoute}
              onPreviewInvoice={(inv) => setViewerDoc({ type: 'INVOICE', doc: inv })}
              onRecordPayment={(inv) => setPayingInvoice(inv)}
            />
          )}
          {activeTab === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Global Command Menu */}
      <GlobalCommandMenu
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        customers={data.customers}
        invoices={data.invoices}
        estimates={data.estimates}
        receipts={data.receipts}
        creditNotes={data.creditNotes}
        items={data.items}
        expenses={data.expenses}
        vendors={data.vendors}
        onNewInvoice={() => setEditorState({ mode: 'INVOICE', invoice: null })}
        onNewEstimate={() => setEditorState({ mode: 'ESTIMATE', estimate: null })}
        onNavigateTab={(tab) => setActiveTab(tab)}
        onNavigateSales={(subTab, searchQuery = '') => {
          setSalesRoute({ subTab, search: searchQuery });
          setActiveTab('sales');
        }}
        onNavigateInventory={(searchQuery = '') => {
          setInventorySearch(searchQuery);
          setActiveTab('inventory');
        }}
        onNavigatePurchases={(subTab, searchQuery = '') => {
          setPurchasesRoute({ subTab, search: searchQuery });
          setActiveTab('purchases');
        }}
        onNavigateAccounting={(subTab) => {
          setAccountingRoute(subTab);
          setActiveTab('accounting');
        }}
        onNavigateReport={(reportTab) => {
          setReportRoute(reportTab);
          setActiveTab('reports');
        }}
        onOpenInvoice={(inv) => setViewerDoc({ type: 'INVOICE', doc: inv })}
        onOpenEstimate={(est) => setViewerDoc({ type: 'ESTIMATE', doc: est })}
        onOpenReceipt={(rcpt) => setViewerDoc({ type: 'RECEIPT', doc: rcpt })}
        onOpenCreditNote={(cn) => setViewerDoc({ type: 'CREDIT_NOTE', doc: cn })}
      />

      {/* Modals & Print Preview */}
      {editorState && (
        <DocumentEditorModal
          mode={editorState.mode}
          editingInvoice={editorState.invoice}
          editingEstimate={editorState.estimate}
          onClose={() => setEditorState(null)}
          onSaved={handleSavedDocument}
        />
      )}

      <DocumentViewerModal
        item={viewerDoc}
        settings={data.settings}
        onClose={() => setViewerDoc(null)}
        onConvertEstimate={handleConvertEstimateFromViewer}
        onRecordPayment={(inv) => {
          setViewerDoc(null);
          setPayingInvoice(inv);
        }}
      />

      <RecordPaymentModal
        invoice={payingInvoice}
        onClose={() => setPayingInvoice(null)}
        onPaymentRecorded={handlePaymentRecorded}
      />
    </div>
  );
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="bg-white border border-red-200 rounded-lg p-6 max-w-md text-center space-y-2">
            <h1 className="font-display text-sm font-semibold text-red-700">
              Application Error
            </h1>
            <p className="text-xs text-slate-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-2 px-3 py-1.5 text-xs font-medium text-white bg-[#436B1E] rounded"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <BooksProvider>
        <WorkspaceShell />
      </BooksProvider>
    </AppErrorBoundary>
  );
}
