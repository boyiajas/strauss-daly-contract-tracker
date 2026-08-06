<?php

use App\Models\AuditLog;
use App\Models\Contract;
use App\Models\Employee;
use App\Models\NotificationLog;
use App\Models\NotificationSetting;
use App\Models\Tender;
use App\Services\NotificationEmailService;
use Carbon\Carbon;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('contracts:send-notifications', function () {
    $notificationEmailService = app(NotificationEmailService::class);
    $today = Carbon::today();
    $settings = NotificationSetting::query()->with('recipients')->first();
    $channels = [
        'Email' => $settings?->channel_email ?? true,
        'SMS' => $settings?->channel_sms ?? true,
        'WhatsApp' => $settings?->channel_whatsapp ?? true,
    ];
    $recipientsByChannel = collect($settings?->recipients ?? [])
        ->where('is_active', true)
        ->groupBy('channel')
        ->map(fn ($group) => $group->pluck('recipient')->filter()->values()->all())
        ->all();

    $contracts = Contract::query()
        ->with('assignedUser')
        ->whereNull('archived_at')
        ->whereNotNull('end_date')
        ->whereDate('end_date', '>=', $today)
        ->whereNotIn('status', ['Pending Approval', 'Expired', 'Terminated'])
        ->get();

    $sentCount = 0;
    $failedEmailCount = 0;

    foreach ($contracts as $contract) {
        $endDate = Carbon::parse($contract->end_date)->startOfDay();
        $daysUntil = $today->diffInDays($endDate, false);
        $contractNotificationEmails = collect(Arr::wrap($contract->notification_emails))
            ->map(fn ($recipient) => is_string($recipient) ? trim($recipient) : '')
            ->filter()
            ->values()
            ->all();
        $contractNotificationPhones = collect(Arr::wrap($contract->notification_phones))
            ->map(fn ($recipient) => is_string($recipient) ? trim($recipient) : '')
            ->filter()
            ->values()
            ->all();
        $assignedEmail = trim((string) ($contract->assignedUser?->email ?? ''));

        if ($daysUntil < 0) {
            continue;
        }

        $notificationDays = $contract->notification_days ?: [90, 60, 30];
        if (!in_array($daysUntil, $notificationDays, true)) {
            continue;
        }

        foreach ($channels as $type => $enabled) {
            if (!$enabled) {
                continue;
            }

            $channelRecipients = $recipientsByChannel[$type] ?? [];
            if ($type === 'Email' && $settings?->primary_email) {
                $channelRecipients[] = $settings->primary_email;
            }
            if (in_array($type, ['SMS', 'WhatsApp'], true) && $settings?->primary_phone) {
                $channelRecipients[] = $settings->primary_phone;
            }
            if ($type === 'Email') {
                $channelRecipients = array_merge($channelRecipients, $contractNotificationEmails);
                if ($assignedEmail !== '') {
                    $channelRecipients[] = $assignedEmail;
                }
            }
            if (in_array($type, ['SMS', 'WhatsApp'], true)) {
                $channelRecipients = array_merge($channelRecipients, $contractNotificationPhones);
            }
            if ($type === 'Email' && $contract->notification_email && count($contractNotificationEmails) === 0) {
                $channelRecipients[] = $contract->notification_email;
            }
            if (in_array($type, ['SMS', 'WhatsApp'], true) && $contract->notification_phone && count($contractNotificationPhones) === 0) {
                $channelRecipients[] = $contract->notification_phone;
            }

            $channelRecipients = array_values(array_unique(array_filter($channelRecipients)));
            if (count($channelRecipients) === 0) {
                continue;
            }

            $subject = sprintf('Contract expiring in %d days: %s', $daysUntil, $contract->title);

            foreach ($channelRecipients as $recipient) {
                $exists = NotificationLog::query()
                    ->where('contract_id', $contract->id)
                    ->where('trigger_day', $daysUntil)
                    ->where('type', $type)
                    ->where('recipient', $recipient)
                    ->where('status', 'Sent')
                    ->exists();

                if ($exists) {
                    continue;
                }

                if ($type === 'Email') {
                    $sent = $notificationEmailService->sendContractReminder($contract, $recipient, $daysUntil);
                    if ($sent) {
                        $sentCount++;
                    } else {
                        $failedEmailCount++;
                    }
                    continue;
                }

                NotificationLog::create([
                    'recipient' => $recipient,
                    'type' => $type,
                    'status' => 'Sent',
                    'subject' => $subject,
                    'contract_id' => $contract->id,
                    'trigger_day' => $daysUntil,
                ]);

                AuditLog::record([
                    'user' => 'System',
                    'action' => 'Sent Contract Notification',
                    'module' => 'System',
                    'details' => sprintf('%s notification sent for "%s" to %s (%d days)', $type, $contract->title, $recipient, $daysUntil),
                    'status' => 'Success',
                ]);

                $sentCount++;
            }
        }
    }

    $this->info("Notifications recorded: {$sentCount}. Email failures: {$failedEmailCount}");
})->purpose('Send contract expiration notifications');

