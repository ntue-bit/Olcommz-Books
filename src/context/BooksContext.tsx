import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Database } from 'sql.js';
import {
  getAccountsWithBalances,
  getBankTransactions,
  getCreditNotes,
  getCustomers,
  getEstimates,
  getExpenses,
  getInventoryMovements,
  getInvoices,
  getItems,
  getJournalEntries,
  getOrganizationSettings,
  getPurchaseOrders,
  getReceipts,
  getRecurringInvoices,
  getVendors,
} from '../db/engine.ts';
import {
  getStoredPasscodeHash,
  hashPasscode,
  initLocalDatabase,
  persistDatabase,
  resetDatabaseToSeed,
  restoreFromSqliteBytes,
  setStoredPasscodeHash,
  type SyncStatus,
} from '../db/storage.ts';
import type {
  AccountWithBalance,
  BankTransaction,
  CreditNote,
  Customer,
  Estimate,
  Expense,
  InventoryMovement,
  Invoice,
  Item,
  JournalEntry,
  OrganizationSettings,
  PurchaseOrder,
  Receipt,
  RecurringInvoice,
  Vendor,
} from '../types/accounting.ts';

interface BooksSnapshot {
  settings: OrganizationSettings;
  accounts: AccountWithBalance[];
  journalEntries: JournalEntry[];
  bankTransactions: BankTransaction[];
  items: Item[];
  inventoryMovements: InventoryMovement[];
  customers: Customer[];
  vendors: Vendor[];
  estimates: Estimate[];
  invoices: Invoice[];
  creditNotes: CreditNote[];
  recurringInvoices: RecurringInvoice[];
  purchaseOrders: PurchaseOrder[];
  receipts: Receipt[];
  expenses: Expense[];
}

interface BooksContextValue {
  db: Database | null;
  loading: boolean;
  error: string | null;
  syncStatus: SyncStatus;
  locked: boolean;
  hasPasscode: boolean;
  data: BooksSnapshot | null;
  mutate: <T>(fn: (db: Database) => T) => Promise<T>;
  refresh: () => void;
  exportSqliteBackup: () => void;
  importSqliteBackup: (file: File) => Promise<void>;
  resetDemoWorkspace: () => Promise<void>;
  unlockWithPasscode: (pin: string) => Promise<boolean>;
  configurePasscode: (pin: string | null) => Promise<void>;
  lockNow: () => void;
}

const BooksContext = createContext<BooksContextValue | null>(null);

function readSnapshot(db: Database): BooksSnapshot {
  return {
    settings: getOrganizationSettings(db),
    accounts: getAccountsWithBalances(db),
    journalEntries: getJournalEntries(db),
    bankTransactions: getBankTransactions(db),
    items: getItems(db),
    inventoryMovements: getInventoryMovements(db),
    customers: getCustomers(db),
    vendors: getVendors(db),
    estimates: getEstimates(db),
    invoices: getInvoices(db),
    creditNotes: getCreditNotes(db),
    recurringInvoices: getRecurringInvoices(db),
    purchaseOrders: getPurchaseOrders(db),
    receipts: getReceipts(db),
    expenses: getExpenses(db),
  };
}

export function BooksProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<Database | null>(null);
  const [data, setData] = useState<BooksSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('syncing');
  const [passcodeHash, setPasscodeHash] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [initRes, storedHash] = await Promise.all([
          initLocalDatabase(),
          getStoredPasscodeHash(),
        ]);
        if (!active) return;
        setDb(initRes.db);
        setSyncStatus(initRes.syncStatus);
        setData(readSnapshot(initRes.db));
        if (storedHash) {
          setPasscodeHash(storedHash);
          setLocked(true);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to initialize local SQLite database');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const refresh = useCallback(() => {
    if (!db) return;
    setData(readSnapshot(db));
  }, [db]);

  const mutate = useCallback(
    async <T,>(fn: (database: Database) => T): Promise<T> => {
      if (!db) {
        throw new Error('Database not ready.');
      }
      const result = fn(db);
      setData(readSnapshot(db));
      setSyncStatus('syncing');
      const status = await persistDatabase(db);
      setSyncStatus(status);
      return result;
    },
    [db]
  );

  const exportSqliteBackup = useCallback(() => {
    if (!db) return;
    const bytes = db.export();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: 'application/x-sqlite3' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olcommz-books-${new Date().toISOString().slice(0, 10)}.sqlite`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [db]);

  const importSqliteBackup = useCallback(async (file: File) => {
    const buf = new Uint8Array(await file.arrayBuffer());
    setSyncStatus('syncing');
    const res = await restoreFromSqliteBytes(buf);
    setDb(res.db);
    setData(readSnapshot(res.db));
    setSyncStatus(res.syncStatus);
  }, []);

  const resetDemoWorkspace = useCallback(async () => {
    setSyncStatus('syncing');
    const res = await resetDatabaseToSeed();
    setDb(res.db);
    setData(readSnapshot(res.db));
    setSyncStatus(res.syncStatus);
  }, []);

  const unlockWithPasscode = useCallback(
    async (pin: string) => {
      if (!passcodeHash) {
        setLocked(false);
        return true;
      }
      const h = await hashPasscode(pin);
      if (h === passcodeHash) {
        setLocked(false);
        return true;
      }
      return false;
    },
    [passcodeHash]
  );

  const configurePasscode = useCallback(async (pin: string | null) => {
    if (!pin) {
      await setStoredPasscodeHash(null);
      setPasscodeHash(null);
      setLocked(false);
      return;
    }
    const h = await hashPasscode(pin);
    await setStoredPasscodeHash(h);
    setPasscodeHash(h);
  }, []);

  const lockNow = useCallback(() => {
    if (passcodeHash) {
      setLocked(true);
    }
  }, [passcodeHash]);

  return (
    <BooksContext.Provider
      value={{
        db,
        loading,
        error,
        syncStatus,
        locked,
        hasPasscode: Boolean(passcodeHash),
        data,
        mutate,
        refresh,
        exportSqliteBackup,
        importSqliteBackup,
        resetDemoWorkspace,
        unlockWithPasscode,
        configurePasscode,
        lockNow,
      }}
    >
      {children}
    </BooksContext.Provider>
  );
}

export function useBooks(): BooksContextValue {
  const ctx = useContext(BooksContext);
  if (!ctx) {
    throw new Error('useBooks must be used inside BooksProvider');
  }
  return ctx;
}
