import React, { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Lock, RotateCcw, Upload } from 'lucide-react';
import { updateOrganizationSettings } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import { ResetWorkspaceModal } from '../components/ResetWorkspaceModal.tsx';
import { CsvBulkImportModal } from '../components/CsvBulkImportModal.tsx';

export function SettingsView() {
  const {
    data,
    mutate,
    exportSqliteBackup,
    importSqliteBackup,
    hasPasscode,
    configurePasscode,
    lockNow,
  } = useBooks();

  const [form, setForm] = useState(() => data?.settings);
  const [fxStr, setFxStr] = useState(() =>
    data ? String(data.settings.defaultFxRateMicros / 1_000_000) : '33'
  );
  const [pinInput, setPinInput] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [csvImportMode, setCsvImportMode] = useState<'CUSTOMERS' | 'ITEMS' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!data) return;
    setForm(data.settings);
    setFxStr(String(data.settings.defaultFxRateMicros / 1_000_000));
  }, [data?.settings]);

  if (!data || !form) return null;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number.parseFloat(fxStr);
    const fxMicros =
      Number.isFinite(rate) && rate > 0
        ? Math.round(rate * 1_000_000)
        : form.defaultFxRateMicros;

    await mutate((db) =>
      updateOrganizationSettings(db, {
        ...form,
        defaultFxRateMicros: fxMicros,
      })
    );
    setNotice('Company letterhead, banking details, and default exchange rate saved.');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await importSqliteBackup(file);
      setNotice('SQLite database backup restored successfully.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to restore backup');
    } finally {
      e.target.value = '';
    }
  };

  const handleSetPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    await configurePasscode(pinInput.trim());
    setPinInput('');
    setNotice('Workspace lock passcode updated.');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-xl font-semibold text-slate-900">
          Business Profile &amp; SQLite Backup
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure Olcommz letterhead fields, default USD/ZiG rate, local passcode, and .sqlite backups
        </p>
      </div>

      {notice && (
        <div className="px-4 py-2.5 bg-[#EEF5E7] border border-[#436B1E]/30 rounded-lg text-xs text-[#355616] flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-medium hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Company & Letterhead Settings */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs"
      >
        <h2 className="font-display text-sm font-semibold text-slate-900">
          Letterhead, Banking &amp; Exchange Rate
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Company Name</label>
            <input
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">BPN Number</label>
            <input
              value={form.bpnNumber}
              onChange={(e) => setForm({ ...form, bpnNumber: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Street Address</label>
            <input
              value={form.addressLine1}
              onChange={(e) => setForm({ ...form, addressLine1: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">City &amp; Postal</label>
            <input
              value={form.addressLine2}
              onChange={(e) => setForm({ ...form, addressLine2: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Phone</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Mobile</label>
            <input
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Website</label>
            <input
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Default Exchange Rate (1 USD = ZiG)
            </label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              value={fxStr}
              onChange={(e) => setFxStr(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
        </div>

        <hr className="border-slate-200" />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Bank Header</label>
            <input
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Account Number</label>
            <input
              value={form.bankAccountNumber}
              onChange={(e) => setForm({ ...form, bankAccountNumber: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">USD Payment Note</label>
            <input
              value={form.cashPaymentNote}
              onChange={(e) => setForm({ ...form, cashPaymentNote: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div>
          <label className="block font-medium text-slate-700 mb-1">Document Tagline</label>
          <input
            value={form.tagline}
            onChange={(e) => setForm({ ...form, tagline: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-4 py-2 bg-[#436B1E] hover:bg-[#355616] text-white font-medium rounded-md"
          >
            Save Settings
          </button>
        </div>
      </form>

      {/* Local Passcode & SQLite Backup */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-slate-600" />
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Workspace Passcode Lock
            </h2>
          </div>
          <p className="text-slate-600">
            {hasPasscode
              ? 'A local SHA-256 workspace lock passcode is currently active.'
              : 'Optional: protect this standalone accounting workspace with a local passcode.'}
          </p>
          <form onSubmit={handleSetPasscode} className="flex gap-2">
            <input
              type="password"
              placeholder={hasPasscode ? 'New passcode' : 'Set passcode'}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              className="flex-1 px-3 py-1.5 border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-[#436B1E] text-white font-medium rounded-md"
            >
              {hasPasscode ? 'Update' : 'Enable'}
            </button>
          </form>
          {hasPasscode && (
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={lockNow}
                className="text-xs font-medium text-slate-700 hover:underline"
              >
                Lock Workspace Now
              </button>
              <button
                type="button"
                onClick={() => configurePasscode(null)}
                className="text-xs font-medium text-red-600 hover:underline"
              >
                Remove Passcode
              </button>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            SQLite Database Backup &amp; Restore
          </h2>
          <p className="text-slate-600">
            Export your complete double-entry ledger, inventory, and invoices as a portable `.sqlite` file.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportSqliteBackup}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#436B1E] text-white font-medium rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              Download .sqlite
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-md"
            >
              <Upload className="w-3.5 h-3.5" />
              Restore .sqlite
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".sqlite,.db"
              onChange={handleRestoreFile}
              className="hidden"
            />
          </div>

          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Database / Custom Date Reset...
            </button>
          </div>
        </div>
      </div>

      {/* Bulk CSV Data Migration */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-[#436B1E]" />
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Bulk CSV Migration (Customers &amp; Catalog)
          </h2>
        </div>
        <p className="text-slate-600">
          Migrate existing client lists or hardware/service catalogs into Olcommz Books with automatic opening stock valuation and sample templates.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCsvImportMode('CUSTOMERS')}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-md"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Customers CSV
          </button>
          <button
            type="button"
            onClick={() => setCsvImportMode('ITEMS')}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-md"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Inventory &amp; Services CSV
          </button>
        </div>
      </div>

      <ResetWorkspaceModal
        open={showResetModal}
        onClose={() => setShowResetModal(false)}
        onCompleted={(summary) => setNotice(summary)}
      />

      <CsvBulkImportModal
        open={csvImportMode !== null}
        mode={csvImportMode ?? 'CUSTOMERS'}
        onClose={() => setCsvImportMode(null)}
        onImported={(summary) => {
          setCsvImportMode(null);
          setNotice(summary);
        }}
      />
    </div>
  );
}
