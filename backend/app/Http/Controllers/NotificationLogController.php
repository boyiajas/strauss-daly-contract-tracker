<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\NotificationLog;
use App\Models\NotificationSetting;
use App\Services\NotificationEmailService;
use Illuminate\Http\Request;

class NotificationLogController extends Controller
{
    public function index()
    {
        $logs = NotificationLog::query()
            ->orderByDesc('created_at')
            ->get();

        return response()->json($logs);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'recipient' => ['required', 'string', 'max:255'],
            'type' => ['required', 'string', 'max:50'],
            'status' => ['required', 'string', 'max:50'],
            'subject' => ['required', 'string', 'max:255'],
            'contract_id' => ['nullable', 'integer'],
            'trigger_day' => ['nullable', 'integer', 'min:1'],
        ]);

        $log = NotificationLog::create($data);

        return response()->json($log, 201);
    }

    public function test(Request $request, NotificationEmailService $notificationEmailService)
    {
        $validated = $request->validate([
            'recipient' => ['nullable', 'string', 'max:255'],
            'subject' => ['nullable', 'string', 'max:255'],
            'action_path' => ['nullable', 'string', 'max:255'],
            'action_label' => ['nullable', 'string', 'max:255'],
        ]);

        $settings = NotificationSetting::query()->with('recipients')->first();
        $fallbackRecipient = $settings?->primary_email ?? 'notifications@example.com';
        $recipient = $validated['recipient'] ?? null;
        if (!$recipient && $settings) {
            $recipient = $settings->recipients
                ->where('channel', 'Email')
                ->where('is_active', true)
                ->pluck('recipient')
                ->first();
        }
        $recipient = $recipient ?? $fallbackRecipient;
        $subject = $validated['subject'] ?? 'Test notification';
        $log = $notificationEmailService->sendTestEmail(
            recipient: $recipient,
            subject: $subject,
            actionPath: $validated['action_path'] ?? null,
            actionLabel: $validated['action_label'] ?? null,
        );

        if ($log->status !== 'Sent') {
            return response()->json([
                'message' => 'Unable to send test notification.',
            ], 500);
        }

        return response()->json($log, 201);
    }
}