Schedule::command('contracts:send-notifications')->dailyAt('08:00');

Artisan::command('tenders:send-notifications', function () {
    $notificationEmailService = app(NotificationEmailService::class);
    $today = Carbon::today();
    $settings = NotificationSetting::query()->with('recipients')->first();
    $channels = [
        'Email' => $settings?->channel_email ?? true,
        'SMS' => $settings?->channel_sms ?? true,
        'WhatsApp' => $settings?->channel_whatsapp ?? true,
    ];
    $recipientsByChannel = collect($settings?->recipients ?? [])
        ->where('is_active', true)
        ->groupBy('channel')
        ->map(fn ($group) => $group->pluck('recipient')->filter()->values()->all())
        ->all();

    $tenders = Tender::query()
        ->whereDate('important_date', '>=', $today)
        ->whereNotIn('status', ['Awarded', 'Closed'])
        ->get();

    $sentCount = 0;
    $failedEmailCount = 0;

    foreach ($tenders as $tender) {
        $importantDate = Carbon::parse($tender->important_date)->startOfDay();
        $daysUntil = $today->diffInDays($importantDate, false);
        $tenderNotificationEmails = collect(Arr::wrap($tender->notification_emails))
            ->map(fn ($recipient) => is_string($recipient) ? trim($recipient) : '')
            ->filter()
            ->values()
            ->all();
        $tenderNotificationPhones = collect(Arr::wrap($tender->notification_phones))
            ->map(fn ($recipient) => is_string($recipient) ? trim($recipient) : '')
            ->filter()
            ->values()
            ->all();

        if ($daysUntil < 0) {
            continue;
        }

        $notificationDays = $tender->notification_days ?: [30, 14, 7];
        if (!in_array($daysUntil, $notificationDays, true)) {
            continue;
        }

        foreach ($channels as $type => $enabled) {
            if (!$enabled) {
                continue;
            }

            $channelRecipients = $recipientsByChannel[$type] ?? [];
            if ($type === 'Email' && $settings?->primary_email) {
                $channelRecipients[] = $settings->primary_email;
            }
            if (in_array($type, ['SMS', 'WhatsApp'], true) && $settings?->primary_phone) {
                $channelRecipients[] = $settings->primary_phone;
            }
            if ($type === 'Email') {
                $channelRecipients = array_merge($channelRecipients, $tenderNotificationEmails);
            }
            if (in_array($type, ['SMS', 'WhatsApp'], true)) {
                $channelRecipients = array_merge($channelRecipients, $tenderNotificationPhones);
            }
            if ($type === 'Email' && $tender->notification_email && count($tenderNotificationEmails) === 0) {
                $channelRecipients[] = $tender->notification_email;
            }
            if (in_array($type, ['SMS', 'WhatsApp'], true) && $tender->notification_phone && count($tenderNotificationPhones) === 0) {
                $channelRecipients[] = $tender->notification_phone;
            }

            $channelRecipients = array_values(array_unique(array_filter($channelRecipients)));
            if (count($channelRecipients) === 0) {
                continue;
            }

            $subject = sprintf('Tender important date in %d days: %s', $daysUntil, $tender->name);

            foreach ($channelRecipients as $recipient) {
                $exists = NotificationLog::query()
                    ->where('trigger_day', $daysUntil)
                    ->where('type', $type)
                    ->where('recipient', $recipient)
                    ->where('subject', $subject)
                    ->where('status', 'Sent')
                    ->exists();

                if ($exists) {
                    continue;
                }

                if ($type === 'Email') {
                    $sent = $notificationEmailService->sendTenderReminder($tender, $recipient, $daysUntil);
                    if ($sent) {
                        $sentCount++;
                    } else {
                        $failedEmailCount++;
                    }
                    continue;
                }

                NotificationLog::create([
                    'recipient' => $recipient,
                    'type' => $type,
                    'status' => 'Sent',
                    'subject' => $subject,
                    'trigger_day' => $daysUntil,
                ]);

                AuditLog::record([
                    'user' => 'System',
                    'action' => 'Sent Tender Notification',
                    'module' => 'System',
                    'details' => sprintf('%s notification sent for tender "%s" to %s (%d days)', $type, $tender->name, $recipient, $daysUntil),
                    'status' => 'Success',
                ]);

                $sentCount++;
            }
        }
    }

    $this->info("Tender notifications recorded: {$sentCount}. Email failures: {$failedEmailCount}");
})->purpose('Send tender important date notifications');

