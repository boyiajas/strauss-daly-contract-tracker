<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Tender;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;

class TenderController extends Controller
{
    public function index()
    {
        return response()->json(
            Tender::query()
                ->orderBy('important_date')
                ->orderBy('name')
                ->get()
        );
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'important_date' => ['required', 'date'],
            'status' => ['required', 'string', 'in:Planned,Open,Submitted,Awarded,Closed'],
            'description' => ['nullable', 'string'],
            'notification_email' => ['nullable', 'email', 'max:255'],
            'notification_phone' => ['nullable', 'string', 'max:50'],
            'notification_emails' => ['nullable', 'array'],
            'notification_emails.*' => ['email', 'max:255'],
            'notification_phones' => ['nullable', 'array'],
            'notification_phones.*' => ['string', 'max:50'],
            'notification_days' => ['nullable', 'array'],
            'notification_days.*' => ['integer', 'min:1'],
        ]);

        $data = $this->prepareNotificationContacts($data);
        $tender = Tender::create($data);

        AuditLog::record([
            'user' => $request->user()?->name ?? 'System',
            'action' => 'Created Tender',
            'module' => 'Tenders',
            'details' => sprintf('Created tender "%s"', $tender->name),
            'status' => 'Success',
        ]);

        return response()->json($tender, 201);
    }

    public function update(Request $request, Tender $tender)
    {
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'important_date' => ['sometimes', 'date'],
            'status' => ['sometimes', 'string', 'in:Planned,Open,Submitted,Awarded,Closed'],
            'description' => ['nullable', 'string'],
            'notification_email' => ['nullable', 'email', 'max:255'],
            'notification_phone' => ['nullable', 'string', 'max:50'],
            'notification_emails' => ['nullable', 'array'],
            'notification_emails.*' => ['email', 'max:255'],
            'notification_phones' => ['nullable', 'array'],
            'notification_phones.*' => ['string', 'max:50'],
            'notification_days' => ['nullable', 'array'],
            'notification_days.*' => ['integer', 'min:1'],
        ]);

        $data = $this->prepareNotificationContacts($data);
        $tender->update($data);

        AuditLog::record([
            'user' => $request->user()?->name ?? 'System',
            'action' => 'Updated Tender',
            'module' => 'Tenders',
            'details' => sprintf('Updated tender "%s"', $tender->name),
            'status' => 'Success',
        ]);

        return response()->json($tender);
    }

    public function destroy(Request $request, Tender $tender)
    {
        $name = $tender->name;
        $tender->delete();

        AuditLog::record([
            'user' => $request->user()?->name ?? 'System',
            'action' => 'Deleted Tender',
            'module' => 'Tenders',
            'details' => sprintf('Deleted tender "%s"', $name),
            'status' => 'Success',
        ]);

        return response()->json(['status' => 'deleted']);
    }

    private function prepareNotificationContacts(array $data): array
    {
        $notificationEmails = collect($data['notification_emails'] ?? [])
            ->map(fn ($email) => trim((string) $email))
            ->filter()
            ->values()
            ->all();

        if (count($notificationEmails) === 0 && !empty($data['notification_email'])) {
            $notificationEmails = [trim((string) $data['notification_email'])];
        }

        $notificationPhones = collect($data['notification_phones'] ?? [])
            ->map(fn ($phone) => trim((string) $phone))
            ->filter()
            ->values()
            ->all();

        if (count($notificationPhones) === 0 && !empty($data['notification_phone'])) {
            $notificationPhones = [trim((string) $data['notification_phone'])];
        }

        return array_merge(
            Arr::except($data, ['notification_emails', 'notification_phones']),
            [
                'notification_email' => $notificationEmails[0] ?? null,
                'notification_phone' => $notificationPhones[0] ?? null,
                'notification_emails' => $notificationEmails,
                'notification_phones' => $notificationPhones,
            ]
        );
    }
}
