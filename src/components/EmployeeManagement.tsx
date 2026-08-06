import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CircleUserRound,
  Edit2,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { useToast } from '../App';
import { createEmployee, deleteEmployee, fetchEmployees, updateEmployee } from '../lib/employees';
import { Employee } from '../types';

type EmployeeModalState = {
  mode: 'create' | 'edit';
  employee?: Employee;
};

const defaultEmployeeNotificationDays = [90, 60, 30, 7];

const formatDate = (value: string) => {
  if (!value) return 'Not set';
  return format(parseISO(value), 'dd MMM yyyy');
};

const getDueLabel = (endDate: string) => {
  if (!endDate) return 'No end date';
  const days = differenceInCalendarDays(parseISO(endDate), new Date());
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} past end date`;
  if (days === 0) return 'Ends today';
  return `Ends in ${days} day${days === 1 ? '' : 's'}`;
};

export function EmployeeManagement() {
  const { showToast } = useToast();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [modalState, setModalState] = useState<EmployeeModalState | null>(null);
  const [employeeForm, setEmployeeForm] = useState<Partial<Employee>>({
    firstName: '',
    surname: '',
    startDate: '',
    endDate: '',
    notificationDays: [...defaultEmployeeNotificationDays],
  });
  const [isSaving, setIsSaving] = useState(false);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [customDeadline, setCustomDeadline] = useState('');
  const [isAddingDeadline, setIsAddingDeadline] = useState(false);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');

  useEffect(() => {
    let isActive = true;
    setIsLoading(true);
    fetchEmployees()
      .then((data) => {
        if (!isActive) return;
        setEmployees(data);
        setLoadError(null);
      })
      .catch(() => {
        if (!isActive) return;
        setLoadError('Unable to load employees.');
      })
      .finally(() => {
        if (!isActive) return;
        setIsLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, []);

  const filteredEmployees = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();

    return [...employees]
      .filter((employee) => {
        if (!normalized) return true;
        return [
          employee.firstName,
          employee.surname,
          employee.startDate,
          employee.endDate,
          employee.notificationDays.join(' '),
        ]
          .join(' ')
          .toLowerCase()
          .includes(normalized);
      })
      .sort((a, b) => {
        const dateSort = a.endDate.localeCompare(b.endDate);
        if (dateSort !== 0) return dateSort;
        const surnameSort = a.surname.localeCompare(b.surname);
        if (surnameSort !== 0) return surnameSort;
        return a.firstName.localeCompare(b.firstName);
      });
  }, [employees, searchQuery]);

  useEffect(() => {
    setSelectedEmployeeIds((prev) => prev.filter((id) => employees.some((employee) => employee.id === id)));
  }, [employees]);

  const allVisibleSelected =
    filteredEmployees.length > 0 && filteredEmployees.every((employee) => selectedEmployeeIds.includes(employee.id));

  const toggleEmployeeSelection = (employeeId: string) => {
    setSelectedEmployeeIds((prev) =>
      prev.includes(employeeId) ? prev.filter((id) => id !== employeeId) : [...prev, employeeId]
    );
  };

  const toggleSelectAllVisible = () => {
    setSelectedEmployeeIds((prev) =>
      allVisibleSelected
        ? prev.filter((id) => !filteredEmployees.some((employee) => employee.id === id))
        : Array.from(new Set([...prev, ...filteredEmployees.map((employee) => employee.id)]))
    );
  };

  const emptyMessage = isLoading
    ? 'Loading employees...'
    : loadError
      ? loadError
      : filteredEmployees.length === 0
        ? searchQuery
          ? 'No employees match your search.'
          : 'No employee contracts have been captured yet.'
        : null;

  const openCreateModal = () => {
    setEmployeeForm({
      firstName: '',
      surname: '',
      startDate: '',
      endDate: '',
      notificationDays: [...defaultEmployeeNotificationDays],
    });
    setCustomDeadline('');
    setIsAddingDeadline(false);
    setModalState({ mode: 'create' });
  };

  const openEditModal = (employee: Employee) => {
    setEmployeeForm({
      ...employee,
      notificationDays: employee.notificationDays?.length ? employee.notificationDays : [...defaultEmployeeNotificationDays],
    });
    setCustomDeadline('');
    setIsAddingDeadline(false);
    setModalState({ mode: 'edit', employee });
    setActiveMenu(null);
  };

  const handleAddDeadline = () => {
    const days = Number(customDeadline);
    if (!Number.isInteger(days) || days <= 0) {
      showToast('Enter a valid number of days greater than zero.', 'error');
      return;
    }

    if (employeeForm.notificationDays?.includes(days)) {
      showToast('That notification window already exists.', 'error');
      return;
    }

    setEmployeeForm((prev) => ({
      ...prev,
      notificationDays: Array.from(new Set([...(prev.notificationDays ?? []), days])).sort((a, b) => b - a),
    }));
    setCustomDeadline('');
    setIsAddingDeadline(false);
  };

  const handleRemoveDeadline = (days: number) => {
    setEmployeeForm((prev) => ({
      ...prev,
      notificationDays: (prev.notificationDays ?? []).filter((value) => value !== days),
    }));
  };

  const handleSaveEmployee = async () => {
    const firstName = employeeForm.firstName?.trim();
    const surname = employeeForm.surname?.trim();

    if (!firstName || !surname || !employeeForm.startDate || !employeeForm.endDate) {
      showToast('First name, surname, start date, and end date are required.', 'error');
      return;
    }

    if (employeeForm.endDate < employeeForm.startDate) {
      showToast('End date cannot be before the start date.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      if (modalState?.mode === 'edit' && modalState.employee) {
        const updated = await updateEmployee(modalState.employee.id, {
          ...employeeForm,
          firstName,
          surname,
        });
        setEmployees((prev) => prev.map((employee) => (employee.id === updated.id ? updated : employee)));
        showToast('Employee contract updated successfully.', 'success');
      } else {
        const created = await createEmployee({
          ...employeeForm,
          firstName,
          surname,
        });
        setEmployees((prev) => [...prev, created]);
        showToast('Employee contract created successfully.', 'success');
      }

      setModalState(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save employee.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteEmployee = async (employee: Employee) => {
    try {
      await deleteEmployee(employee.id);
      setEmployees((prev) => prev.filter((item) => item.id !== employee.id));
      showToast('Employee contract deleted successfully.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to delete employee.', 'error');
    } finally {
      setActiveMenu(null);
    }
  };

  const handleApplyBulkAction = async () => {
    if (!bulkAction || selectedEmployeeIds.length === 0) {
      showToast('Select at least one employee and choose an action.', 'error');
      return;
    }

    const selectedEmployees = employees.filter((employee) => selectedEmployeeIds.includes(employee.id));

    try {
      if (bulkAction === 'reset-notifications') {
        const updatedEmployees = await Promise.all(
          selectedEmployees.map((employee) =>
            updateEmployee(employee.id, {
              ...employee,
              notificationDays: [...defaultEmployeeNotificationDays],
            })
          )
        );
        const updatedMap = new Map(updatedEmployees.map((employee) => [employee.id, employee]));
        setEmployees((prev) => prev.map((employee) => updatedMap.get(employee.id) ?? employee));
        showToast(`${updatedEmployees.length} employee reminder set${updatedEmployees.length === 1 ? '' : 's'} reset.`, 'success');
      } else if (bulkAction === 'delete') {
        await Promise.all(selectedEmployees.map((employee) => deleteEmployee(employee.id)));
        const selectedIdSet = new Set(selectedEmployeeIds);
        setEmployees((prev) => prev.filter((employee) => !selectedIdSet.has(employee.id)));
        showToast(`${selectedEmployees.length} employee contract${selectedEmployees.length === 1 ? '' : 's'} deleted.`, 'success');
      }

      setSelectedEmployeeIds([]);
      setBulkAction('');
      setActiveMenu(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to apply the selected action.', 'error');
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Employees</h2>
          <p className="text-slate-500 text-sm">Track employee contract dates and automatic reminder windows.</p>
        </div>
        <button
          onClick={openCreateModal}
          className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 rounded-lg text-sm font-semibold text-white hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20"
        >
          <Plus size={16} />
          New Employee
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {selectedEmployeeIds.length > 0 && (
          <div className="px-4 sm:px-6 py-3 border-b border-slate-100 bg-blue-50/60 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-blue-900">
              {selectedEmployeeIds.length} employee{selectedEmployeeIds.length === 1 ? '' : 's'} selected
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={bulkAction}
                onChange={(event) => setBulkAction(event.target.value)}
                className="px-4 py-2.5 bg-white border border-blue-100 rounded-xl text-sm text-slate-700 focus:ring-2 focus:ring-blue-600/20 outline-none"
              >
                <option value="">Apply action</option>
                <option value="reset-notifications">Reset to 90, 60, 30, 7 days</option>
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
              placeholder="Search by first name, surname, dates, or notifications..."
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
                    aria-label="Select all visible employees"
                  />
                </th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">First Name</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Surname</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Starting Date</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Ending Date</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Notifications</th>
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
                filteredEmployees.map((employee) => (
                  <tr key={employee.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-6 py-4">
                      <input
                        type="checkbox"
                        checked={selectedEmployeeIds.includes(employee.id)}
                        onChange={() => toggleEmployeeSelection(employee.id)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        aria-label={`Select ${employee.firstName} ${employee.surname}`}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center">
                          <CircleUserRound size={20} />
                        </div>
                        <span className="text-sm font-semibold text-slate-900">{employee.firstName}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm font-semibold text-slate-700">{employee.surname}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2 text-sm text-slate-600">
                        <Calendar size={14} className="text-slate-400" />
                        <span>{formatDate(employee.startDate)}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-sm text-slate-900">
                          <Calendar size={14} className="text-slate-400" />
                          <span>{formatDate(employee.endDate)}</span>
                        </div>
                        <p className="text-xs text-slate-500">{getDueLabel(employee.endDate)}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-2">
                        {[...employee.notificationDays].sort((a, b) => b - a).map((days) => (
                          <span
                            key={`${employee.id}-days-${days}`}
                            className="rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700"
                          >
                            {days} days
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-6 py-4 relative">
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => setActiveMenu(activeMenu === employee.id ? null : employee.id)}
                          className="p-2 text-slate-400 hover:bg-slate-50 rounded-lg"
                        >
                          <MoreVertical size={18} />
                        </button>

                        {activeMenu === employee.id && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setActiveMenu(null)} />
                            <div className="absolute right-6 top-14 w-48 bg-white rounded-xl shadow-xl border border-slate-100 py-2 z-50 animate-in fade-in zoom-in-95 duration-200">
                              <button
                                onClick={() => openEditModal(employee)}
                                className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors text-left"
                              >
                                <Edit2 size={16} /> Edit Employee
                              </button>
                              <div className="h-px bg-slate-100 my-1" />
                              <button
                                onClick={() => void handleDeleteEmployee(employee)}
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

        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/30">
          <p className="text-xs text-slate-500 font-medium">
            Showing {filteredEmployees.length} of {employees.length} employee contracts
          </p>
        </div>
      </div>

      {modalState && typeof document !== 'undefined'
        ? createPortal(
            <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-900/50 px-4 py-10">
              <div className="flex min-h-full items-start justify-center">
                <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                    <h3 className="text-lg font-bold text-slate-900">
                      {modalState.mode === 'edit' ? 'Edit Employee' : 'New Employee'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setModalState(null)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="space-y-6 px-6 py-5">
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">First Name</label>
                        <input
                          type="text"
                          value={employeeForm.firstName ?? ''}
                          onChange={(event) => setEmployeeForm((prev) => ({ ...prev, firstName: event.target.value }))}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                          placeholder="e.g. Peter"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Surname</label>
                        <input
                          type="text"
                          value={employeeForm.surname ?? ''}
                          onChange={(event) => setEmployeeForm((prev) => ({ ...prev, surname: event.target.value }))}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                          placeholder="e.g. Ajakaiye"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Starting Date</label>
                        <input
                          type="date"
                          value={employeeForm.startDate ?? ''}
                          onChange={(event) => setEmployeeForm((prev) => ({ ...prev, startDate: event.target.value }))}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Ending Date</label>
                        <input
                          type="date"
                          value={employeeForm.endDate ?? ''}
                          onChange={(event) => setEmployeeForm((prev) => ({ ...prev, endDate: event.target.value }))}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Notifications</label>
                          <p className="text-xs text-slate-500 mt-1">Configure reminder windows before the employee contract ends.</p>
                        </div>
                        {!isAddingDeadline ? (
                          <button
                            type="button"
                            onClick={() => setIsAddingDeadline(true)}
                            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-blue-300 text-sm font-bold text-blue-600 hover:bg-blue-50/50 transition-all"
                          >
                            <Plus size={16} />
                            Add Deadline
                          </button>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {(employeeForm.notificationDays ?? []).length > 0 ? (
                          [...(employeeForm.notificationDays ?? [])]
                            .sort((a, b) => b - a)
                            .map((days) => (
                              <button
                                key={`employee-deadline-${days}`}
                                type="button"
                                onClick={() => handleRemoveDeadline(days)}
                                className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-700 hover:bg-blue-100"
                              >
                                {days} days
                                <X size={14} />
                              </button>
                            ))
                        ) : (
                          <p className="text-sm text-slate-500">No reminder windows configured.</p>
                        )}
                      </div>

                      {isAddingDeadline && (
                        <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-blue-200 bg-blue-50/40 p-4 sm:flex-row sm:items-center">
                          <input
                            type="number"
                            min={1}
                            step={1}
                            value={customDeadline}
                            onChange={(event) => setCustomDeadline(event.target.value)}
                            className="w-full sm:w-48 px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                            placeholder="e.g. 14"
                          />
                          <div className="flex flex-1 items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setIsAddingDeadline(false);
                                setCustomDeadline('');
                              }}
                              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={handleAddDeadline}
                              className="px-4 py-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      )}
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
                      onClick={() => void handleSaveEmployee()}
                      disabled={isSaving}
                      className="px-4 py-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {isSaving ? 'Saving...' : modalState.mode === 'edit' ? 'Save Changes' : 'Create Employee'}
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
