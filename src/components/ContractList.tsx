import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { 
  Filter, 
  MoreVertical, 
  ExternalLink, 
  Download,
  Upload,
  Calendar,
  Building2,
  Tag,
  Plus,
  FileText,
  Search,
  ChevronLeft,
  ChevronRight,
  Eye,
  Edit2,
  CheckCircle2,
  Trash2,
  Archive
} from 'lucide-react';
import { addDays, isValid, parseISO } from 'date-fns';
import { Contract } from '../types';
import {
  approveContract,
  archiveContract,
  createContract,
  deleteContract,
  fetchContracts,
  parseContractsWorkbook,
  unarchiveContract,
  updateContract,
} from '../lib/contracts';
import { fetchDepartments } from '../lib/departments';
import { fetchNotificationSettings } from '../lib/notifications';
import { cn, formatCurrency } from '../lib/utils';
import { useToast } from '../App';
import { contractStatusStyles, formatContractDateRange } from '../lib/contract-ui';
import { canAuthoriseContracts, getCurrentUserRole } from '../lib/auth';

const getNotificationContacts = (values?: string[], fallback?: string) => {
  const normalized = (values ?? [])
    .map((value) => value.trim())
    .filter(Boolean);

  if (normalized.length > 0) {
    return normalized;
  }

  if (fallback?.trim()) {
    return [fallback.trim()];
  }

  return [];
};

const getContractImportKey = (title?: string, partyName?: string) =>
  `${title?.trim().toLowerCase() ?? ''}::${partyName?.trim().toLowerCase() ?? ''}`;

type ContractListProps = {
  archivedMode?: boolean;
};

