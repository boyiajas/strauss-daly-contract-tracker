import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookUser, Building2, Download, Edit2, Filter, Mail, Phone, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { createClient, fetchClients, updateClient } from '../lib/clients';
import { useToast } from '../App';
import { Client, ClientContact } from '../types';
import { exportWorkbook, parseWorkbookCell, readWorkbookRows } from '../lib/excel';

type AddressBookEntry = {
  id: string;
  clientId: string;
  clientName: string;
  clientAddress?: string;
  contactIndex: number;
  contact: ClientContact;
};

type ContactModalState = {
  mode: 'create' | 'edit';
  clientId: string;
  contactIndex?: number;
};

export function AddressBook() {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [modalState, setModalState] = useState<ContactModalState | null>(null);
  const [contactForm, setContactForm] = useState<ClientContact>({ title: '', name: '', email: '', phone: '' });
  const [selectedClientId, setSelectedClientId] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [clientFilter, setClientFilter] = useState('');
  const [titleFilter, setTitleFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');

  const loadClients = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchClients();
      setClients(data);
      setLoadError(null);
    } catch {
      setLoadError('Unable to load address book.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClients();
  }, [loadClients]);

  const entries = useMemo<AddressBookEntry[]>(() => {
    return clients.flatMap((client) =>
      (client.contacts ?? []).map((contact, index) => ({
        id: `${client.id}-${index}`,
        clientId: client.id,
        clientName: client.name,
        clientAddress: client.address,
        contactIndex: index,
        contact,
      }))
    );
  }, [clients]);

  const filteredEntries = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      const matchesSearch =
        !normalized ||
        [
          entry.contact.title ?? '',
          entry.contact.name,
          entry.contact.email ?? '',
          entry.contact.phone ?? '',
          entry.clientName,
          entry.clientAddress ?? '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(normalized);
      const matchesClient = !clientFilter || entry.clientId === clientFilter;
      const matchesTitle = !titleFilter || (entry.contact.title ?? '').trim() === titleFilter;
      const matchesChannel =
        !channelFilter ||
        (channelFilter === 'has-email'
          ? Boolean(entry.contact.email?.trim())
          : channelFilter === 'missing-email'
            ? !entry.contact.email?.trim()
            : channelFilter === 'has-phone'
              ? Boolean(entry.contact.phone?.trim())
              : channelFilter === 'missing-phone'
                ? !entry.contact.phone?.trim()
                : Boolean(entry.contact.email?.trim()) && Boolean(entry.contact.phone?.trim()));

      return matchesSearch && matchesClient && matchesTitle && matchesChannel;
    });
  }, [channelFilter, clientFilter, entries, searchQuery, titleFilter]);

  const clientOptions = useMemo(
    () => clients.map((client) => ({ id: client.id, name: client.name })).sort((a, b) => a.name.localeCompare(b.name)),
    [clients]
  );

  const titleOptions = useMemo(
    () =>
      Array.from(
        new Set(
          entries
            .map((entry) => entry.contact.title?.trim())
            .filter((title): title is string => Boolean(title))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [entries]
  );

  const normalizeClientKey = (value: string) => value.trim().toLowerCase();

  const normalizeContactKey = (value: string) => value.trim().toLowerCase();
  const allVisibleSelected =
    filteredEntries.length > 0 && filteredEntries.every((entry) => selectedEntryIds.includes(entry.id));

  useEffect(() => {
    setSelectedEntryIds((prev) => prev.filter((id) => entries.some((entry) => entry.id === id)));
  }, [entries]);

  const toggleEntrySelection = (entryId: string) => {
    setSelectedEntryIds((prev) => (prev.includes(entryId) ? prev.filter((id) => id !== entryId) : [...prev, entryId]));
  };

  const toggleSelectAllVisible = () => {
    setSelectedEntryIds((prev) =>
      allVisibleSelected
        ? prev.filter((id) => !filteredEntries.some((entry) => entry.id === id))
        : Array.from(new Set([...prev, ...filteredEntries.map((entry) => entry.id)]))
    );
  };

  const openCreateModal = () => {
    setSelectedClientId(clients[0]?.id ?? '');
    setContactForm({ title: '', name: '', email: '', phone: '' });
    setModalState({ mode: 'create', clientId: clients[0]?.id ?? '' });
  };

  const openEditModal = (entry: AddressBookEntry) => {
    setSelectedClientId(entry.clientId);
    setContactForm({
      title: entry.contact.title ?? '',
      name: entry.contact.name ?? '',
      email: entry.contact.email ?? '',
      phone: entry.contact.phone ?? '',
    });
    setModalState({ mode: 'edit', clientId: entry.clientId, contactIndex: entry.contactIndex });
  };

  const handleSaveContact = async () => {
    const clientId = modalState?.mode === 'create' ? selectedClientId : modalState?.clientId;
    const client = clients.find((item) => item.id === clientId);
    const contactName = contactForm.name.trim();

    if (!client || !clientId) {
      showToast('Select a client before saving this contact.', 'error');
      return;
    }

    if (!contactName) {
      showToast('Enter the contact person name before saving.', 'error');
      return;
    }

    const nextContact: ClientContact = {
      title: contactForm.title?.trim() || undefined,
      name: contactName,
      email: contactForm.email?.trim() || undefined,
      phone: contactForm.phone?.trim() || undefined,
    };

    const nextContacts = [...(client.contacts ?? [])];
    if (modalState?.mode === 'edit' && modalState.contactIndex !== undefined) {
      nextContacts[modalState.contactIndex] = nextContact;
    } else {
      nextContacts.push(nextContact);
    }

    setIsSaving(true);
    try {
      const updatedClient = await updateClient(client.id, {
        ...client,
        contacts: nextContacts,
      });
      setClients((prev) => prev.map((item) => (item.id === updatedClient.id ? updatedClient : item)));
      setModalState(null);
      showToast('Address book contact saved successfully.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save contact.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteContact = async (entry: AddressBookEntry) => {
    const client = clients.find((item) => item.id === entry.clientId);
    if (!client) return;

    const nextContacts = (client.contacts ?? []).filter((_, index) => index !== entry.contactIndex);
    try {
      const updatedClient = await updateClient(client.id, {
        ...client,
        contacts: nextContacts,
      });
      setClients((prev) => prev.map((item) => (item.id === updatedClient.id ? updatedClient : item)));
      showToast('Address book contact removed successfully.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to remove contact.', 'error');
    }
  };

  const handleApplyBulkAction = async () => {
    if (!bulkAction || selectedEntryIds.length === 0) {
      showToast('Select at least one contact and choose an action.', 'error');
      return;
    }

    if (bulkAction !== 'delete') {
      return;
    }

    const selectedEntries = entries.filter((entry) => selectedEntryIds.includes(entry.id));
    const entriesByClient = selectedEntries.reduce<Record<string, AddressBookEntry[]>>((acc, entry) => {
      acc[entry.clientId] = [...(acc[entry.clientId] ?? []), entry];
      return acc;
    }, {});

    try {
      const updatedClients = await Promise.all(
        Object.entries(entriesByClient).map(async ([clientId, clientEntries]) => {
          const client = clients.find((item) => item.id === clientId);
          if (!client) return null;

          const indexesToRemove = new Set(clientEntries.map((entry) => entry.contactIndex));
          return updateClient(client.id, {
            ...client,
            contacts: (client.contacts ?? []).filter((_, index) => !indexesToRemove.has(index)),
          });
        })
      );

      const updatedMap = new Map(updatedClients.filter(Boolean).map((client) => [client!.id, client!]));
      setClients((prev) => prev.map((client) => updatedMap.get(client.id) ?? client));
      setSelectedEntryIds([]);
      setBulkAction('');
      showToast(`${selectedEntries.length} contact${selectedEntries.length === 1 ? '' : 's'} removed.`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to remove selected contacts.', 'error');
    }
  };

  const handleExport = async () => {
    if (filteredEntries.length === 0) {
      showToast('There are no address book rows to export.', 'error');
      return;
    }

    setIsExporting(true);
    try {
      const rows = filteredEntries.map((entry) => ({
        'Client ID': entry.clientId,
        Client: entry.clientName,
        Title: entry.contact.title ?? '',
        'Contact Person': entry.contact.name,
        Email: entry.contact.email ?? '',
        Phone: entry.contact.phone ?? '',
        Address: entry.clientAddress ?? '',
      }));

      const today = new Date().toISOString().slice(0, 10);
      await exportWorkbook({
        filename: `address-book-${today}.xlsx`,
        sheetName: 'Address Book',
        rows,
        columnWidths: [12, 28, 22, 28, 34, 22, 38],
      });

      showToast('Address Book exported to Excel.', 'success');
    } catch {
      showToast('Unable to export the address book right now.', 'error');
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

      const existingClients = new Map(
        clients.map((client) => [
          normalizeClientKey(client.name),
          { ...client, contacts: [...(client.contacts ?? [])] },
        ])
      );
      const pendingCreates = new Map<string, Partial<Client>>();
      const modifiedClientKeys = new Set<string>();
      let importedContacts = 0;
      let skippedRows = 0;

      for (const row of rows) {
        const clientName = parseWorkbookCell(row['Client'] || row['Client Name']);
        const contactName = parseWorkbookCell(row['Contact Person']);
        const title = parseWorkbookCell(row['Title']);
        const email = parseWorkbookCell(row['Email']);
        const phone = parseWorkbookCell(row['Phone']);
        const address = parseWorkbookCell(row['Address']);

        if (!clientName || !contactName) {
          skippedRows += 1;
          continue;
        }

        const clientKey = normalizeClientKey(clientName);
        const importedContact: ClientContact = {
          title: title || undefined,
          name: contactName,
          email: email || undefined,
          phone: phone || undefined,
        };

        const existingClient = existingClients.get(clientKey);
        if (existingClient) {
          if (address) {
            existingClient.address = address;
          }

          const nextContacts = [...(existingClient.contacts ?? [])];
          const matchIndex = nextContacts.findIndex(
            (contact) => normalizeContactKey(contact.name) === normalizeContactKey(contactName)
          );

          if (matchIndex >= 0) {
            nextContacts[matchIndex] = importedContact;
          } else {
            nextContacts.push(importedContact);
          }

          existingClient.contacts = nextContacts;
          existingClients.set(clientKey, existingClient);
          modifiedClientKeys.add(clientKey);
          importedContacts += 1;
          continue;
        }

        const pendingClient = pendingCreates.get(clientKey) ?? {
          name: clientName,
          address,
          contacts: [],
        };
        const nextContacts = [...(pendingClient.contacts ?? [])];
        const matchIndex = nextContacts.findIndex(
          (contact) => normalizeContactKey(contact.name) === normalizeContactKey(contactName)
        );

        if (matchIndex >= 0) {
          nextContacts[matchIndex] = importedContact;
        } else {
          nextContacts.push(importedContact);
        }

        pendingClient.contacts = nextContacts;
        pendingClient.address = address || pendingClient.address || '';
        pendingCreates.set(clientKey, pendingClient);
        importedContacts += 1;
      }

      let updatedClients = 0;
      for (const clientKey of modifiedClientKeys) {
        const client = existingClients.get(clientKey);
        if (!client) continue;
        await updateClient(client.id, client);
        updatedClients += 1;
      }

      let createdClients = 0;
      for (const client of pendingCreates.values()) {
        await createClient({
          name: client.name ?? '',
          address: client.address ?? '',
          contacts: client.contacts ?? [],
        });
        createdClients += 1;
      }

      await loadClients();
      showToast(
        `Address Book import completed. Added or updated ${importedContacts} contacts across ${updatedClients} existing and ${createdClients} new clients. Skipped ${skippedRows} rows.`,
        'success'
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to import the address book.', 'error');
    } finally {
      setIsImporting(false);
      event.target.value = '';
    }
  };

  const tableMessage = isLoading
    ? 'Loading contact people...'
    : loadError
      ? loadError
      : filteredEntries.length === 0
        ? searchQuery || clientFilter || titleFilter || channelFilter
          ? 'No contact people match your current search or filters.'
          : 'No contact people captured yet.'
        : null;

  return (
    <div className="p-4 sm:p-8 space-y-6 animate-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Address Book</h2>
          <p className="text-slate-500 text-sm">Manage contact people linked to client records.</p>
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
            disabled={clients.length === 0}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 rounded-lg text-sm font-semibold text-white hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20 disabled:opacity-50"
          >
            <Plus size={16} />
            New Contact Person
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
        {selectedEntryIds.length > 0 && (
          <div className="px-4 sm:px-6 py-3 border-b border-slate-100 bg-blue-50/60 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-blue-900">
              {selectedEntryIds.length} contact{selectedEntryIds.length === 1 ? '' : 's'} selected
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
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Client</label>
                <select
                  value={clientFilter}
                  onChange={(event) => setClientFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">All clients</option>
                  {clientOptions.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Title</label>
                <select
                  value={titleFilter}
                  onChange={(event) => setTitleFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">All titles</option>
                  {titleOptions.map((title) => (
                    <option key={title} value={title}>
                      {title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Contact Channel</label>
                <select
                  value={channelFilter}
                  onChange={(event) => setChannelFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">All contacts</option>
                  <option value="has-email">Has email</option>
                  <option value="missing-email">Missing email</option>
                  <option value="has-phone">Has phone</option>
                  <option value="missing-phone">Missing phone</option>
                  <option value="has-both">Has email and phone</option>
                </select>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Filter by client, job title, and availability of contact channels.
              </p>
              <button
                type="button"
                onClick={() => {
                  setClientFilter('');
                  setTitleFilter('');
                  setChannelFilter('');
                }}
                disabled={!clientFilter && !titleFilter && !channelFilter}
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
              placeholder="Search contacts, client, email, or phone..."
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
                    aria-label="Select all visible contacts"
                  />
                </th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Contact Person</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Title</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Client</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Email</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Phone</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Address</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tableMessage ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-sm text-slate-500">
                    {tableMessage}
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-6 py-4">
                      <input
                        type="checkbox"
                        checked={selectedEntryIds.includes(entry.id)}
                        onChange={() => toggleEntrySelection(entry.id)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        aria-label={`Select ${entry.contact.name}`}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center">
                          <BookUser size={20} />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-900">{entry.contact.name}</span>
                          {entry.contact.title?.trim() && (
                            <span className="block text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                              {entry.contact.title}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600">{entry.contact.title || 'Not set'}</td>
                    <td className="px-6 py-4 text-sm font-semibold text-slate-700">{entry.clientName}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">{entry.contact.email || 'Not set'}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">{entry.contact.phone || 'Not set'}</td>
                    <td className="px-6 py-4 text-sm text-slate-600">{entry.clientAddress || 'Not set'}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(entry)}
                          className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                        >
                          <Edit2 size={18} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteContact(entry)}
                          className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                        >
                          <Trash2 size={18} />
                        </button>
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
                <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                    <h3 className="text-lg font-bold text-slate-900">
                      {modalState.mode === 'edit' ? 'Edit Contact Person' : 'New Contact Person'}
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
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Client</label>
                      <div className="relative">
                        <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                        <select
                          value={modalState.mode === 'create' ? selectedClientId : modalState.clientId}
                          onChange={(event) => {
                            setSelectedClientId(event.target.value);
                            setModalState((prev) => (prev ? { ...prev, clientId: event.target.value } : prev));
                          }}
                          disabled={modalState.mode === 'edit'}
                          className="w-full appearance-none pl-12 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all disabled:opacity-60"
                        >
                          <option value="">Select client</option>
                          {clients.map((client) => (
                            <option key={client.id} value={client.id}>
                              {client.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Title / Position</label>
                      <input
                        type="text"
                        value={contactForm.title ?? ''}
                        onChange={(event) => setContactForm((prev) => ({ ...prev, title: event.target.value }))}
                        className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                        placeholder="CEO, COO, Legal Manager"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Contact Person</label>
                      <input
                        type="text"
                        value={contactForm.name}
                        onChange={(event) => setContactForm((prev) => ({ ...prev, name: event.target.value }))}
                        className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                        placeholder="Full name"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Email</label>
                        <div className="relative">
                          <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                          <input
                            type="email"
                            value={contactForm.email ?? ''}
                            onChange={(event) => setContactForm((prev) => ({ ...prev, email: event.target.value }))}
                            className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                            placeholder="name@example.com"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Phone</label>
                        <div className="relative">
                          <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                          <input
                            type="tel"
                            value={contactForm.phone ?? ''}
                            onChange={(event) => setContactForm((prev) => ({ ...prev, phone: event.target.value }))}
                            className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                            placeholder="Phone number"
                          />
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
                      onClick={() => void handleSaveContact()}
                      disabled={isSaving}
                      className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white transition-all hover:bg-blue-700 disabled:opacity-50"
                    >
                      {isSaving ? 'Saving...' : 'Save Contact'}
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
