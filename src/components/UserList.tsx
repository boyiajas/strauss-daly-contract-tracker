import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  Filter,
  UserPlus,
  Shield,
  ShieldAlert,
  ShieldCheck,
  MoreHorizontal,
  Mail,
  Search,
  Edit2,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Building2,
} from 'lucide-react';
import { User } from '../types';
import { deleteUser, fetchUsers, updateUser } from '../lib/users';
import { cn } from '../lib/utils';
import { useToast } from '../App';
import { createUser } from '../lib/users';
import { exportWorkbook, parseWorkbookCell, readWorkbookRows } from '../lib/excel';

const roleIcons: any = {
  'Admin': ShieldAlert,
  'Authoriser': ShieldCheck,
  'Manager': ShieldCheck,
  'Viewer': Shield,
};

const roleColors: any = {
  'Admin': 'text-red-600 bg-red-50',
  'Authoriser': 'text-amber-700 bg-amber-50',
  'Manager': 'text-blue-600 bg-blue-50',
  'Viewer': 'text-slate-600 bg-slate-50',
};

export function UserList() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');

  useEffect(() => {
    let isActive = true;
    setIsLoading(true);
    fetchUsers()
      .then((data) => {
        if (!isActive) return;
        setUsers(data);
        setLoadError(null);
      })
      .catch(() => {
        if (!isActive) return;
        setLoadError('Unable to load users.');
      })
      .finally(() => {
        if (!isActive) return;
        setIsLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, []);

  const departmentOptions = useMemo(
    () =>
      Array.from(
        new Set(
          users
            .map((user) => user.department.trim())
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b)),
    [users]
  );

  const filteredUsers = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();
    return users.filter((user) => {
      const matchesSearch =
        !normalizedSearch ||
        user.name.toLowerCase().includes(normalizedSearch) ||
        user.email.toLowerCase().includes(normalizedSearch);
      const matchesRole = !roleFilter || user.role === roleFilter;
      const matchesStatus = !statusFilter || user.status === statusFilter;
      const matchesDepartment = !departmentFilter || user.department === departmentFilter;

      return matchesSearch && matchesRole && matchesStatus && matchesDepartment;
    });
  }, [departmentFilter, roleFilter, searchQuery, statusFilter, users]);

  useEffect(() => {
    setSelectedUserIds((prev) => prev.filter((id) => users.some((user) => user.id === id)));
  }, [users]);

  const allVisibleSelected = filteredUsers.length > 0 && filteredUsers.every((user) => selectedUserIds.includes(user.id));

  const toggleUserSelection = (userId: string) => {
    setSelectedUserIds((prev) => (prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]));
  };

  const toggleSelectAllVisible = () => {
    setSelectedUserIds((prev) =>
      allVisibleSelected
        ? prev.filter((id) => !filteredUsers.some((user) => user.id === id))
        : Array.from(new Set([...prev, ...filteredUsers.map((user) => user.id)]))
    );
  };

  const normalizeUserKey = (value: string) => value.trim().toLowerCase();

  const handleExport = async () => {
    if (filteredUsers.length === 0) {
      showToast('There are no user rows to export.', 'error');
      return;
    }

    setIsExporting(true);
    try {
      const rows = filteredUsers.map((user) => ({
        'User ID': user.id,
        Name: user.name,
        Email: user.email,
        Role: user.role,
        Department: user.department,
        Status: user.status,
      }));

      const today = new Date().toISOString().slice(0, 10);
      await exportWorkbook({
        filename: `users-${today}.xlsx`,
        sheetName: 'Users',
        rows,
        columnWidths: [12, 28, 34, 18, 24, 14],
      });
      showToast('Users exported to Excel.', 'success');
    } catch {
      showToast('Unable to export users right now.', 'error');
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

      const usersById = new Map(users.map((user) => [user.id, user]));
      const usersByEmail = new Map(users.map((user) => [normalizeUserKey(user.email), user]));
      const allowedRoles: User['role'][] = ['Admin', 'Authoriser', 'Manager', 'Viewer'];
      const allowedStatuses: User['status'][] = ['Active', 'Inactive'];
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      for (const row of rows) {
        const userId = parseWorkbookCell(row['User ID']);
        const name = parseWorkbookCell(row['Name']);
        const email = parseWorkbookCell(row['Email']);
        const roleValue = parseWorkbookCell(row['Role']);
        const department = parseWorkbookCell(row['Department']);
        const statusValue = parseWorkbookCell(row['Status']);

        const existingUser =
          (userId ? usersById.get(userId) : undefined) ??
          (email ? usersByEmail.get(normalizeUserKey(email)) : undefined);

        if ((!name || !email) && !existingUser) {
          skippedCount += 1;
          continue;
        }

        const role = allowedRoles.includes(roleValue as User['role'])
          ? (roleValue as User['role'])
          : existingUser?.role ?? 'Viewer';
        const status = allowedStatuses.includes(statusValue as User['status'])
          ? (statusValue as User['status'])
          : existingUser?.status ?? 'Active';

        if (existingUser) {
          const updatedUser = await updateUser(existingUser.id, {
            name: name || existingUser.name,
            email: email || existingUser.email,
            role,
            department: department || existingUser.department,
            status,
          });
          usersById.set(updatedUser.id, updatedUser);
          usersByEmail.set(normalizeUserKey(updatedUser.email), updatedUser);
          updatedCount += 1;
        } else {
          const createdUser = await createUser({
            name,
            email,
            role,
            department,
            status,
          });
          usersById.set(createdUser.id, createdUser);
          usersByEmail.set(normalizeUserKey(createdUser.email), createdUser);
          createdCount += 1;
        }
      }

      const refreshedUsers = Array.from(usersById.values()).sort((a, b) => a.name.localeCompare(b.name));
      setUsers(refreshedUsers);
      showToast(
        `User import completed. Created ${createdCount}, updated ${updatedCount}, skipped ${skippedCount}.`,
        'success'
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to import users.', 'error');
    } finally {
      setIsImporting(false);
      event.target.value = '';
    }
  };

  const handleToggleStatus = async (user: User) => {
    const nextStatus = user.status === 'Active' ? 'Inactive' : 'Active';
    try {
      const updated = await updateUser(user.id, { status: nextStatus });
      setUsers((prev) => prev.map((item) => (item.id === user.id ? updated : item)));
      showToast(`User ${user.name} ${nextStatus === 'Active' ? 'activated' : 'deactivated'}`, 'success');
    } catch (error) {
      showToast('Unable to update user status.', 'error');
    } finally {
      setActiveMenu(null);
    }
  };

  const handleDelete = async (user: User) => {
    try {
      await deleteUser(user.id);
      setUsers((prev) => prev.filter((item) => item.id !== user.id));
      showToast(`User ${user.name} deleted successfully`, 'success');
    } catch (error) {
      showToast('Unable to delete user.', 'error');
    } finally {
      setActiveMenu(null);
    }
  };

  const handleApplyBulkAction = async () => {
    if (!bulkAction || selectedUserIds.length === 0) {
      showToast('Select at least one user and choose an action.', 'error');
      return;
    }

    const selectedUsers = users.filter((user) => selectedUserIds.includes(user.id));

    try {
      if (bulkAction === 'activate' || bulkAction === 'deactivate') {
        const nextStatus: User['status'] = bulkAction === 'activate' ? 'Active' : 'Inactive';
        const updatedUsers = await Promise.all(
          selectedUsers.map((user) => updateUser(user.id, { status: nextStatus }))
        );
        const updatedMap = new Map(updatedUsers.map((user) => [user.id, user]));
        setUsers((prev) => prev.map((user) => updatedMap.get(user.id) ?? user));
        showToast(`${updatedUsers.length} user${updatedUsers.length === 1 ? '' : 's'} updated.`, 'success');
      } else if (bulkAction === 'delete') {
        await Promise.all(selectedUsers.map((user) => deleteUser(user.id)));
        const selectedIdSet = new Set(selectedUserIds);
        setUsers((prev) => prev.filter((user) => !selectedIdSet.has(user.id)));
        showToast(`${selectedUsers.length} user${selectedUsers.length === 1 ? '' : 's'} deleted.`, 'success');
      }

      setSelectedUserIds([]);
      setBulkAction('');
      setActiveMenu(null);
    } catch {
      showToast('Unable to apply the selected bulk action.', 'error');
    }
  };

  const emptyMessage = isLoading
    ? 'Loading users...'
    : loadError
      ? loadError
      : filteredUsers.length === 0
        ? searchQuery || roleFilter || statusFilter || departmentFilter
          ? 'No users match your current search or filters.'
          : 'No users yet. Add one to get started.'
        : null;

  return (
    <div className="p-4 sm:p-8 space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">User Management</h2>
          <p className="text-slate-500 text-sm">Control access levels and manage team permissions.</p>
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
            onClick={() => navigate('/users/new')}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 rounded-lg text-sm font-semibold text-white hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20"
          >
            <UserPlus size={18} />
            Add New User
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
        {selectedUserIds.length > 0 && (
          <div className="px-4 sm:px-6 py-3 border-b border-slate-100 bg-blue-50/60 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-blue-900">
              {selectedUserIds.length} user{selectedUserIds.length === 1 ? '' : 's'} selected
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={bulkAction}
                onChange={(event) => setBulkAction(event.target.value)}
                className="px-4 py-2.5 bg-white border border-blue-100 rounded-xl text-sm text-slate-700 focus:ring-2 focus:ring-blue-600/20 outline-none"
              >
                <option value="">Apply action</option>
                <option value="activate">Activate selected</option>
                <option value="deactivate">Deactivate selected</option>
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
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Role</label>
                <select
                  value={roleFilter}
                  onChange={(event) => setRoleFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">All roles</option>
                  <option value="Admin">Admin</option>
                  <option value="Authoriser">Authoriser</option>
                  <option value="Manager">Manager</option>
                  <option value="Viewer">Viewer</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Status</label>
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-600/20 outline-none"
                >
                  <option value="">All statuses</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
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
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Filter users by role, account status, and department assignment.
              </p>
              <button
                type="button"
                onClick={() => {
                  setRoleFilter('');
                  setStatusFilter('');
                  setDepartmentFilter('');
                }}
                disabled={!roleFilter && !statusFilter && !departmentFilter}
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
              placeholder="Search by name or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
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
                    aria-label="Select all visible users"
                  />
                </th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">User</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Department</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Role</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {emptyMessage ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const Icon = roleIcons[user.role];
                  return (
                    <tr key={user.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-6 py-4">
                        <input
                          type="checkbox"
                          checked={selectedUserIds.includes(user.id)}
                          onChange={() => toggleUserSelection(user.id)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          aria-label={`Select ${user.name}`}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center text-slate-600 font-bold text-sm">
                            {user.name.split(' ').map((n) => n[0]).join('')}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-900">{user.name}</p>
                            <div className="flex items-center gap-2 text-slate-500 text-sm">
                              <Mail size={14} />
                              <span>{user.email}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <Building2 size={14} className="text-slate-400" />
                          <span>{user.department || 'Not assigned'}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div
                          className={cn(
                            "inline-flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider",
                            roleColors[user.role]
                          )}
                        >
                          <Icon size={12} />
                          {user.role}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <div
                            className={cn(
                              "w-2 h-2 rounded-full",
                              user.status === 'Active' ? "bg-emerald-500" : "bg-slate-300"
                            )}
                          />
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                            {user.status}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 relative">
                        <div className="flex items-center justify-end">
                          <button
                            onClick={() => setActiveMenu(activeMenu === user.id ? null : user.id)}
                            className="p-2 text-slate-400 hover:bg-slate-50 rounded-lg"
                          >
                            <MoreHorizontal size={18} />
                          </button>

                          {activeMenu === user.id && (
                            <>
                              <div className="fixed inset-0 z-40" onClick={() => setActiveMenu(null)} />
                              <div className="absolute right-6 top-14 w-48 bg-white rounded-xl shadow-xl border border-slate-100 py-2 z-50 animate-in fade-in zoom-in-95 duration-200">
                                <button onClick={() => navigate(`/users/${user.id}/edit`)} className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors text-left">
                                  <Edit2 size={16} /> Edit Profile
                                </button>
                                <button onClick={() => handleToggleStatus(user)} className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors text-left">
                                  {user.status === 'Active' ? <UserMinus size={16} /> : <UserCheck size={16} />}
                                  {user.status === 'Active' ? 'Deactivate' : 'Activate'}
                                </button>
                                <div className="h-px bg-slate-100 my-1" />
                                <button onClick={() => handleDelete(user)} className="w-full flex items-center gap-3 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors text-left">
                                  <Trash2 size={16} /> Delete User
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