export function ContractList({ archivedMode = false }: ContractListProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [durationFilter, setDurationFilter] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const [selectedContractIds, setSelectedContractIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const currentUserRole = getCurrentUserRole();
  const userCanAuthorise = canAuthoriseContracts(currentUserRole);

  const loadContracts = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchContracts({ archived: archivedMode ? 'only' : 'exclude' });
      setContracts(data);
      setLoadError(null);
    } catch {
      setLoadError('Unable to load contracts.');
    } finally {
      setIsLoading(false);
    }
  }, [archivedMode]);

  useEffect(() => {
    void loadContracts();
    return () => {
      //
    };
  }, [loadContracts]);

  useEffect(() => {
    const querySearch = searchParams.get('search') ?? '';
    setSearchQuery(querySearch);
  }, [searchParams]);

  const dashboardFilter = searchParams.get('filter');
  const dashboardStatus = searchParams.get('status') ?? '';

  useEffect(() => {
    setStatusFilter(dashboardStatus);
  }, [dashboardStatus]);

  const dashboardFilterLabel = useMemo(() => {
    switch (dashboardFilter) {
      case 'all':
        return 'Total Contracts';
      case 'active':
        return 'Active Contracts';
      case 'expiring-soon':
        return 'Expiring Soon';
      case 'expired':
        return 'Expired Contracts';
      default:
        return null;
    }
  }, [dashboardFilter]);

  const dashboardStatusLabel = dashboardStatus ? `${dashboardStatus} Contracts` : null;

  const contractsForCurrentView = useMemo(
    () => contracts.filter((contract) => (archivedMode ? Boolean(contract.archivedAt) : !contract.archivedAt)),
    [archivedMode, contracts]
  );

  const departmentOptions = useMemo(
    () => Array.from(new Set(contractsForCurrentView.map((contract) => contract.departmentName).filter(Boolean))).sort(),
    [contractsForCurrentView]
  );

  const categoryOptions = useMemo(
    () => Array.from(new Set(contractsForCurrentView.map((contract) => contract.category).filter(Boolean))).sort(),
    [contractsForCurrentView]
  );

  const filteredContracts = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();
    const normalizedSearchCompact = normalizedSearch.replace(/[^a-z0-9]/g, '');
    const today = new Date();
    const expiringWindow = addDays(today, 30);

    return contractsForCurrentView.filter((contract) => {
      const formattedValue = formatCurrency(contract.value).toLowerCase();
      const formattedValueCompact = formattedValue.replace(/[^a-z0-9]/g, '');
      const formattedDuration = formatContractDateRange(contract.startDate, contract.endDate).toLowerCase();
      const formattedDurationCompact = formattedDuration.replace(/[^a-z0-9]/g, '');
      const normalizedStatus = contract.status.toLowerCase();
      const normalizedStatusCompact = normalizedStatus.replace(/[^a-z0-9]/g, '');

      const matchesSearch =
        normalizedSearch.length === 0 ||
        contract.title.toLowerCase().includes(normalizedSearch) ||
        contract.partyName.toLowerCase().includes(normalizedSearch) ||
        (contract.supplierName ?? '').toLowerCase().includes(normalizedSearch) ||
        (contract.departmentName ?? '').toLowerCase().includes(normalizedSearch) ||
        (contract.contractType ?? '').toLowerCase().includes(normalizedSearch) ||
        (contract.portfolio ?? '').toLowerCase().includes(normalizedSearch) ||
        contract.category.toLowerCase().includes(normalizedSearch) ||
        normalizedStatus.includes(normalizedSearch) ||
        normalizedStatusCompact.includes(normalizedSearchCompact) ||
        formattedValue.includes(normalizedSearch) ||
        formattedValueCompact.includes(normalizedSearchCompact) ||
        formattedDuration.includes(normalizedSearch) ||
        formattedDurationCompact.includes(normalizedSearchCompact);

      if (!matchesSearch) {
        return false;
      }

      if (statusFilter && contract.status !== statusFilter) {
        return false;
      }

      if (departmentFilter && (contract.departmentName ?? '') !== departmentFilter) {
        return false;
      }

      if (categoryFilter && contract.category !== categoryFilter) {
        return false;
      }

      if (durationFilter) {
        const durationLabel = formatContractDateRange(contract.startDate, contract.endDate).toLowerCase();

        if (durationFilter === 'open-ended' && contract.endDate) {
          return false;
        }

        if (durationFilter === 'has-end-date' && !contract.endDate) {
          return false;
        }

        if (durationFilter === 'current-year' && !durationLabel.includes(String(today.getFullYear()))) {
          return false;
        }
      }

      switch (dashboardFilter) {
        case 'all':
          return true;
        case 'active':
          return contract.status === 'Active';
        case 'expiring-soon': {
          if (!contract.endDate) return false;
          const endDate = parseISO(contract.endDate);
          return isValid(endDate) && endDate >= today && endDate <= expiringWindow;
        }
        case 'expired':
          return contract.status === 'Expired';
        default:
          return true;
      }
    });
  }, [categoryFilter, contractsForCurrentView, dashboardFilter, departmentFilter, durationFilter, searchQuery, statusFilter]);

  useEffect(() => {
    setSelectedContractIds((prev) => prev.filter((id) => contractsForCurrentView.some((contract) => contract.id === id)));
  }, [contractsForCurrentView]);

  const allVisibleSelected =
    filteredContracts.length > 0 && filteredContracts.every((contract) => selectedContractIds.includes(contract.id));

  const toggleContractSelection = (contractId: string) => {
    setSelectedContractIds((prev) =>
      prev.includes(contractId) ? prev.filter((id) => id !== contractId) : [...prev, contractId]
    );
  };

  const toggleSelectAllVisible = () => {
    setSelectedContractIds((prev) =>
      allVisibleSelected
        ? prev.filter((id) => !filteredContracts.some((contract) => contract.id === id))
        : Array.from(new Set([...prev, ...filteredContracts.map((contract) => contract.id)]))
    );
  };

  const closeMenu = useCallback(() => {
    setActiveMenu(null);
    setMenuPosition(null);
  }, []);

  const handleExport = () => {
    if (filteredContracts.length === 0) {
      showToast('No contracts available to export.', 'error');
      return;
    }

    setIsExporting(true);
    showToast('Preparing Excel export...');

    Promise.all([import('xlsx'), fetchNotificationSettings()])
      .then(([XLSX, notificationSettings]) => {
        const activeRecipients = (notificationSettings.recipients ?? []).filter(
          (recipient) => (recipient.isActive ?? true) && recipient.recipient.trim().length > 0
        );
        const maxDeadlineCount = filteredContracts.reduce(
          (max, contract) => Math.max(max, contract.notificationDays?.length ?? 0),
          0
        );
        const maxEmailCount = filteredContracts.reduce(
          (max, contract) =>
            Math.max(
              max,
              getNotificationContacts(contract.notificationEmails, contract.notificationEmail).length
            ),
          0
        );
        const maxPhoneCount = filteredContracts.reduce(
          (max, contract) =>
            Math.max(
              max,
              getNotificationContacts(contract.notificationPhones, contract.notificationPhone).length
            ),
          0
        );

        const recipientColumns = activeRecipients.reduce<Record<string, string>>((acc, recipient, index) => {
          const columnNumber = index + 1;
          acc[`Notification Recipient ${columnNumber} Channel`] = recipient.channel;
          acc[`Notification Recipient ${columnNumber}`] = recipient.recipient.trim();
          return acc;
        }, {});

        const rows = filteredContracts.map((contract) => {
          const notificationEmails = getNotificationContacts(
            contract.notificationEmails,
            contract.notificationEmail
          );
          const notificationPhones = getNotificationContacts(
            contract.notificationPhones,
            contract.notificationPhone
          );
          const deadlineColumns = Array.from({ length: maxDeadlineCount }).reduce<Record<string, string | number>>(
            (acc, _, index) => {
              const days = contract.notificationDays?.[index];
              acc[`Alert Deadline ${index + 1} (Days)`] = days ?? '';
              return acc;
            },
            {}
          );
          const notificationEmailColumns = Array.from({ length: maxEmailCount }).reduce<Record<string, string>>(
            (acc, _, index) => {
              acc[`Contract Notification Email ${index + 1}`] = notificationEmails[index] ?? '';
              return acc;
            },
            {}
          );
          const notificationPhoneColumns = Array.from({ length: maxPhoneCount }).reduce<Record<string, string>>(
            (acc, _, index) => {
              acc[`Contract Notification Phone ${index + 1}`] = notificationPhones[index] ?? '';
              return acc;
            },
            {}
          );

          return {
            'Contract ID': contract.id,
            'Contract Title': contract.title,
            Counterparty: contract.partyName,
            Supplier: contract.supplierName ?? '',
            'Sensitivity Level': contract.sensitivityLevel ?? 'Standard',
            Department: contract.departmentName ?? '',
            Type: contract.contractType ?? '',
            Category: contract.category,
            Portfolio: contract.portfolio ?? '',
            Status: contract.status,
            'Start Date': contract.startDate || '',
            'Review Date': contract.reviewDate || '',
            'End Date': contract.endDate || '',
            Duration: formatContractDateRange(contract.startDate, contract.endDate),
            Value: Number(contract.value) || 0,
            Description: contract.description ?? '',
            Tags: (contract.tags ?? []).join(', '),
            'Alert Deadline Days': (contract.notificationDays ?? []).join(', '),
            ...deadlineColumns,
            'Notification Emails': notificationEmails.join(', '),
            ...notificationEmailColumns,
            'Notification Phones': notificationPhones.join(', '),
            ...notificationPhoneColumns,
            ...recipientColumns,
          };
        });

        const worksheet = XLSX.utils.json_to_sheet(rows);
        const columns = [
          { wch: 12 },
          { wch: 36 },
          { wch: 32 },
          { wch: 28 },
          { wch: 18 },
          { wch: 22 },
          { wch: 24 },
          { wch: 18 },
          { wch: 18 },
          { wch: 18 },
          { wch: 14 },
          { wch: 14 },
          { wch: 14 },
          { wch: 28 },
          { wch: 16 },
          { wch: 40 },
          { wch: 30 },
          { wch: 20 },
          ...Array.from({ length: maxDeadlineCount }, () => ({ wch: 18 })),
          { wch: 34 },
          ...Array.from({ length: maxEmailCount }, () => ({ wch: 34 })),
          { wch: 24 },
          ...Array.from({ length: maxPhoneCount }, () => ({ wch: 24 })),
        ];
        activeRecipients.forEach(() => {
          columns.push({ wch: 22 });
          columns.push({ wch: 34 });
        });
        worksheet['!cols'] = columns;

        const valueColumnIndex = 14;
        const range = XLSX.utils.decode_range(worksheet['!ref'] ?? 'A1');
        for (let row = range.s.r + 1; row <= range.e.r; row += 1) {
          const cellAddress = XLSX.utils.encode_cell({ c: valueColumnIndex, r: row });
          if (worksheet[cellAddress]) {
            worksheet[cellAddress].t = 'n';
            worksheet[cellAddress].z = '"R" #,##0.00';
          }
        }

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Contracts');

        const today = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(workbook, `contracts-repository-${today}.xlsx`, { compression: true });
        showToast('Contract repository exported to Excel.', 'success');
      })
      .catch(() => {
        showToast('Unable to export contracts right now.', 'error');
      })
      .finally(() => {
        setIsExporting(false);
      });
  };

  const handleImportClick = () => {
    if (isImporting) return;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    showToast('Preparing contract import...');

    try {
      const departments = await fetchDepartments();
      const parsedWorkbook = await parseContractsWorkbook(file, departments);

      if (parsedWorkbook.rows.length === 0) {
        showToast(parsedWorkbook.errors[0] ?? 'No valid contract rows were found in that workbook.', 'error');
        return;
      }

      const existingContractsById = new Map(
        contracts.map((contract) => [contract.id, contract])
      );
      const existingContractsByKey = new Map(
        contracts.map((contract) => [getContractImportKey(contract.title, contract.partyName), contract])
      );
      const importErrors = [...parsedWorkbook.errors];
      let createdCount = 0;
      let updatedCount = 0;

      for (const row of parsedWorkbook.rows) {
        try {
          const contractKey = getContractImportKey(row.contract.title, row.contract.partyName);
          const matchedContract =
            existingContractsByKey.get(contractKey) ??
            (row.contractId ? existingContractsById.get(row.contractId) : undefined);

          if (matchedContract) {
            const updatedContract = await updateContract(matchedContract.id, row.contract);
            existingContractsById.set(updatedContract.id, updatedContract);
            existingContractsByKey.set(
              getContractImportKey(updatedContract.title, updatedContract.partyName),
              updatedContract
            );
            updatedCount += 1;
          } else {
            const createdContract = await createContract(row.contract);
            existingContractsById.set(createdContract.id, createdContract);
            existingContractsByKey.set(
              getContractImportKey(createdContract.title, createdContract.partyName),
              createdContract
            );
            createdCount += 1;
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unable to import this row.';
          importErrors.push(`Row ${row.rowNumber}: ${message}`);
        }
      }

      await loadContracts();

      const importedCount = createdCount + updatedCount;
      if (importedCount === 0) {
        showToast(importErrors[0] ?? 'No contracts were imported from that workbook.', 'error');
        return;
      }

      if (importErrors.length > 0) {
        showToast(
          `Imported ${importedCount} contracts (${updatedCount} updated, ${createdCount} created). ${importErrors.length} row${importErrors.length === 1 ? '' : 's'} failed. ${importErrors[0]}`,
          'error'
        );
        return;
      }

      showToast(
        `Imported ${importedCount} contracts successfully (${updatedCount} updated, ${createdCount} created).`,
        'success'
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to import contracts right now.';
      showToast(message, 'error');
    } finally {
      setIsImporting(false);
      event.target.value = '';
    }
  };

  const openContract = (id: string) => {
    navigate(`/contracts/${id}`);
    closeMenu();
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteContract(id);
      setContracts((prev) => prev.filter((contract) => contract.id !== id));
      showToast(`Contract ${id} deleted successfully`, 'success');
    } catch (error) {
      showToast('Unable to delete contract. Please try again.', 'error');
    } finally {
      closeMenu();
    }
  };

  const handleApprove = async (contract: Contract) => {
    try {
      const updated = await approveContract(contract.id);
      setContracts((prev) => prev.map((item) => (item.id === contract.id ? updated : item)));
      showToast(`Contract ${contract.title} approved successfully.`, 'success');
    } catch {
      showToast('Unable to approve contract right now.', 'error');
    } finally {
      closeMenu();
    }
  };

  const handleApplyBulkAction = async () => {
    if (!bulkAction || selectedContractIds.length === 0) {
      showToast('Select at least one contract and choose an action.', 'error');
      return;
    }

    const selectedContracts = contractsForCurrentView.filter((contract) => selectedContractIds.includes(contract.id));

    try {
      if (bulkAction === 'approve') {
        const approvableContracts = selectedContracts.filter((contract) => contract.status === 'Pending Approval');
        const skipped = selectedContracts.length - approvableContracts.length;

        if (approvableContracts.length === 0) {
          showToast('Only contracts in Pending Approval can be approved.', 'error');
          return;
        }

        const updatedContracts = await Promise.all(approvableContracts.map((contract) => approveContract(contract.id)));
        const updatedMap = new Map(updatedContracts.map((contract) => [contract.id, contract]));
        setContracts((prev) => prev.map((contract) => updatedMap.get(contract.id) ?? contract));
        showToast(
          `${updatedContracts.length} contract${updatedContracts.length === 1 ? '' : 's'} approved${skipped > 0 ? `, ${skipped} skipped` : ''}.`,
          'success'
        );
      } else if (bulkAction === 'pending-approval') {
        const pendingApprovalContracts = selectedContracts.filter((contract) => contract.status !== 'Pending Approval');
        const skipped = selectedContracts.length - pendingApprovalContracts.length;

        if (pendingApprovalContracts.length === 0) {
          showToast('The selected contracts are already in Pending Approval.', 'error');
          return;
        }

        const updatedContracts = await Promise.all(
          pendingApprovalContracts.map((contract) =>
            updateContract(contract.id, {
              ...contract,
              status: 'Pending Approval',
            })
          )
        );
        const updatedMap = new Map(updatedContracts.map((contract) => [contract.id, contract]));
        setContracts((prev) => prev.map((contract) => updatedMap.get(contract.id) ?? contract));
        showToast(
          `${updatedContracts.length} contract${updatedContracts.length === 1 ? '' : 's'} moved to Pending Approval${skipped > 0 ? `, ${skipped} skipped` : ''}.`,
          'success'
        );
      } else if (bulkAction === 'archive') {
        const activeContracts = selectedContracts.filter((contract) => !contract.archivedAt);

        if (activeContracts.length === 0) {
          showToast('The selected contracts are already archived.', 'error');
          return;
        }

        const updatedContracts = await Promise.all(activeContracts.map((contract) => archiveContract(contract.id)));
        const archivedIdSet = new Set(updatedContracts.map((contract) => contract.id));
        setContracts((prev) =>
          archivedMode
            ? prev.map((contract) => updatedContracts.find((updated) => updated.id === contract.id) ?? contract)
            : prev.filter((contract) => !archivedIdSet.has(contract.id))
        );
        showToast(
          `${updatedContracts.length} contract${updatedContracts.length === 1 ? '' : 's'} archived.`,
          'success'
        );
      } else if (bulkAction === 'unarchive') {
        const archivedContracts = selectedContracts.filter((contract) => Boolean(contract.archivedAt));

        if (archivedContracts.length === 0) {
          showToast('The selected contracts are not archived.', 'error');
          return;
        }

        const updatedContracts = await Promise.all(archivedContracts.map((contract) => unarchiveContract(contract.id)));
        const restoredIdSet = new Set(updatedContracts.map((contract) => contract.id));
        setContracts((prev) =>
          archivedMode
            ? prev.filter((contract) => !restoredIdSet.has(contract.id))
            : prev.map((contract) => updatedContracts.find((updated) => updated.id === contract.id) ?? contract)
        );
        showToast(
          `${updatedContracts.length} contract${updatedContracts.length === 1 ? '' : 's'} restored from archive.`,
          'success'
        );
      } else if (bulkAction === 'delete') {
        await Promise.all(selectedContracts.map((contract) => deleteContract(contract.id)));
        const selectedIdSet = new Set(selectedContractIds);
        setContracts((prev) => prev.filter((contract) => !selectedIdSet.has(contract.id)));
        showToast(`${selectedContracts.length} contract${selectedContracts.length === 1 ? '' : 's'} deleted.`, 'success');
      }

      setSelectedContractIds([]);
      setBulkAction('');
      closeMenu();
    } catch {
      showToast('Unable to apply the selected bulk action.', 'error');
    }
  };

  const handleMenuToggle = (id: string, event: React.MouseEvent<HTMLButtonElement>) => {
    if (activeMenu === id) {
      closeMenu();
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 192;
    const menuHeight = 148;
    let left = rect.right - menuWidth;
    let top = rect.bottom + 8;

    if (left < 8) left = 8;
    if (left + menuWidth > window.innerWidth - 8) {
      left = window.innerWidth - menuWidth - 8;
    }
    if (top + menuHeight > window.innerHeight - 8) {
      top = rect.top - menuHeight - 8;
    }
    if (top < 8) top = 8;

    setActiveMenu(id);
    setMenuPosition({ top, left });
  };

  useEffect(() => {
    if (!activeMenu) return;
    const handleScroll = () => closeMenu();
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [activeMenu, closeMenu]);

  const activeContract = useMemo(() => {
    if (!activeMenu) return null;
    return contracts.find((contract) => contract.id === activeMenu) ?? null;
  }, [activeMenu, contracts]);

  const tableMessage = isLoading
    ? 'Loading contracts...'
    : loadError
      ? loadError
      : filteredContracts.length === 0
        ? searchQuery || statusFilter || departmentFilter || categoryFilter || durationFilter || dashboardFilterLabel || dashboardStatusLabel
          ? `No ${archivedMode ? 'archived ' : ''}contracts match your current search or filters.`
          : archivedMode
            ? 'No archived contracts yet.'
            : 'No contracts yet. Create one to get started.'
        : null;

  const hasActiveFilters = Boolean(
    statusFilter || departmentFilter || categoryFilter || durationFilter || dashboardFilterLabel || dashboardStatusLabel
  );

  return (
    <div className="p-4 sm:p-8 space-y-6 animate-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{archivedMode ? 'Contract Archive' : 'Contracts Repository'}</h2>
          <p className="text-slate-500 text-sm">
            {archivedMode
              ? 'Review archived contracts and restore records when they need to return to active tracking.'
              : dashboardStatusLabel
              ? `Showing ${dashboardStatusLabel.toLowerCase()} from the dashboard status distribution.`
              : dashboardFilterLabel
              ? `Showing ${dashboardFilterLabel.toLowerCase()} from the dashboard summary.`
              : 'Manage and track all organizational legal documents.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={handleImportFile}
          />
          {!archivedMode && (
            <button 
              onClick={() => navigate('/contracts/new')}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 rounded-lg text-sm font-semibold text-white hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20"
            >
              <Plus size={16} />
              New Contract
            </button>
          )}
          <button
            onClick={handleImportClick}
            disabled={isImporting || isExporting}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            <Upload size={16} />
            {isImporting ? 'Importing...' : 'Import'}
          </button>
          <button 
            onClick={() => setIsFilterOpen((prev) => !prev)}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Filter size={16} />
            {isFilterOpen ? 'Hide Filters' : 'Filters'}
          </button>
          <button 
            onClick={handleExport}
            disabled={isExporting || isImporting}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            {isExporting ? <Plus size={16} className="animate-spin" /> : <Download size={16} />}
            Export
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-visible relative">
        {selectedContractIds.length > 0 && (
          <div className="px-4 sm:px-6 py-3 border-b border-slate-100 bg-blue-50/60 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-blue-900">
              {selectedContractIds.length} contract{selectedContractIds.length === 1 ? '' : 's'} selected
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={bulkAction}
                onChange={(event) => setBulkAction(event.target.value)}
                className="px-4 py-2.5 bg-white border border-blue-100 rounded-xl text-sm text-slate-700 focus:ring-2 focus:ring-blue-600/20 outline-none"
              >
                <option value="">Apply action</option>
                {archivedMode ? (
                  <>
                    <option value="unarchive">Restore selected</option>
                    <option value="delete">Delete selected</option>
                  </>
                ) : (
                  <>
                    <option value="archive">Archive selected</option>
                    <option value="pending-approval">Move to Pending Approval</option>
                    {userCanAuthorise && <option value="approve">Approve selected</option>}
                    <option value="delete">Delete selected</option>
                  </>
                )}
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
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Status</label>
                <select
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value);
                    if (dashboardStatus) {
                      const nextParams = new URLSearchParams(searchParams);
                      nextParams.delete('status');
                      setSearchParams(nextParams);
                    }
                  }}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">All statuses</option>
                  <option value="Active">Active</option>
                  <option value="Pending Approval">Pending Approval</option>
                  <option value="Draft">Draft</option>
                  <option value="Expired">Expired</option>
                  <option value="Terminated">Terminated</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Department</label>
                <select
                  value={departmentFilter}
                  onChange={(event) => setDepartmentFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">All departments</option>
                  {departmentOptions.map((department) => (
                    <option key={department} value={department}>
                      {department}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Category</label>
                <select
                  value={categoryFilter}
                  onChange={(event) => setCategoryFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">All categories</option>
                  {categoryOptions.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Duration</label>
                <select
                  value={durationFilter}
                  onChange={(event) => setDurationFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">All durations</option>
                  <option value="has-end-date">Has end date</option>
                  <option value="open-ended">Open-ended</option>
                  <option value="current-year">Matches current year</option>
                </select>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                {archivedMode
                  ? 'Filter archived contracts by workflow status, department, category, and duration shape.'
                  : 'Filter by workflow status, department, category, and duration shape.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('');
                  setDepartmentFilter('');
                  setCategoryFilter('');
                  setDurationFilter('');
                  if (dashboardStatus) {
                    const nextParams = new URLSearchParams(searchParams);
                    nextParams.delete('status');
                    setSearchParams(nextParams);
                  }
                }}
                className="text-xs font-bold text-blue-600 hover:text-blue-700 disabled:opacity-50"
                disabled={!statusFilter && !departmentFilter && !categoryFilter && !durationFilter}
              >
                Clear filters
              </button>
            </div>
          </div>
        )}
        {dashboardFilterLabel && (
          <div className="px-4 sm:px-6 py-3 border-b border-slate-100 bg-blue-50/60 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-blue-900">
              Filter: {dashboardFilterLabel}
            </p>
            <button
              onClick={() => {
                const nextParams = new URLSearchParams(searchParams);
                nextParams.delete('filter');
                setSearchParams(nextParams);
              }}
              className="text-xs font-bold text-blue-600 hover:text-blue-700"
            >
              Clear filter
            </button>
          </div>
        )}
        {!dashboardFilterLabel && dashboardStatusLabel && (
          <div className="px-4 sm:px-6 py-3 border-b border-slate-100 bg-blue-50/60 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-blue-900">
              Filter: {dashboardStatusLabel}
            </p>
            <button
              onClick={() => {
                const nextParams = new URLSearchParams(searchParams);
                nextParams.delete('status');
                setSearchParams(nextParams);
              }}
              className="text-xs font-bold text-blue-600 hover:text-blue-700"
            >
              Clear filter
            </button>
          </div>
        )}
        {!archivedMode && dashboardFilter === 'expired' && (
          <div className="px-4 sm:px-6 py-4 border-b border-slate-100 bg-amber-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-amber-900">Archive cleanup recommended</p>
              <p className="text-xs text-amber-800 mt-1">
                Review expired contracts and archive records that no longer need active tracking.
              </p>
            </div>
            <button
              onClick={() => showToast('Archive cleanup workflow can be added next.', 'success')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-amber-200 bg-white text-sm font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
            >
              <Archive size={16} />
              Archive Cleanup
            </button>
          </div>
        )}
        <div className="p-4 border-b border-slate-100">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text" 
              placeholder={archivedMode ? 'Search archived contracts, clients, or suppliers...' : 'Search contracts, parties...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onBlur={() => {
                const nextParams = new URLSearchParams(searchParams);
                if (searchQuery.trim()) {
                  nextParams.set('search', searchQuery.trim());
                } else {
                  nextParams.delete('search');
                }
                setSearchParams(nextParams);
              }}
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border-none rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 transition-all"
            />
          </div>
        </div>

        <div className="overflow-x-auto overflow-y-visible">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50 border-b border-slate-200">
                <th className="px-6 py-4">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    aria-label="Select all visible contracts"
                  />
                </th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Contract Details</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Client / Suppliers</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Duration</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Value</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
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
                filteredContracts.map((contract) => (
                  <tr
                    key={contract.id}
                    onClick={() => navigate(`/contracts/${contract.id}`)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        navigate(`/contracts/${contract.id}`);
                      }
                    }}
                    tabIndex={0}
                    className="cursor-pointer hover:bg-slate-50/50 transition-colors group focus:outline-none focus:bg-slate-50/70"
                  >
                    <td
                      className="px-6 py-4"
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={selectedContractIds.includes(contract.id)}
                        onChange={() => toggleContractSelection(contract.id)}
                        onClick={(event) => event.stopPropagation()}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        aria-label={`Select ${contract.title}`}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center">
                          <FileText size={20} />
                        </div>
                        <div>
                          <p className="text-sm font-bold uppercase text-slate-900 group-hover:text-blue-600 transition-colors">
                            {contract.title}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            <Tag size={12} className="text-slate-400" />
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">
                              {contract.category}
                            </span>
                            {contract.departmentName && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">
                                  {contract.departmentName}
                                </span>
                              </>
                            )}
                            {contract.contractType && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">
                                  {contract.contractType}
                                </span>
                              </>
                            )}
                            {contract.portfolio && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">
                                  {contract.portfolio}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <Building2 size={14} className="text-slate-400" />
                          <span className="text-sm font-medium text-slate-600">{contract.clientName || contract.partyName}</span>
                        </div>
                        {contract.supplierName && (
                          <div className="flex items-center gap-2">
                            <Building2 size={14} className="text-slate-400" />
                            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
                              Supplier: {contract.supplierName}
                            </span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Calendar size={14} />
                        <span>{formatContractDateRange(contract.startDate, contract.endDate)}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-sm font-bold text-slate-900">
                        {formatCurrency(contract.value)}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={cn(
                        "px-2.5 py-1 rounded-full text-[10px] font-bold border uppercase tracking-wide",
                        contractStatusStyles[contract.status]
                      )}>
                        {contract.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right relative">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          onClick={(event) => {
                            event.stopPropagation();
                            navigate(`/contracts/${contract.id}`);
                          }}
                          className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                        >
                          <ExternalLink size={18} />
                        </button>
                      <button 
                        onClick={(event) => {
                          event.stopPropagation();
                          handleMenuToggle(contract.id, event);
                        }}
                        className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all"
                      >
                        <MoreVertical size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
            </tbody>
          </table>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 flex items-center justify-between">
          <p className="text-xs text-slate-500 font-medium">
            Showing {filteredContracts.length} of {contractsForCurrentView.length} {archivedMode ? 'archived ' : ''}contracts
            {hasActiveFilters ? ' with filters applied' : ''}
          </p>
          <div className="flex gap-2">
            <button 
              onClick={() => showToast('Already on first page')}
              className="p-2 border border-slate-200 rounded-lg text-slate-400 hover:bg-slate-50 transition-colors"
            >
              <ChevronLeft size={18} />
            </button>
            <button 
              onClick={() => showToast('No more pages')}
              className="p-2 border border-slate-200 rounded-lg text-slate-400 hover:bg-slate-50 transition-colors"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </div>

      {activeMenu && menuPosition && activeContract && typeof document !== 'undefined'
        ? createPortal(
            <>
              <div className="fixed inset-0 z-40" onClick={closeMenu} />
              <div
                className="fixed z-50 w-48 bg-white rounded-xl shadow-xl border border-slate-100 py-2 animate-in fade-in zoom-in-95 duration-200"
                style={{ top: menuPosition.top, left: menuPosition.left }}
              >
                <button onClick={() => openContract(activeContract.id)} className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors text-left">
                  <Eye size={16} /> View Details
                </button>
                {!archivedMode && (
                  <button onClick={() => {
                    navigate(`/contracts/${activeContract.id}/edit`);
                    closeMenu();
                  }} className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors text-left">
                    <Edit2 size={16} /> Edit Contract
                  </button>
                )}
                {userCanAuthorise && activeContract.status === 'Pending Approval' && (
                  <button
                    onClick={() => handleApprove(activeContract)}
                    className="w-full flex items-center gap-3 px-4 py-2 text-sm text-emerald-700 hover:bg-emerald-50 transition-colors text-left"
                  >
                    <CheckCircle2 size={16} /> Approve Contract
                  </button>
                )}
                {archivedMode ? (
                  <button
                    onClick={async () => {
                      try {
                        await unarchiveContract(activeContract.id);
                        setContracts((prev) => prev.filter((contract) => contract.id !== activeContract.id));
                        showToast(`Contract ${activeContract.title} restored from archive.`, 'success');
                      } catch {
                        showToast('Unable to restore contract right now.', 'error');
                      } finally {
                        closeMenu();
                      }
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2 text-sm text-blue-700 hover:bg-blue-50 transition-colors text-left"
                  >
                    <Archive size={16} /> Restore Contract
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      try {
                        await archiveContract(activeContract.id);
                        setContracts((prev) => prev.filter((contract) => contract.id !== activeContract.id));
                        showToast(`Contract ${activeContract.title} archived successfully.`, 'success');
                      } catch {
                        showToast('Unable to archive contract right now.', 'error');
                      } finally {
                        closeMenu();
                      }
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2 text-sm text-amber-700 hover:bg-amber-50 transition-colors text-left"
                  >
                    <Archive size={16} /> Archive Contract
                  </button>
                )}
                <div className="h-px bg-slate-100 my-1" />
                <button onClick={() => handleDelete(activeContract.id)} className="w-full flex items-center gap-3 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors text-left">
                  <Trash2 size={16} /> Delete
                </button>
              </div>
            </>,
            document.body
          )
        : null}
    </div>
  );
}
