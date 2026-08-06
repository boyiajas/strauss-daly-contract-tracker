import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Bell,
  Calendar,
  Edit2,
  FileText,
  Mail,
  MoreVertical,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { useToast } from '../App';
import { getCurrentSessionUser } from '../lib/auth';
import { sendTestNotification } from '../lib/notifications';
import { createTender, deleteTender, fetchTenders, updateTender } from '../lib/tenders';
import { cn } from '../lib/utils';
import { Tender } from '../types';

type TenderModalState = {
  mode: 'create' | 'edit';
  tender?: Tender;
};

const defaultTenderNotificationDays = [30, 14, 7];

const ensureContactInputs = (values?: string[], fallback?: string) => {
  if (values && values.length > 0) {
    return values.map((value) => value ?? '');
  }

  if (fallback?.trim()) {
    return [fallback.trim()];
  }

  return [''];
};

const tenderStatusStyles: Record<Tender['status'], string> = {
  Planned: 'bg-slate-100 text-slate-700 border-slate-200',
  Open: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  Submitted: 'bg-blue-50 text-blue-700 border-blue-100',
  Awarded: 'bg-violet-50 text-violet-700 border-violet-100',
  Closed: 'bg-amber-50 text-amber-700 border-amber-100',
};

export function TenderManagement() {
  const { showToast } = useToast();
  const currentSessionUser = getCurrentSessionUser();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tenders, setTenders] = useState<Tender[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [modalState, setModalState] = useState<TenderModalState | null>(null);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isTestingNotification, setIsTestingNotification] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [removedDocumentPaths, setRemovedDocumentPaths] = useState<string[]>([]);
  const [customDeadline, setCustomDeadline] = useState('');
  const [isAddingDeadline, setIsAddingDeadline] = useState(false);
  const [selectedTenderIds, setSelectedTenderIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [tenderForm, setTenderForm] = useState<Partial<Tender>>({
    name: '',
    importantDate: '',
    status: 'Planned',
    description: '',
    notificationDays: [...defaultTenderNotificationDays],
    notificationEmails: [''],
    notificationPhones: [''],
  });

  useEffect(() => {
    let isActive = true;
    setIsLoading(true);
    fetchTenders()
      .then((data) => {
        if (!isActive) return;
        setTenders(data);
        setLoadError(null);
      })
      .catch(() => {
        if (!isActive) return;
        setLoadError('Unable to load tenders.');
      })
      .finally(() => {
        if (!isActive) return;
        setIsLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, []);

  const filteredTenders = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    if (!normalized) return tenders;

    return tenders.filter((tender) =>
      [
        tender.name,
        tender.status,
        tender.description ?? '',
        tender.importantDate,
        ...(tender.notificationEmails ?? []),
        ...(tender.notificationPhones ?? []),
      ]
        .join(' ')
        .toLowerCase()
        .includes(normalized)
    );
  }, [searchQuery, tenders]);

  useEffect(() => {
    setSelectedTenderIds((prev) => prev.filter((id) => tenders.some((tender) => tender.id === id)));
  }, [tenders]);

  const allVisibleSelected =
    filteredTenders.length > 0 && filteredTenders.every((tender) => selectedTenderIds.includes(tender.id));

  const toggleTenderSelection = (tenderId: string) => {
    setSelectedTenderIds((prev) => (prev.includes(tenderId) ? prev.filter((id) => id !== tenderId) : [...prev, tenderId]));
  };

  const toggleSelectAllVisible = () => {
    setSelectedTenderIds((prev) =>
      allVisibleSelected
        ? prev.filter((id) => !filteredTenders.some((tender) => tender.id === id))
        : Array.from(new Set([...prev, ...filteredTenders.map((tender) => tender.id)]))
    );
  };

  const emptyMessage = isLoading
    ? 'Loading tenders...'
    : loadError
      ? loadError
      : filteredTenders.length === 0
        ? searchQuery
          ? 'No tenders match your search.'
          : 'No tenders have been captured yet.'
        : null;

  const openCreateModal = () => {
    setTenderForm({
      name: '',
      importantDate: '',
      status: 'Planned',
      description: '',
      notificationDays: [...defaultTenderNotificationDays],
      notificationEmails: [''],
      notificationPhones: [''],
    });
    setSelectedFiles([]);
    setRemovedDocumentPaths([]);
    setCustomDeadline('');
    setIsAddingDeadline(false);
    setModalState({ mode: 'create' });
  };

  const openEditModal = (tender: Tender) => {
    const notificationEmails = ensureContactInputs(
      tender.notificationEmails,
      tender.notificationEmail
    );
    const notificationPhones = ensureContactInputs(
      tender.notificationPhones,
      tender.notificationPhone
    );

    setTenderForm({
      ...tender,
      notificationDays:
        tender.notificationDays && tender.notificationDays.length > 0
          ? tender.notificationDays
          : [...defaultTenderNotificationDays],
      notificationEmails,
      notificationPhones,
      notificationEmail: notificationEmails.find((value) => value.trim()) || undefined,
      notificationPhone: notificationPhones.find((value) => value.trim()) || undefined,
    });
    setSelectedFiles([]);
    setRemovedDocumentPaths([]);
    setCustomDeadline('');
    setIsAddingDeadline(false);
    setModalState({ mode: 'edit', tender });
    setActiveMenu(null);
  };

  const handleNotificationEmailChange = (index: number, value: string) => {
    setTenderForm((prev) => {
      const notificationEmails = [...ensureContactInputs(prev.notificationEmails, prev.notificationEmail)];
      notificationEmails[index] = value;
      return {
        ...prev,
        notificationEmails,
        notificationEmail: notificationEmails.find((item) => item.trim()) || undefined,
      };
    });
  };

  const handleAddNotificationEmail = () => {
    setTenderForm((prev) => ({
      ...prev,
      notificationEmails: [...ensureContactInputs(prev.notificationEmails, prev.notificationEmail), ''],
    }));
  };

  const handleRemoveNotificationEmail = (index: number) => {
    setTenderForm((prev) => {
      const current = [...ensureContactInputs(prev.notificationEmails, prev.notificationEmail)];
      const notificationEmails = current.filter((_, itemIndex) => itemIndex !== index);
      const nextEmails = notificationEmails.length > 0 ? notificationEmails : [''];
      return {
        ...prev,
        notificationEmails: nextEmails,
        notificationEmail: nextEmails.find((item) => item.trim()) || undefined,
      };
    });
  };

  const handleNotificationPhoneChange = (index: number, value: string) => {
    setTenderForm((prev) => {
      const notificationPhones = [...ensureContactInputs(prev.notificationPhones, prev.notificationPhone)];
      notificationPhones[index] = value;
      return {
        ...prev,
        notificationPhones,
        notificationPhone: notificationPhones.find((item) => item.trim()) || undefined,
      };
    });
  };

  const handleAddNotificationPhone = () => {
    setTenderForm((prev) => ({
      ...prev,
      notificationPhones: [...ensureContactInputs(prev.notificationPhones, prev.notificationPhone), ''],
    }));
  };

  const handleRemoveNotificationPhone = (index: number) => {
    setTenderForm((prev) => {
      const current = [...ensureContactInputs(prev.notificationPhones, prev.notificationPhone)];
      const notificationPhones = current.filter((_, itemIndex) => itemIndex !== index);
      const nextPhones = notificationPhones.length > 0 ? notificationPhones : [''];
      return {
        ...prev,
        notificationPhones: nextPhones,
        notificationPhone: nextPhones.find((item) => item.trim()) || undefined,
      };
    });
  };

  const handleAddCurrentUserNotificationEmail = () => {
    const currentUserEmail = currentSessionUser?.email?.trim();
    if (!currentUserEmail) {
      showToast('The current user does not have an email address available to add.', 'error');
      return;
    }

    setTenderForm((prev) => {
      const current = [...ensureContactInputs(prev.notificationEmails, prev.notificationEmail)];
      const normalizedCurrent = current.map((item) => item.trim().toLowerCase()).filter(Boolean);

      if (normalizedCurrent.includes(currentUserEmail.toLowerCase())) {
        showToast('Your email is already included in the notification list.', 'error');
        return prev;
      }

      const blankIndex = current.findIndex((item) => item.trim().length === 0);
      const notificationEmails =
        blankIndex >= 0
          ? current.map((item, index) => (index === blankIndex ? currentUserEmail : item))
          : [...current, currentUserEmail];

      showToast('Your email was added to the tender notifications.', 'success');

      return {
        ...prev,
        notificationEmails,
        notificationEmail: notificationEmails.find((item) => item.trim()) || undefined,
      };
    });
  };

  const handleFileUpload = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/msword',
      'image/png',
    ];

    for (const file of files) {
      if (!allowedTypes.includes(file.type)) {
        showToast('Upload PDF, DOC, DOCX, or PNG files only.', 'error');
        event.target.value = '';
        return;
      }

      if (file.size > 10 * 1024 * 1024) {
        showToast('Each document must be 10MB or smaller.', 'error');
        event.target.value = '';
        return;
      }
    }

    setSelectedFiles((prev) => {
      const existingKeys = new Set(prev.map((file) => `${file.name}-${file.size}-${file.lastModified}`));
      const deduped = files.filter((file) => !existingKeys.has(`${file.name}-${file.size}-${file.lastModified}`));
      return [...prev, ...deduped];
    });
    showToast(`${files.length} tender document${files.length === 1 ? '' : 's'} selected for upload.`, 'success');
    event.target.value = '';
  };

  const handleRemoveSelectedFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, fileIndex) => fileIndex !== index));
  };

  const handleRemoveExistingDocument = (path: string) => {
    setRemovedDocumentPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setTenderForm((prev) => ({
      ...prev,
      documents: (prev.documents ?? []).filter((document) => document.path !== path),
    }));
  };

  const handleTestNotification = async () => {
    const recipient =
      ensureContactInputs(tenderForm.notificationEmails, tenderForm.notificationEmail).find((value) => value.trim()) ||
      currentSessionUser?.email;

    setIsTestingNotification(true);
    showToast('Sending test notification...');

    try {
      await sendTestNotification({
        recipient,
        subject: tenderForm.name?.trim()
          ? `Test notification for tender: ${tenderForm.name.trim()}`
          : 'Test notification for tender draft',
        actionPath: '/tenders',
        actionLabel: 'Open Tender',
      });
      showToast('Test notification sent successfully.', 'success');
    } catch {
      showToast('Unable to send test notification.', 'error');
    } finally {
      setIsTestingNotification(false);
    }
  };

  const handleAddDeadline = () => {
    const days = Number(customDeadline);
    if (!Number.isInteger(days) || days <= 0) {
      showToast('Enter a valid number of days greater than zero.', 'error');
      return;
    }

    if (tenderForm.notificationDays?.includes(days)) {
      showToast('That reminder window already exists.', 'error');
      return;
    }

    setTenderForm((prev) => ({
      ...prev,
      notificationDays: Array.from(new Set([...(prev.notificationDays ?? []), days])).sort((a, b) => b - a),
    }));
    setCustomDeadline('');
    setIsAddingDeadline(false);
  };

  const handleRemoveDeadline = (days: number) => {
    setTenderForm((prev) => ({
      ...prev,
      notificationDays: (prev.notificationDays ?? []).filter((item) => item !== days),
    }));
  };

  const handleSaveTender = async () => {
    if (isSaving) return;

    const name = tenderForm.name?.trim() ?? '';
    const importantDate = tenderForm.importantDate?.trim() ?? '';

    if (!name || !importantDate) {
      showToast('Tender name and important date are required.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      if (modalState?.mode === 'edit' && modalState.tender) {
        const updated = await updateTender(modalState.tender.id, tenderForm, selectedFiles, removedDocumentPaths);
        setTenders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        showToast('Tender updated successfully.', 'success');
      } else {
        const created = await createTender(tenderForm, selectedFiles, removedDocumentPaths);
        setTenders((prev) => [...prev, created].sort((a, b) => a.importantDate.localeCompare(b.importantDate)));
        showToast('Tender created successfully.', 'success');
      }
      setModalState(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save tender.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTender = async (tender: Tender) => {
    try {
      await deleteTender(tender.id);
      setTenders((prev) => prev.filter((item) => item.id !== tender.id));
      showToast('Tender deleted successfully.', 'success');
    } catch {
      showToast('Unable to delete tender.', 'error');
    } finally {
      setActiveMenu(null);
    }
  };

  const handleApplyBulkAction = async () => {
    if (!bulkAction || selectedTenderIds.length === 0) {
      showToast('Select at least one tender and choose an action.', 'error');
      return;
    }

    const selectedTenders = tenders.filter((tender) => selectedTenderIds.includes(tender.id));

    try {
      if (bulkAction === 'close') {
        const updatedTenders = await Promise.all(
          selectedTenders.map((tender) => updateTender(tender.id, { ...tender, status: 'Closed' }))
        );
        const updatedMap = new Map(updatedTenders.map((tender) => [tender.id, tender]));
        setTenders((prev) => prev.map((tender) => updatedMap.get(tender.id) ?? tender));
        showToast(`${updatedTenders.length} tender${updatedTenders.length === 1 ? '' : 's'} closed.`, 'success');
      } else if (bulkAction === 'delete') {
        await Promise.all(selectedTenders.map((tender) => deleteTender(tender.id)));
        const selectedIdSet = new Set(selectedTenderIds);
        setTenders((prev) => prev.filter((tender) => !selectedIdSet.has(tender.id)));
        showToast(`${selectedTenders.length} tender${selectedTenders.length === 1 ? '' : 's'} deleted.`, 'success');
      }

      setSelectedTenderIds([]);
      setBulkAction('');
      setActiveMenu(null);
    } catch {
      showToast('Unable to apply the selected bulk action.', 'error');
    }
  };

  const getDueLabel = (importantDate: string) => {
    const days = differenceInCalendarDays(parseISO(importantDate), new Date());
    if (Number.isNaN(days)) return 'Date unavailable';
    if (days < 0) return `Passed ${Math.abs(days)} days ago`;
    if (days === 0) return 'Due today';
    return `${days} days remaining`;
  };

  return (
    <div className="p-4 sm:p-8 space-y-6 animate-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Tenders</h2>
          <p className="text-slate-500 text-sm">Track tender opportunities, important dates, and reminder contacts.</p>
        </div>
        <button
          onClick={openCreateModal}
          className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 rounded-lg text-sm font-semibold text-white hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20"
        >
          <Plus size={16} />
          New Tender
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {selectedTenderIds.length > 0 && (
          <div className="px-4 sm:px-6 py-3 border-b border-slate-100 bg-blue-50/60 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-blue-900">
              {selectedTenderIds.length} tender{selectedTenderIds.length === 1 ? '' : 's'} selected
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={bulkAction}
                onChange={(event) => setBulkAction(event.target.value)}
                className="px-4 py-2.5 bg-white border border-blue-100 rounded-xl text-sm text-slate-700 focus:ring-2 focus:ring-blue-600/20 outline-none"
              >
                <option value="">Apply action</option>
                <option value="close">Close selected</option>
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
        <div className="p-4 border-b border-slate-100">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Search tenders, dates, statuses, or notifications..."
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
                    aria-label="Select all visible tenders"
                  />
                </th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Tender Details</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Important Date</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Reminder Windows</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Notifications</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {emptyMessage ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500">
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                filteredTenders.map((tender) => (
                  <tr key={tender.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-6 py-4">
                      <input
                        type="checkbox"
                        checked={selectedTenderIds.includes(tender.id)}
                        onChange={() => toggleTenderSelection(tender.id)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        aria-label={`Select ${tender.name}`}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-slate-900">{tender.name}</p>
                        <p className="text-xs text-slate-500">
                          {tender.description?.trim() || 'No tender description captured yet.'}
                        </p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-sm font-semibold text-slate-900">{format(parseISO(tender.importantDate), 'dd MMM yyyy')}</p>
                      <p className="mt-1 text-xs text-slate-500">{getDueLabel(tender.importantDate)}</p>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-2">
                        {(tender.notificationDays?.length ? [...tender.notificationDays].sort((a, b) => b - a) : []).map((days) => (
                          <span
                            key={`${tender.id}-days-${days}`}
                            className="rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700"
                          >
                            {days} days
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-xs font-semibold text-slate-500">
                        {(tender.notificationEmails?.length ?? 0) + (tender.notificationPhones?.length ?? 0)} channel(s)
                      </p>
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em]',
                          tenderStatusStyles[tender.status]
                        )}
                      >
                        {tender.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 relative">
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => setActiveMenu(activeMenu === tender.id ? null : tender.id)}
                          className="p-2 text-slate-400 hover:bg-slate-50 rounded-lg"
                        >
                          <MoreVertical size={18} />
                        </button>
                        {activeMenu === tender.id && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setActiveMenu(null)} />
                            <div className="absolute right-6 top-14 w-48 bg-white rounded-xl shadow-xl border border-slate-100 py-2 z-50 animate-in fade-in zoom-in-95 duration-200">
                              <button
                                onClick={() => openEditModal(tender)}
                                className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors text-left"
                              >
                                <Edit2 size={16} /> Edit Tender
                              </button>
                              <div className="h-px bg-slate-100 my-1" />
                              <button
                                onClick={() => void handleDeleteTender(tender)}
                                className="w-full flex items-center gap-3 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors text-left"
                              >
                                <Trash2 size={16} /> Delete
                              </button>
                            </div>
                          </>
                        )}
                      </div>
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
            <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-900/50 px-4 py-10">
              <div className="flex min-h-full items-start justify-center">
                <div className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                    <h3 className="text-lg font-bold text-slate-900">
                      {modalState.mode === 'edit' ? 'Edit Tender' : 'New Tender'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setModalState(null)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="grid gap-8 px-6 py-5 lg:grid-cols-[minmax(0,1.35fr)_360px]">
                    <div className="space-y-5">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Tender Name</label>
                        <input
                          type="text"
                          value={tenderForm.name ?? ''}
                          onChange={(event) => setTenderForm((prev) => ({ ...prev, name: event.target.value }))}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                          placeholder="e.g. Municipal Legal Services Tender"
                        />
                      </div>

                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Important Date</label>
                          <input
                            type="date"
                            value={tenderForm.importantDate ?? ''}
                            onChange={(event) => setTenderForm((prev) => ({ ...prev, importantDate: event.target.value }))}
                            className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Status</label>
                          <select
                            value={tenderForm.status ?? 'Planned'}
                            onChange={(event) => setTenderForm((prev) => ({ ...prev, status: event.target.value as Tender['status'] }))}
                            className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                          >
                            <option value="Planned">Planned</option>
                            <option value="Open">Open</option>
                            <option value="Submitted">Submitted</option>
                            <option value="Awarded">Awarded</option>
                            <option value="Closed">Closed</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Description</label>
                        <textarea
                          rows={6}
                          value={tenderForm.description ?? ''}
                          onChange={(event) => setTenderForm((prev) => ({ ...prev, description: event.target.value }))}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all resize-none"
                          placeholder="Capture key tender notes, issuing body, or submission context..."
                        />
                      </div>

                      <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
                        <div className="flex items-center gap-2">
                          <FileText size={18} className="text-blue-600" />
                          <h4 className="font-bold text-slate-900">Tender Documents</h4>
                        </div>
                        <div
                          onClick={handleFileUpload}
                          className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-200 bg-white px-6 py-8 text-center transition-all hover:border-blue-400 hover:bg-blue-50/30"
                        >
                          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                            <Upload size={24} />
                          </div>
                          <p className="text-sm font-bold text-slate-900">
                            {selectedFiles.length > 0 || tenderForm.documents?.length ? 'Add or replace tender documents' : 'Click to upload'}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">PDF, DOC, DOCX or PNG (max. 10MB each, multiple files supported)</p>
                          <p className="mt-3 text-xs font-semibold text-blue-600">
                            {selectedFiles.length > 0
                              ? `${selectedFiles.length} new document${selectedFiles.length === 1 ? '' : 's'} selected`
                              : tenderForm.documents?.length
                                ? `${tenderForm.documents.length} existing document${tenderForm.documents.length === 1 ? '' : 's'} attached`
                                : 'No document selected yet'}
                          </p>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept=".pdf,.doc,.docx,.png"
                            multiple
                            className="hidden"
                            onChange={handleFileSelected}
                          />
                        </div>
                        <div className="space-y-3">
                          {(tenderForm.documents ?? []).map((document) => (
                            <div
                              key={document.path}
                              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
                            >
                              <a
                                href={`/api/tenders/${modalState.tender?.id}/document?path=${encodeURIComponent(document.path)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="min-w-0 truncate text-sm font-semibold text-blue-700 hover:underline"
                                onClick={(event) => event.stopPropagation()}
                              >
                                {document.name}
                              </a>
                              <button
                                type="button"
                                onClick={() => handleRemoveExistingDocument(document.path)}
                                className="inline-flex items-center justify-center rounded-xl border border-red-100 bg-red-50 p-2.5 text-red-500 transition-colors hover:bg-red-100"
                                aria-label={`Remove ${document.name}`}
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          ))}
                          {selectedFiles.map((file, index) => (
                            <div
                              key={`${file.name}-${file.size}-${file.lastModified}`}
                              className="flex items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/50 px-4 py-3"
                            >
                              <span className="min-w-0 truncate text-sm font-semibold text-blue-700">{file.name}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveSelectedFile(index)}
                                className="inline-flex items-center justify-center rounded-xl border border-red-100 bg-red-50 p-2.5 text-red-500 transition-colors hover:bg-red-100"
                                aria-label={`Remove ${file.name}`}
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          ))}
                          {selectedFiles.length === 0 && !(tenderForm.documents?.length) && (
                            <p className="text-xs text-slate-500">No documents selected yet.</p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
                      <div>
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <AlertCircle size={18} className="text-blue-600" />
                            <h4 className="font-bold text-slate-900">Reminder Windows</h4>
                          </div>
                          <button
                            type="button"
                            onClick={handleTestNotification}
                            disabled={isTestingNotification}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Bell size={14} />
                            {isTestingNotification ? 'Testing...' : 'Test Notification'}
                          </button>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">Choose when the team should be reminded ahead of the important date.</p>
                      </div>

                      <div className="space-y-2">
                        {(tenderForm.notificationDays ?? []).sort((a, b) => b - a).map((days) => (
                          <div key={`tender-deadline-${days}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
                            <span className="text-sm font-semibold text-slate-700">{days} days before important date</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveDeadline(days)}
                              className="inline-flex items-center justify-center rounded-xl border border-red-100 bg-red-50 p-2 text-red-500 transition-colors hover:bg-red-100"
                              aria-label={`Remove ${days} day reminder`}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                        {isAddingDeadline && (
                          <div className="flex items-center gap-3">
                            <input
                              type="number"
                              min={1}
                              value={customDeadline}
                              onChange={(event) => setCustomDeadline(event.target.value)}
                              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                              placeholder="Custom days"
                            />
                            <button
                              type="button"
                              onClick={handleAddDeadline}
                              className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 transition-all"
                            >
                              Add
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsAddingDeadline((prev) => !prev)}
                          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 px-4 py-3 text-sm font-bold text-blue-600 hover:bg-blue-50/50 transition-all"
                        >
                          <Plus size={16} />
                          Add Reminder Window
                        </button>
                      </div>

                      <div className="space-y-4">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-3">
                            <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Notification Email</label>
                            <button
                              type="button"
                              onClick={handleAddCurrentUserNotificationEmail}
                              disabled={!currentSessionUser?.email}
                              className="inline-flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-600 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Plus size={14} />
                              Add Me
                            </button>
                          </div>
                          <div className="space-y-3">
                            {ensureContactInputs(tenderForm.notificationEmails, tenderForm.notificationEmail).map((email, index) => (
                              <div key={`tender-email-${index}`} className="flex items-center gap-3">
                                <input
                                  type="email"
                                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                  placeholder="Leave blank to use default"
                                  value={email}
                                  onChange={(event) => handleNotificationEmailChange(index, event.target.value)}
                                />
                                {ensureContactInputs(tenderForm.notificationEmails, tenderForm.notificationEmail).length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveNotificationEmail(index)}
                                    className="inline-flex items-center justify-center rounded-xl border border-red-100 bg-red-50 p-2.5 text-red-500 transition-colors hover:bg-red-100"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                )}
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={handleAddNotificationEmail}
                              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 px-4 py-3 text-sm font-bold text-blue-600 hover:bg-blue-50/50 transition-all"
                            >
                              <Plus size={16} />
                              Add More Email
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Notification Phone</label>
                          <div className="space-y-3">
                            {ensureContactInputs(tenderForm.notificationPhones, tenderForm.notificationPhone).map((phone, index) => (
                              <div key={`tender-phone-${index}`} className="flex items-center gap-3">
                                <input
                                  type="tel"
                                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                  placeholder="Leave blank to use default"
                                  value={phone}
                                  onChange={(event) => handleNotificationPhoneChange(index, event.target.value)}
                                />
                                {ensureContactInputs(tenderForm.notificationPhones, tenderForm.notificationPhone).length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveNotificationPhone(index)}
                                    className="inline-flex items-center justify-center rounded-xl border border-red-100 bg-red-50 p-2.5 text-red-500 transition-colors hover:bg-red-100"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                )}
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={handleAddNotificationPhone}
                              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 px-4 py-3 text-sm font-bold text-blue-600 hover:bg-blue-50/50 transition-all"
                            >
                              <Plus size={16} />
                              Add More Phone
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
                    <button
                      type="button"
                      onClick={() => setModalState(null)}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition-all hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveTender()}
                      disabled={isSaving}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white transition-all hover:bg-blue-700 disabled:opacity-50"
                    >
                      {isSaving ? <RefreshCw size={16} className="animate-spin" /> : <Bell size={16} />}
                      {modalState.mode === 'edit' ? 'Save Changes' : 'Create Tender'}
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
