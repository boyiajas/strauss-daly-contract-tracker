import { Tender } from '../types';

type TenderApi = {
  id: number;
  name: string;
  important_date: string;
  status: string;
  description?: string | null;
  notification_email?: string | null;
  notification_phone?: string | null;
  notification_emails?: string[] | null;
  notification_phones?: string[] | null;
  notification_days?: number[] | null;
  documents?: Array<{
    name: string;
    path: string;
  }> | null;
  created_at?: string;
  updated_at?: string;
};

const normalizeDateOnly = (value: string | null | undefined) => {
  if (!value) return '';
  const match = value.match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : value;
};

const normalizeStringArray = (value?: string[] | null, fallback?: string | null) => {
  const normalized = (value ?? [])
    .map((item) => item.trim())
    .filter(Boolean);

  if (normalized.length > 0) {
    return normalized;
  }

  if (fallback?.trim()) {
    return [fallback.trim()];
  }

  return [];
};

const mapTenderFromApi = (tender: TenderApi): Tender => {
  const notificationEmails = normalizeStringArray(
    tender.notification_emails,
    tender.notification_email
  );
  const notificationPhones = normalizeStringArray(
    tender.notification_phones,
    tender.notification_phone
  );

  return {
    id: String(tender.id),
    name: tender.name,
    importantDate: normalizeDateOnly(tender.important_date),
    status: tender.status as Tender['status'],
    description: tender.description ?? undefined,
    notificationEmail: notificationEmails[0] ?? undefined,
    notificationPhone: notificationPhones[0] ?? undefined,
    notificationEmails,
    notificationPhones,
    notificationDays: tender.notification_days ?? [30, 14, 7],
    documents: (tender.documents ?? [])
      .filter((document): document is { name: string; path: string } =>
        Boolean(document?.name) && Boolean(document?.path)
      )
      .map((document) => ({ name: document.name, path: document.path })),
    lastModified: tender.updated_at || tender.created_at || tender.important_date,
  };
};

const mapTenderToApi = (tender: Partial<Tender>) => {
  const notificationEmails = normalizeStringArray(
    tender.notificationEmails,
    tender.notificationEmail
  );
  const notificationPhones = normalizeStringArray(
    tender.notificationPhones,
    tender.notificationPhone
  );

  return {
    name: tender.name ?? '',
    important_date: normalizeDateOnly(tender.importantDate) ?? '',
    status: tender.status ?? 'Planned',
    description: tender.description ?? null,
    notification_email: notificationEmails[0] ?? null,
    notification_phone: notificationPhones[0] ?? null,
    notification_emails: notificationEmails,
    notification_phones: notificationPhones,
    notification_days: tender.notificationDays ?? [30, 14, 7],
  };
};

const appendFormValue = (formData: FormData, key: string, value: unknown) => {
  if (value === null || value === undefined || value === '') {
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item) => appendFormValue(formData, `${key}[]`, item));
    return;
  }

  formData.append(key, String(value));
};

const buildTenderFormData = (
  tender: Partial<Tender>,
  files?: File[] | null,
  method?: 'PATCH',
  removedDocuments?: string[]
) => {
  const payload = mapTenderToApi(tender);
  const formData = new FormData();

  if (method) {
    formData.append('_method', method);
  }

  Object.entries(payload).forEach(([key, value]) => appendFormValue(formData, key, value));

  if (removedDocuments?.length) {
    removedDocuments.forEach((path) => formData.append('removed_documents[]', path));
  }

  if (files?.length) {
    files.forEach((file) => formData.append('tender_files[]', file));
  }

  return formData;
};

export const fetchTenders = async () => {
  const response = await fetch('/api/tenders', {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error('Unable to load tenders.');
  }

  const data = (await response.json()) as TenderApi[];
  return data.map(mapTenderFromApi);
};

export const createTender = async (
  tender: Partial<Tender>,
  files?: File[] | null,
  removedDocuments: string[] = []
) => {
  const response = await fetch('/api/tenders', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
    },
    body: buildTenderFormData(tender, files, undefined, removedDocuments),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.message || 'Unable to create tender.';
    throw new Error(message);
  }

  const data = (await response.json()) as TenderApi;
  return mapTenderFromApi(data);
};

export const updateTender = async (
  id: string,
  tender: Partial<Tender>,
  files?: File[] | null,
  removedDocuments: string[] = []
) => {
  const response = await fetch(`/api/tenders/${id}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
    },
    body: buildTenderFormData(tender, files, 'PATCH', removedDocuments),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.message || 'Unable to update tender.';
    throw new Error(message);
  }

  const data = (await response.json()) as TenderApi;
  return mapTenderFromApi(data);
};

export const deleteTender = async (id: string) => {
  const response = await fetch(`/api/tenders/${id}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error('Unable to delete tender.');
  }
};
