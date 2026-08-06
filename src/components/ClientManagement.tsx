import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Building2, Download, Edit2, ExternalLink, Filter, MoreVertical, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { createClient, deleteClient, fetchClients, updateClient } from '../lib/clients';
import { fetchContracts } from '../lib/contracts';
import { createSupplier, deleteSupplier, fetchSuppliers, updateSupplier } from '../lib/suppliers';
import { useToast } from '../App';
import { Client, Contract, Supplier } from '../types';
import { exportWorkbook, parseWorkbookCell, readWorkbookRows } from '../lib/excel';
import { formatCurrency } from '../lib/utils';

type ClientModalState = {
  mode: 'create' | 'edit';
  client?: Client | Supplier;
};

type ClientSummary = {
  id: string;
  name: string;
  contractCount: number;
  activeCount: number;
  totalValue: number;
  latestReviewDate?: string;
};

type ClientManagementProps = {
  mode?: 'clients' | 'suppliers';
};

type ManagedEntity = Client | Supplier;

const getLatestDate = (current?: string, incoming?: string) => {
  if (!incoming) return current;
  if (!current) return incoming;
  return incoming > current ? incoming : current;
};

export function ClientManagement({ mode = 'clients' }: ClientManagementProps) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [clients, setClients] = useState<ManagedEntity[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [modalState, setModalState] = useState<ClientModalState | null>(null);
  const [clientForm, setClientForm] = useState<Partial<Client>>({ name: '', address: '' });
  const [isSavingClient, setIsSavingClient] = useState(false);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [contractLinkFilter, setContractLinkFilter] = useState('');
  const [activeContractFilter, setActiveContractFilter] = useState('');
  const [reviewDateFilter, setReviewDateFilter] = useState('');
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');

  const isSuppliersMode = mode === 'suppliers';
  const pageTitle = isSuppliersMode ? 'Suppliers' : 'Clients';
  const singularLabel = isSuppliersMode ? 'Supplier' : 'Client';
  const pageDescription = isSuppliersMode
    ? 'Manage supplier records and review the contracts linked to each supplier.'
    : 'Manage client records and review the contracts linked to each client.';

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [clientData, contractData] = await Promise.all([
        isSuppliersMode ? fetchSuppliers() : fetchClients(),
        fetchContracts(),
      ]);
      setClients(clientData);
      setContracts(contractData);
      setLoadError(null);
    } catch {
      setLoadError(`Unable to load ${pageTitle.toLowerCase()}.`);
    } finally {
      setIsLoading(false);
    }
  }, [isSuppliersMode, pageTitle]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const clientSummaries = useMemo(() => {
    return clients
      .map<ClientSummary>((client) => {
        const linkedContracts = contracts.filter(
          (contract) =>
            isSuppliersMode
              ? contract.supplierId === client.id || (!contract.supplierId && contract.supplierName === client.name)
              : contract.clientId === client.id || (!contract.clientId && contract.partyName === client.name)
        );

        return {
          id: client.id,
          name: client.name,
          contractCount: linkedContracts.length,
          activeCount: linkedContracts.filter((contract) => contract.status === 'Active').length,
          totalValue: linkedContracts.reduce((sum, contract) => sum + (Number(contract.value) || 0), 0),
          latestReviewDate: linkedContracts.reduce<string | undefined>(
            (latest, contract) => getLatestDate(latest, contract.reviewDate),
            undefined
          ),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [clients, contracts]);

  const filteredClients = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return clientSummaries.filter((client) => {
      const matchesSearch = !normalized || client.name.toLowerCase().includes(normalized);
      const matchesContractLink =
        !contractLinkFilter ||
        (contractLinkFilter === 'with-contracts' ? client.contractCount > 0 : client.contractCount === 0);
      const matchesActiveContracts =
        !activeContractFilter ||
        (activeContractFilter === 'has-active' ? client.activeCount > 0 : client.activeCount === 0);
      const matchesReviewDate =
        !reviewDateFilter ||
        (reviewDateFilter === 'has-review-date'
          ? Boolean(client.latestReviewDate)
          : !client.latestReviewDate);

      return matchesSearch && matchesContractLink && matchesActiveContracts && matchesReviewDate;
    });
  }, [activeContractFilter, clientSummaries, contractLinkFilter, reviewDateFilter, searchQuery]);

  const clientsById = useMemo(() => new Map(clients.map((client) => [client.id, client])), [clients]);
  const allVisibleSelected =
    filteredClients.length > 0 && filteredClients.every((client) => selectedClientIds.includes(client.id));

  useEffect(() => {
    setSelectedClientIds((prev) => prev.filter((id) => clientSummaries.some((client) => client.id === id)));
  }, [clientSummaries]);

  const toggleClientSelection = (clientId: string) => {
    setSelectedClientIds((prev) => (prev.includes(clientId) ? prev.filter((id) => id !== clientId) : [...prev, clientId]));
  };

  const toggleSelectAllVisible = () => {
    setSelectedClientIds((prev) =>
      allVisibleSelected
        ? prev.filter((id) => !filteredClients.some((client) => client.id === id))
        : Array.from(new Set([...prev, ...filteredClients.map((client) => client.id)]))
    );
  };

  const normalizeClientKey = (value: string) => value.trim().toLowerCase();

  const handleExport = async () => {
    if (filteredClients.length === 0) {
      showToast('There are no client rows to export.', 'error');
      return;
    }

    setIsExporting(true);
    try {
      const rows = filteredClients.map((client) => {
        const fullClient = clientsById.get(client.id);
        return {
          [`${singularLabel} ID`]: client.id,
          [`${singularLabel} Name`]: client.name,
          Address: fullClient?.address ?? '',
          'Contract Count': client.contractCount,
          'Active Contracts': client.activeCount,
          'Total Value': Number(client.totalValue) || 0,
          'Latest Review Date': client.latestReviewDate ?? '',
        };
      });

      const today = new Date().toISOString().slice(0, 10);
      await exportWorkbook({
        filename: `${pageTitle.toLowerCase().replace(/\s+/g, '-')}-${today}.xlsx`,
        sheetName: pageTitle,
        rows,
        columnWidths: [12, 32, 38, 16, 18, 16, 18],
        columnFormats: {
          'Total Value': '"R" #,##0.00',
        },
      });

      showToast(`${pageTitle} exported to Excel.`, 'success');
    } catch {
      showToast(`Unable to export ${pageTitle.toLowerCase()} right now.`, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportClick = () => {
    if (isImporting || isExporting) return;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    try {
      const rows = await readWorkbookRows(file);
      if (rows.length === 0) {
        showToast('The selected workbook is empty.', 'error');
        return;
      }

      const clientsByKey = new Map(clients.map((client) => [normalizeClientKey(client.name), client]));
      const clientsByImportId = new Map(clients.map((client) => [client.id, client]));
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      for (const row of rows) {
        const clientId = parseWorkbookCell(row['Client ID'] || row['Supplier ID']);
        const clientName = parseWorkbookCell(
          row['Client Name'] || row['Supplier Name'] || row.Client || row.Supplier
        );
        const address = parseWorkbookCell(row['Address']);

        const existingClient =
          (clientId ? clientsByImportId.get(clientId) : undefined) ??
          (clientName ? clientsByKey.get(normalizeClientKey(clientName)) : undefined);

        if (!clientName && !existingClient) {
          skippedCount += 1;
          continue;
        }

        if (existingClient) {
          const updatedClient = await updateClient(existingClient.id, {
            ...existingClient,
            name: clientName || existingClient.name,
            address: address || existingClient.address || '',
          });
          clientsByImportId.set(updatedClient.id, updatedClient);
          clientsByKey.set(normalizeClientKey(updatedClient.name), updatedClient);
          updatedCount += 1;
        } else if (clientName) {
          const createdClient = await (isSuppliersMode ? createSupplier : createClient)({
            name: clientName,
            address,
            contacts: [],
          });
          clientsByImportId.set(createdClient.id, createdClient);
          clientsByKey.set(normalizeClientKey(createdClient.name), createdClient);
          createdCount += 1;
        }
      }

      await loadData();
      showToast(
        `${singularLabel} import completed. Created ${createdCount}, updated ${updatedCount}, skipped ${skippedCount}.`,
        'success'
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : `Unable to import ${pageTitle.toLowerCase()}.`, 'error');
    } finally {
      setIsImporting(false);
      event.target.value = '';
    }
  };

  const tableMessage = isLoading
    ? 'Loading clients...'
    : loadError
      ? loadError
      : filteredClients.length === 0
        ? searchQuery || contractLinkFilter || activeContractFilter || reviewDateFilter
          ? `No ${pageTitle.toLowerCase()} match your current search or filters.`
          : `No ${pageTitle.toLowerCase()} available yet.`
        : null;

  const openCreateModal = () => {
    setClientForm({ name: '', address: '' });
    setModalState({ mode: 'create' });
  };

  const openEditModal = (client: ManagedEntity) => {
    setClientForm({
      name: client.name,
      address: client.address ?? '',
    });
    setModalState({ mode: 'edit', client });
  };

  const handleSaveClient = async () => {
    const name = clientForm.name?.trim() ?? '';
    if (!name) {
      showToast('Enter a client name before saving.', 'error');
      return;
    }

    setIsSavingClient(true);
    try {
      if (modalState?.mode === 'edit' && modalState.client) {
        await (isSuppliersMode ? updateSupplier : updateClient)(modalState.client.id, {
          ...modalState.client,
          name,
          address: clientForm.address ?? '',
        });
        showToast(`${singularLabel} updated successfully.`, 'success');
      } else {
        await (isSuppliersMode ? createSupplier : createClient)({ name, address: clientForm.address ?? '', contacts: [] });
        showToast(`${singularLabel} created successfully.`, 'success');
      }
      setModalState(null);
      setClientForm({ name: '', address: '' });
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : `Unable to save ${singularLabel.toLowerCase()}.`, 'error');
    } finally {
      setIsSavingClient(false);
    }
  };

  const handleDeleteClient = async (client: ClientSummary) => {
    if (client.contractCount > 0) {
      showToast(`This ${singularLabel.toLowerCase()} cannot be deleted while contracts are still linked to it.`, 'error');
      return;
    }

    setDeletingClientId(client.id);
    try {
      await (isSuppliersMode ? deleteSupplier : deleteClient)(client.id);
      setClients((prev) => prev.filter((item) => item.id !== client.id));
      showToast(`${singularLabel} deleted successfully.`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : `Unable to delete ${singularLabel.toLowerCase()}.`, 'error');
    } finally {
      setDeletingClientId(null);
      setActiveMenu(null);
    }
  };

  const handleApplyBulkAction = async () => {
    if (!bulkAction || selectedClientIds.length === 0) {
      showToast(`Select at least one ${singularLabel.toLowerCase()} and choose an action.`, 'error');
      return;
    }

    if (bulkAction !== 'delete') {
      return;
    }

    const selectedSummaries = clientSummaries.filter((client) => selectedClientIds.includes(client.id));
    const deletable = selectedSummaries.filter((client) => client.contractCount === 0);
    const blocked = selectedSummaries.length - deletable.length;

    if (deletable.length === 0) {
      showToast(`${singularLabel}s with linked contracts cannot be deleted.`, 'error');
      return;
    }

    try {
      await Promise.all(
        deletable.map((client) => (isSuppliersMode ? deleteSupplier(client.id) : deleteClient(client.id)))
      );
      const deletedIds = new Set(deletable.map((client) => client.id));
      setClients((prev) => prev.filter((client) => !deletedIds.has(client.id)));
      setSelectedClientIds((prev) => prev.filter((id) => !deletedIds.has(id)));
      setBulkAction('');
      showToast(
        `${deletable.length} ${singularLabel.toLowerCase()}${deletable.length === 1 ? '' : 's'} deleted${blocked > 0 ? `, ${blocked} skipped because they have linked contracts` : ''}.`,
        'success'
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : `Unable to delete selected ${pageTitle.toLowerCase()}.`, 'error');
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6 animate-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{pageTitle}</h2>
          <p className="text-slate-500 text-sm">{pageDescription}</p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(event) => void handleImportFile(event)}
          />
          <button
            onClick={openCreateModal}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 rounded-lg text-sm font-semibold text-white hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20"
          >
            <Plus size={16} />
            {`New ${singularLabel}`}
          </button>
          <button
            onClick={handleImportClick}
            disabled={isImporting || isExporting}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            <Upload size={16} />
            {isImporting ? 'Importing...' : 'Import'}
          </button>
          <button
            onClick={() => setIsFilterOpen((prev) => !prev)}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Filter size={16} />
            {isFilterOpen ? 'Hide Filters' : 'Filters'}
          </button>
          <button
            onClick={() => void handleExport()}
            disabled={isImporting || isExporting}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            <Download size={16} />
            {isExporting ? 'Exporting...' : 'Export'}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {selectedClientIds.length > 0 && (
          <div className="px-4 sm:px-6 py-3 border-b border-slate-100 bg-blue-50/60 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-blue-900">
              {selectedClientIds.length} {singularLabel.toLowerCase()}
              {selectedClientIds.length === 1 ? '' : 's'} selected
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={bulkAction}
                onChange={(event) => setBulkAction(event.target.value)}
                className="px-4 py-2.5 bg-white border border-blue-100 rounded-xl text-sm text-slate-700 focus:ring-2 focus:ring-blue-600/20 outline-none"
              >
                <option value="">Apply action</option>
                <option value="delete">Delete selected</option>
              </select>
              <button
                type="button"
                onClick={() => void handleApplyBulkAction()}
                className="px-4 py-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Apply
              </button>
            </div>
          </div>
        )}
        {isFilterOpen && (
          <div className="px-4 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/60">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Contract Linkage</label>
                <select
                  value={contractLinkFilter}
                  onChange={(event) => setContractLinkFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">{`All ${pageTitle.toLowerCase()}`}</option>
                  <option value="with-contracts">With contracts</option>
                  <option value="without-contracts">Without contracts</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Contracts</label>
                <select
                  value={activeContractFilter}
                  onChange={(event) => setActiveContractFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">{`All ${pageTitle.toLowerCase()}`}</option>
                  <option value="has-active">Has active contracts</option>
                  <option value="no-active">No active contracts</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Review Date</label>
                <select
                  value={reviewDateFilter}
                  onChange={(event) => setReviewDateFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">{`All ${pageTitle.toLowerCase()}`}</option>
                  <option value="has-review-date">Has review date</option>
                  <option value="missing-review-date">Missing review date</option>
                </select>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                {`Filter ${pageTitle.toLowerCase()} by contract linkage, active contract presence, and latest review date availability.`}
              </p>
              <button
                type="button"
                onClick={() => {
                  setContractLinkFilter('');
                  setActiveContractFilter('');
                  setReviewDateFilter('');
                }}
                disabled={!contractLinkFilter && !activeContractFilter && !reviewDateFilter}
                className="text-xs font-bold text-blue-600 hover:text-blue-700 disabled:opacity-50"
              >
                Clear filters
              </button>
            </div>
          </div>
        )}
        <div className="p-4 border-b border-slate-100">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder={`Search ${pageTitle.toLowerCase()}...`}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 transition-all"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50 border-b border-slate-200">
                <th className="px-6 py-4">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    aria-label={`Select all visible ${pageTitle.toLowerCase()}`}
                  />
                </th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">{singularLabel}</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Contracts</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Active</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Total Value</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Latest Review Date</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tableMessage ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500">
                    {tableMessage}
                  </td>
                </tr>
              ) : (
                filteredClients.map((client) => (
                  <tr key={client.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-6 py-4">
                      <input
                        type="checkbox"
                        checked={selectedClientIds.includes(client.id)}
                        onChange={() => toggleClientSelection(client.id)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        aria-label={`Select ${client.name}`}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center">
                          <Building2 size={20} />
                        </div>
                        <span className="text-sm font-semibold text-slate-900">{client.name}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm font-semibold text-slate-700">{client.contractCount}</td>
                    <td className="px-6 py-4 text-sm font-semibold text-emerald-600">{client.activeCount}</td>
                    <td className="px-6 py-4 text-sm font-semibold text-slate-900">{formatCurrency(client.totalValue)}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">{client.latestReviewDate || 'Not set'}</td>
                    <td className="px-6 py-4 relative">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/contracts?search=${encodeURIComponent(client.name)}`)}
                          className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                        >
                          <ExternalLink size={18} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveMenu(activeMenu === client.id ? null : client.id)}
                          className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all"
                        >
                          <MoreVertical size={18} />
                        </button>
                      </div>
                      {activeMenu === client.id && (
                        <>
                          <div className="fixed inset-0 z-40" onClick={() => setActiveMenu(null)} />
                          <div className="absolute right-6 top-14 z-50 w-48 bg-white rounded-xl shadow-xl border border-slate-100 py-2 animate-in fade-in zoom-in-95 duration-200">
                            <button
                              onClick={() => {
                                const fullClient = clients.find((item) => item.id === client.id);
                                if (fullClient) {
                                  openEditModal(fullClient);
                                }
                                setActiveMenu(null);
                              }}
                              className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors text-left"
                            >
                              <Edit2 size={16} /> {`Edit ${singularLabel}`}
                            </button>
                            <div className="h-px bg-slate-100 my-1" />
                            <button
                              onClick={() => handleDeleteClient(client)}
                              disabled={client.contractCount > 0 || deletingClientId === client.id}
                              className="w-full flex items-center gap-3 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <Trash2 size={16} /> Delete
                            </button>
                          </div>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalState && typeof document !== 'undefined'
        ? createPortal(
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 px-4">
              <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-lg font-bold text-slate-900">
                {modalState.mode === 'edit' ? `Edit ${singularLabel}` : `New ${singularLabel}`}
              </h3>
                  <button
                    type="button"
                    onClick={() => setModalState(null)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="space-y-4 px-6 py-5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">{`${singularLabel} Name`}</label>
                    <input
                      type="text"
                      value={clientForm.name ?? ''}
                      onChange={(event) => setClientForm((prev) => ({ ...prev, name: event.target.value }))}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                      placeholder={isSuppliersMode ? 'e.g. Preferred Office Supplies' : 'e.g. Acme Corp'}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Address</label>
                    <textarea
                      rows={3}
                      value={clientForm.address ?? ''}
                      onChange={(event) => setClientForm((prev) => ({ ...prev, address: event.target.value }))}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all resize-none"
                      placeholder="Street, suburb, city, postal code"
                    />
                  </div>
                  <div className="rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-sm text-blue-700">
                    {isSuppliersMode
                      ? 'Supplier records are linked directly to contracts. Capture the supplier name and address here for selection and reporting.'
                      : `Contact people are managed in the Address Book module. When this ${singularLabel.toLowerCase()} is linked to a contract, its address-book contacts are linked automatically.`}
                  </div>
                </div>
                <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
                  <button
                    type="button"
                    onClick={() => setModalState(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveClient}
                    disabled={isSavingClient}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {isSavingClient ? 'Saving...' : modalState.mode === 'edit' ? 'Save Changes' : `Create ${singularLabel}`}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
