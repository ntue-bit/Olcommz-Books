import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { bulkImportCustomers, bulkImportItems } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import { formatUsd } from '../utils/currency.ts';
import {
  buildSampleCustomersCsv,
  buildSampleItemsCsv,
  parseCustomersCsv,
  parseItemsCsv,
  type ParsedCustomerCsvRow,
  type ParsedItemCsvRow,
} from '../utils/csvParser.ts';

interface CsvBulkImportModalProps {
  open: boolean;
  mode: 'CUSTOMERS' | 'ITEMS';
  onClose: () => void;
  onImported: (summary: string) => void;
}

export function CsvBulkImportModal({
  open,
  mode,
  onClose,
  onImported,
}: CsvBulkImportModalProps) {
  const { mutate } = useBooks();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [csvText, setCsvText] = useState('');
  const [duplicatePolicy, setDuplicatePolicy] = useState<'SKIP' | 'UPDATE'>('SKIP');
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => {
    if (!csvText.trim()) {
      return {
        customerRows: [] as ParsedCustomerCsvRow[],
        itemRows: [] as ParsedItemCsvRow[],
        error: null as string | null,
      };
    }
    try {
      if (mode === 'CUSTOMERS') {
        return {
          customerRows: parseCustomersCsv(csvText),
          itemRows: [] as ParsedItemCsvRow[],
          error: null as string | null,
        };
      }
      return {
        customerRows: [] as ParsedCustomerCsvRow[],
        itemRows: parseItemsCsv(csvText),
        error: null as string | null,
      };
    } catch (e) {
      return {
        customerRows: [] as ParsedCustomerCsvRow[],
        itemRows: [] as ParsedItemCsvRow[],
        error: e instanceof Error ? e.message : 'Unable to parse CSV',
      };
    }
  }, [csvText, mode]);

  if (!open) return null;

  const rowCount =
    mode === 'CUSTOMERS' ? parsed.customerRows.length : parsed.itemRows.length;

  const handleDownloadSample = () => {
    const content =
      mode === 'CUSTOMERS' ? buildSampleCustomersCsv() : buildSampleItemsCsv();
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      mode === 'CUSTOMERS'
        ? 'olcommz-customers-template.csv'
        : 'olcommz-inventory-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (rowCount === 0 || parsed.error) return;
    setBusy(true);
    try {
      const res = await mutate((db) =>
        mode === 'CUSTOMERS'
          ? bulkImportCustomers(db, parsed.customerRows, duplicatePolicy)
          : bulkImportItems(db, parsed.itemRows, duplicatePolicy)
      );
      const label = mode === 'CUSTOMERS' ? 'customer(s)' : 'catalog item(s)';
      const summary = `Imported ${res.inserted} new ${label}${
        res.updated > 0 ? `, updated ${res.updated}` : ''
      }${res.skipped > 0 ? `, skipped ${res.skipped} duplicate(s)` : ''}.`;
      setCsvText('');
      onImported(summary);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#436B1E]" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                {mode === 'CUSTOMERS'
                  ? 'Bulk Import Customers (CSV)'
                  : 'Bulk Import Products & Services (CSV)'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {mode === 'CUSTOMERS'
                  ? 'Headers: Name, Email, Phone, Address, Notes'
                  : 'Headers: SKU, Name, Description, Type (PRODUCT/SERVICE), Unit Cost USD, Unit Price USD, Opening Qty, Reorder Level'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CSV import modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md"
              >
                <Upload className="w-3.5 h-3.5" />
                Choose .CSV File
              </button>
              <button
                type="button"
                onClick={handleDownloadSample}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                Download Sample CSV
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-500">If already exists:</span>
              <select
                value={duplicatePolicy}
                onChange={(e) => setDuplicatePolicy(e.target.value as 'SKIP' | 'UPDATE')}
                className="px-2.5 py-1 border border-slate-300 rounded-md bg-white text-xs"
              >
                <option value="SKIP">Skip Duplicates</option>
                <option value="UPDATE">
                  {mode === 'CUSTOMERS' ? 'Update Contact Info' : 'Update Prices & Info (Keep Qty)'}
                </option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Or Paste CSV Rows Directly
            </label>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={
                mode === 'CUSTOMERS'
                  ? 'Name,Email,Phone,Address,Notes\nACME HARDWARE,accounts@acme.co.zw,+263 29 2201122,Bulawayo,Net 14'
                  : 'SKU,Name,Description,Type,Unit Cost USD,Unit Price USD,Opening Qty,Reorder Level\nHW-PBX-8,8-Port IP PBX,Office VoIP switch,PRODUCT,120.00,195.00,4,2'
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-[11px]"
            />
          </div>

          {parsed.error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-md">
              {parsed.error}
            </div>
          )}

          {rowCount > 0 && !parsed.error && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 font-medium text-[#355616]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                  Ready to import {rowCount} {mode === 'CUSTOMERS' ? 'customer(s)' : 'item(s)'}
                </span>
                {rowCount > 25 && (
                  <span className="text-slate-400">Previewing first 25 rows</span>
                )}
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto">
                {mode === 'CUSTOMERS' ? (
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-3 text-left font-medium">Name</th>
                        <th className="py-2 px-3 text-left font-medium">Email</th>
                        <th className="py-2 px-3 text-left font-medium">Phone</th>
                        <th className="py-2 px-3 text-left font-medium">Address</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsed.customerRows.slice(0, 25).map((r, idx) => (
                        <tr key={`${r.name}-${idx}`} className="border-b border-slate-100 last:border-none">
                          <td className="py-1.5 px-3 font-medium text-slate-900">{r.name}</td>
                          <td className="py-1.5 px-3 text-slate-600">{r.email || '—'}</td>
                          <td className="py-1.5 px-3 text-slate-600">{r.phone || '—'}</td>
                          <td className="py-1.5 px-3 text-slate-500 truncate max-w-[200px]">
                            {r.address || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-3 text-left font-medium">SKU</th>
                        <th className="py-2 px-3 text-left font-medium">Name</th>
                        <th className="py-2 px-3 text-left font-medium">Type</th>
                        <th className="py-2 px-3 text-right font-medium">Cost</th>
                        <th className="py-2 px-3 text-right font-medium">Price</th>
                        <th className="py-2 px-3 text-right font-medium">Open Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsed.itemRows.slice(0, 25).map((r, idx) => (
                        <tr key={`${r.sku}-${idx}`} className="border-b border-slate-100 last:border-none">
                          <td className="py-1.5 px-3 font-mono font-medium text-slate-700">
                            {r.sku}
                          </td>
                          <td className="py-1.5 px-3 font-medium text-slate-900">{r.name}</td>
                          <td className="py-1.5 px-3 text-slate-600">{r.itemType}</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            {r.itemType === 'PRODUCT' ? formatUsd(r.unitCostUsdCents) : '—'}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium">
                            {formatUsd(r.unitPriceUsdCents)}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            {r.itemType === 'PRODUCT' ? r.stockQty : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || rowCount === 0 || Boolean(parsed.error)}
            onClick={handleConfirmImport}
            className="px-4 py-2 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] disabled:opacity-40 rounded-md"
          >
            {busy ? 'Importing...' : `Import ${rowCount || ''} Record${rowCount === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