Schedule::command('tenders:send-notifications')->dailyAt('08:15');

Artisan::command('employees:send-notifications', function () {
    $notificationEmailService = app(NotificationEmailService::class);
    $today = Carbon::today();
    $settings = NotificationSetting::query()->with('recipients')->first();
    $channels = [
        'Email' => $settings?->channel_email ?? true,
        'SMS' => $settings?->channel_sms ?? true,
        'WhatsApp' => $settings?->channel_whatsapp ?? true,
    ];
    $recipientsByChannel = collect($settings?->recipients ?? [])
        ->where('is_active', true)
        ->groupBy('channel')
        ->map(fn ($group) => $group->pluck('recipient')->filter()->values()->all())
        ->all();

    $employees = Employee::query()
        ->whereDate('end_date', '>=', $today)
        ->get();

    $sentCount = 0;
    $failedEmailCount = 0;

    foreach ($employees as $employee) {
        $endDate = Carbon::parse($employee->end_date)->startOfDay();
        $daysUntil = $today->diffInDays($endDate, false);

        if ($daysUntil < 0) {
            continue;
        }

        $notificationDays = $employee->notification_days ?: [90, 60, 30, 7];
        if (!in_array($daysUntil, $notificationDays, true)) {
            continue;
        }

        $fullName = trim(sprintf('%s %s', $employee->first_name, $employee->surname));
        $subject = sprintf('Employee contract ending in %d days: %s', $daysUntil, $fullName);

        foreach ($channels as $type => $enabled) {
            if (!$enabled) {
                continue;
            }

            $channelRecipients = $recipientsByChannel[$type] ?? [];
            if ($type === 'Email' && $settings?->primary_email) {
                $channelRecipients[] = $settings->primary_email;
            }
            if (in_array($type, ['SMS', 'WhatsApp'], true) && $settings?->primary_phone) {
                $channelRecipients[] = $settings->primary_phone;
            }

            $channelRecipients = array_values(array_unique(array_filter($channelRecipients)));
            if (count($channelRecipients) === 0) {
                continue;
            }

            foreach ($channelRecipients as $recipient) {
                $exists = NotificationLog::query()
                    ->where('trigger_day', $daysUntil)
                    ->where('type', $type)
                    ->where('recipient', $recipient)
                    ->where('subject', $subject)
                    ->where('status', 'Sent')
                    ->exists();

                if ($exists) {
                    continue;
                }

                if ($type === 'Email') {
                    $sent = $notificationEmailService->sendEmployeeReminder($employee, $recipient, $daysUntil);
                    if ($sent) {
                        $sentCount++;
                    } else {
                        $failedEmailCount++;
                    }
                    continue;
                }

                NotificationLog::create([
                    'recipient' => $recipient,
                    'type' => $type,
                    'status' => 'Sent',
                    'subject' => $subject,
                    'trigger_day' => $daysUntil,
                ]);

                AuditLog::record([
                    'user' => 'System',
                    'action' => 'Sent Employee Notification',
                    'module' => 'System',
                    'details' => sprintf('%s notification sent for employee contract "%s" to %s (%d days)', $type, $fullName, $recipient, $daysUntil),
                    'status' => 'Success',
                ]);

                $sentCount++;
            }
        }
    }

    $this->info("Employee notifications recorded: {$sentCount}. Email failures: {$failedEmailCount}");
})->purpose('Send employee contract end date notifications');

Schedule::command('employees:send-notifications')->dailyAt('08:30');
