<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Supplier;
use Illuminate\Http\Request;

class SupplierController extends Controller
{
    public function index()
    {
        return response()->json(
            Supplier::query()
                ->withCount('contracts')
                ->orderBy('name')
                ->get()
        );
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255', 'unique:suppliers,name'],
            'address' => ['nullable', 'string'],
            'contacts' => ['nullable', 'array'],
            'contacts.*.title' => ['nullable', 'string', 'max:100'],
            'contacts.*.name' => ['required', 'string', 'max:255'],
            'contacts.*.email' => ['nullable', 'email', 'max:255'],
            'contacts.*.phone' => ['nullable', 'string', 'max:50'],
        ]);

        $supplier = Supplier::create($data)->loadCount('contracts');

        AuditLog::record([
            'user' => $request->user()?->name ?? 'System',
            'action' => 'Created Supplier',
            'module' => 'Settings',
            'details' => sprintf('Created supplier "%s"', $supplier->name),
            'status' => 'Success',
        ]);

        return response()->json($supplier, 201);
    }

    public function update(Request $request, Supplier $supplier)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255', 'unique:suppliers,name,' . $supplier->id],
            'address' => ['nullable', 'string'],
            'contacts' => ['nullable', 'array'],
            'contacts.*.title' => ['nullable', 'string', 'max:100'],
            'contacts.*.name' => ['required', 'string', 'max:255'],
            'contacts.*.email' => ['nullable', 'email', 'max:255'],
            'contacts.*.phone' => ['nullable', 'string', 'max:50'],
        ]);

        $oldName = $supplier->name;
        $supplier->update($data);
        $supplier->contracts()->update(['supplier_name' => $supplier->name]);
        $supplier->loadCount('contracts');

        AuditLog::record([
            'user' => $request->user()?->name ?? 'System',
            'action' => 'Updated Supplier',
            'module' => 'Settings',
            'details' => sprintf('Renamed supplier "%s" to "%s"', $oldName, $supplier->name),
            'status' => 'Success',
        ]);

        return response()->json($supplier);
    }

    public function destroy(Request $request, Supplier $supplier)
    {
        if ($supplier->contracts()->exists()) {
            return response()->json([
                'message' => 'This supplier cannot be deleted while contracts are still linked to it.',
            ], 422);
        }

        $name = $supplier->name;
        $supplier->delete();

        AuditLog::record([
            'user' => $request->user()?->name ?? 'System',
            'action' => 'Deleted Supplier',
            'module' => 'Settings',
            'details' => sprintf('Deleted supplier "%s"', $name),
            'status' => 'Success',
        ]);

        return response()->json(['status' => 'deleted']);
    }
}
