import { Supplier } from '../types';

type SupplierApi = {
  id: number;
  name: string;
  address?: string | null;
  contacts?: Array<{
    title?: string | null;
    name: string;
    email?: string | null;
    phone?: string | null;
  }> | null;
  contracts_count?: number;
};

const mapSupplierFromApi = (supplier: SupplierApi): Supplier => ({
  id: String(supplier.id),
  name: supplier.name,
  address: supplier.address ?? undefined,
  contacts: (supplier.contacts ?? []).map((contact) => ({
    title: contact.title ?? undefined,
    name: contact.name,
    email: contact.email ?? undefined,
    phone: contact.phone ?? undefined,
  })),
  contractCount: supplier.contracts_count ?? 0,
});

export const fetchSuppliers = async () => {
  const response = await fetch('/api/suppliers', {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error('Unable to load suppliers.');
  }

  const data = (await response.json()) as SupplierApi[];
  return data.map(mapSupplierFromApi);
};

export const createSupplier = async (supplier: Partial<Supplier>) => {
  const response = await fetch('/api/suppliers', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: supplier.name ?? '',
      address: supplier.address ?? '',
      contacts: supplier.contacts ?? [],
    }),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.message || 'Unable to create supplier.');
  }

  const data = (await response.json()) as SupplierApi;
  return mapSupplierFromApi(data);
};

export const updateSupplier = async (id: string, supplier: Partial<Supplier>) => {
  const response = await fetch(`/api/suppliers/${id}`, {
    method: 'PATCH',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: supplier.name ?? '',
      address: supplier.address ?? '',
      contacts: supplier.contacts ?? [],
    }),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.message || 'Unable to update supplier.');
  }

  const data = (await response.json()) as SupplierApi;
  return mapSupplierFromApi(data);
};

export const deleteSupplier = async (id: string) => {
  const response = await fetch(`/api/suppliers/${id}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.message || 'Unable to delete supplier.');
  }
};
