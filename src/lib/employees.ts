import { Employee } from '../types';

type EmployeeApi = {
  id: number;
  first_name: string;
  surname: string;
  start_date: string;
  end_date: string;
  notification_days?: number[] | null;
  created_at?: string;
  updated_at?: string;
};

const normalizeDateOnly = (value: string | null | undefined) => {
  if (!value) return '';
  const match = value.match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : value;
};

const mapEmployeeFromApi = (employee: EmployeeApi): Employee => ({
  id: String(employee.id),
  firstName: employee.first_name,
  surname: employee.surname,
  startDate: normalizeDateOnly(employee.start_date),
  endDate: normalizeDateOnly(employee.end_date),
  notificationDays: employee.notification_days?.length ? employee.notification_days : [90, 60, 30, 7],
  lastModified: employee.updated_at || employee.created_at || employee.end_date,
});

const mapEmployeeToApi = (employee: Partial<Employee>) => ({
  first_name: employee.firstName ?? '',
  surname: employee.surname ?? '',
  start_date: normalizeDateOnly(employee.startDate) ?? '',
  end_date: normalizeDateOnly(employee.endDate) ?? '',
  notification_days: employee.notificationDays ?? [90, 60, 30, 7],
});

export const fetchEmployees = async () => {
  const response = await fetch('/api/employees', {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error('Unable to load employees.');
  }

  const data = (await response.json()) as EmployeeApi[];
  return data.map(mapEmployeeFromApi);
};

export const createEmployee = async (employee: Partial<Employee>) => {
  const response = await fetch('/api/employees', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(mapEmployeeToApi(employee)),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.message || 'Unable to create employee.';
    throw new Error(message);
  }

  const data = (await response.json()) as EmployeeApi;
  return mapEmployeeFromApi(data);
};

export const updateEmployee = async (id: string, employee: Partial<Employee>) => {
  const response = await fetch(`/api/employees/${id}`, {
    method: 'PATCH',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(mapEmployeeToApi(employee)),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.message || 'Unable to update employee.';
    throw new Error(message);
  }

  const data = (await response.json()) as EmployeeApi;
  return mapEmployeeFromApi(data);
};

export const deleteEmployee = async (id: string) => {
  const response = await fetch(`/api/employees/${id}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.message || 'Unable to delete employee.';
    throw new Error(message);
  }
};
