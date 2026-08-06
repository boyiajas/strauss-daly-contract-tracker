<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Employee;
use Illuminate\Http\Request;

class EmployeeController extends Controller
{
    public function index()
    {
        $employees = Employee::query()
            ->orderBy('end_date')
            ->orderBy('surname')
            ->orderBy('first_name')
            ->get();

        return response()->json($employees);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'first_name' => ['required', 'string', 'max:255'],
            'surname' => ['required', 'string', 'max:255'],
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after_or_equal:start_date'],
            'notification_days' => ['nullable', 'array'],
            'notification_days.*' => ['integer', 'min:1'],
        ]);

        $data['notification_days'] = $this->normalizeNotificationDays($data['notification_days'] ?? []);

        $employee = Employee::create($data);

        AuditLog::record([
            'user' => $request->user()?->name ?? 'System',
            'action' => 'Created Employee',
            'module' => 'Employees',
            'details' => sprintf('Created employee contract for %s %s', $employee->first_name, $employee->surname),
            'status' => 'Success',
        ]);

        return response()->json($employee, 201);
    }

    public function update(Request $request, Employee $employee)
    {
        $data = $request->validate([
            'first_name' => ['sometimes', 'required', 'string', 'max:255'],
            'surname' => ['sometimes', 'required', 'string', 'max:255'],
            'start_date' => ['sometimes', 'required', 'date'],
            'end_date' => ['sometimes', 'required', 'date', 'after_or_equal:start_date'],
            'notification_days' => ['nullable', 'array'],
            'notification_days.*' => ['integer', 'min:1'],
        ]);

        if (array_key_exists('notification_days', $data)) {
            $data['notification_days'] = $this->normalizeNotificationDays($data['notification_days'] ?? []);
        }

        $employee->update($data);

        AuditLog::record([
            'user' => $request->user()?->name ?? 'System',
            'action' => 'Updated Employee',
            'module' => 'Employees',
            'details' => sprintf('Updated employee contract for %s %s', $employee->first_name, $employee->surname),
            'status' => 'Success',
        ]);

        return response()->json($employee);
    }

    public function destroy(Request $request, Employee $employee)
    {
        $name = trim(sprintf('%s %s', $employee->first_name, $employee->surname));
        $employee->delete();

        AuditLog::record([
            'user' => $request->user()?->name ?? 'System',
            'action' => 'Deleted Employee',
            'module' => 'Employees',
            'details' => sprintf('Deleted employee contract for %s', $name),
            'status' => 'Success',
        ]);

        return response()->json(['status' => 'deleted']);
    }

    private function normalizeNotificationDays(array $days): array
    {
        $normalized = collect($days)
            ->map(fn ($day) => (int) $day)
            ->filter(fn ($day) => $day > 0)
            ->unique()
            ->sortDesc()
            ->values()
            ->all();

        return count($normalized) > 0 ? $normalized : [90, 60, 30, 7];
    }
}
