<?php

namespace App\Services;

use App\Mail\SystemAlertMail;
use App\Models\AuditLog;
use App\Models\Contract;
use App\Models\Employee;
use App\Models\NotificationLog;
use App\Models\Tender;
use Illuminate\Support\Facades\Mail;
use Throwable;

class NotificationEmailService
{
    public function sendContractReminder(Contract $contract, string $recipient, int $daysUntil): bool
    {
        $expiryDate = optional($contract->end_date)->format('d F Y');
        $subject = sprintf('Reminder - %s', $contract->title);

        return $this->sendEmail(
            recipient: $recipient,
            subject: $subject,
            headline: 'Contract Expiry Reminder',
            bodyLines: [
                sprintf(
                    'Kindly note that the contract "%s" is due to expire on %s.',
                    $contract->title,
                    $expiryDate ?: 'the recorded expiry date'
                ),
                sprintf(
                    'This reminder is being issued %d day%s before expiry to allow sufficient time for review, renewal, extension, or close-out action.',
                    $daysUntil,
                    $daysUntil === 1 ? '' : 's'
                ),
                'Please review the contract and take the necessary action to avoid any interruption, lapse, or compliance risk.',
            ],
            detailRows: [
                'Contract' => $contract->title,
                'Client' => $contract->client?->name ?? $contract->party_name,
                'Supplier' => $contract->supplier?->name ?? $contract->supplier_name,
                'Status' => $contract->status,
                'End Date' => $expiryDate,
                'Days Remaining' => (string) $daysUntil,
            ],
            actionUrl: $this->frontendUrl('/contracts/' . $contract->id),
            actionLabel: 'Please click here to view this contract',
            contractId: $contract->id,
            triggerDay: $daysUntil,
            auditAction: 'Sent Contract Notification',
            auditDetails: sprintf('Email notification sent for "%s" to %s (%d days)', $contract->title, $recipient, $daysUntil),
        );
    }

    public function sendTenderReminder(Tender $tender, string $recipient, int $daysUntil): bool
    {
        $subject = sprintf('Tender important date in %d days: %s', $daysUntil, $tender->name);

        return $this->sendEmail(
            recipient: $recipient,
            subject: $subject,
            headline: 'Tender reminder',
            bodyLines: [
                sprintf('The tender "%s" has an important date in %d day%s.', $tender->name, $daysUntil, $daysUntil === 1 ? '' : 's'),
                'Review the tender record and complete the required submission or follow-up work.',
            ],
            detailRows: [
                'Tender' => $tender->name,
                'Status' => $tender->status,
                'Important Date' => optional($tender->important_date)->format('Y-m-d'),
                'Days Remaining' => (string) $daysUntil,
            ],
            actionUrl: $this->frontendUrl('/tenders'),
            actionLabel: 'Open Tenders',
            contractId: null,
            triggerDay: $daysUntil,
            auditAction: 'Sent Tender Notification',
            auditDetails: sprintf('Email notification sent for tender "%s" to %s (%d days)', $tender->name, $recipient, $daysUntil),
        );
    }

    public function sendEmployeeReminder(Employee $employee, string $recipient, int $daysUntil): bool
    {
        $fullName = trim(sprintf('%s %s', $employee->first_name, $employee->surname));
        $subject = sprintf('Employee contract ending in %d days: %s', $daysUntil, $fullName);

        return $this->sendEmail(
            recipient: $recipient,
            subject: $subject,
            headline: 'Employee contract reminder',
            bodyLines: [
                sprintf('The employee contract for "%s" is due to end in %d day%s.', $fullName, $daysUntil, $daysUntil === 1 ? '' : 's'),
                'Review the employment record and take the required renewal or close-out action.',
            ],
            detailRows: [
                'First Name' => $employee->first_name,
                'Surname' => $employee->surname,
                'Start Date' => optional($employee->start_date)->format('Y-m-d'),
                'End Date' => optional($employee->end_date)->format('Y-m-d'),
                'Days Remaining' => (string) $daysUntil,
            ],
            actionUrl: $this->frontendUrl('/employees'),
            actionLabel: 'Open Employees',
            contractId: null,
            triggerDay: $daysUntil,
            auditAction: 'Sent Employee Notification',
            auditDetails: sprintf('Email notification sent for employee contract "%s" to %s (%d days)', $fullName, $recipient, $daysUntil),
        );
    }

    public function sendTestEmail(
        string $recipient,
        string $subject = 'Test notification',
        ?string $actionPath = null,
        ?string $actionLabel = null,
    ): NotificationLog
    {
        $resolvedActionPath = $actionPath ?: '/notifications';
        $resolvedActionLabel = $actionLabel ?: 'Open Notifications';

        return $this->sendAndLog(
            recipient: $recipient,
            subject: $subject,
            headline: 'Notification test',
            bodyLines: [
                'This is a live email delivery test from the Strauss Daly Contract Management System.',
                'If you received this message, the configured Laravel mail transport is working.',
            ],
            detailRows: [
                'Application' => config('app.name'),
                'Environment' => config('app.env'),
            ],
            actionUrl: $this->frontendUrl($resolvedActionPath),
            actionLabel: $resolvedActionLabel,
            contractId: null,
            triggerDay: null,
            auditAction: 'Sent Test Notification',
            auditDetails: sprintf('Sent test notification to %s', $recipient),
        );
    }

    private function sendEmail(
        string $recipient,
        string $subject,
        string $headline,
        array $bodyLines,
        array $detailRows,
        ?string $actionUrl,
        ?string $actionLabel,
        ?int $contractId,
        ?int $triggerDay,
        string $auditAction,
        string $auditDetails,
    ): bool {
        $log = $this->sendAndLog(
            recipient: $recipient,
            subject: $subject,
            headline: $headline,
            bodyLines: $bodyLines,
            detailRows: $detailRows,
            actionUrl: $actionUrl,
            actionLabel: $actionLabel,
            contractId: $contractId,
            triggerDay: $triggerDay,
            auditAction: $auditAction,
            auditDetails: $auditDetails,
        );

        return $log->status === 'Sent';
    }

    private function sendAndLog(
        string $recipient,
        string $subject,
        string $headline,
        array $bodyLines,
        array $detailRows,
        ?string $actionUrl,
        ?string $actionLabel,
        ?int $contractId,
        ?int $triggerDay,
        string $auditAction,
        string $auditDetails,
    ): NotificationLog {
        try {
            Mail::to($recipient)->send(
                new SystemAlertMail(
                    subjectLine: $subject,
                    headline: $headline,
                    bodyLines: $bodyLines,
                    detailRows: array_filter($detailRows, fn ($value) => filled($value)),
                    actionUrl: $actionUrl,
                    actionLabel: $actionLabel,
                )
            );

            $log = NotificationLog::create([
                'recipient' => $recipient,
                'type' => 'Email',
                'status' => 'Sent',
                'subject' => $subject,
                'contract_id' => $contractId,
                'trigger_day' => $triggerDay,
            ]);

            AuditLog::record([
                'user' => 'System',
                'action' => $auditAction,
                'module' => 'System',
                'details' => $auditDetails,
                'status' => 'Success',
            ]);

            return $log;
        } catch (Throwable $exception) {
            report($exception);

            $log = NotificationLog::create([
                'recipient' => $recipient,
                'type' => 'Email',
                'status' => 'Failed',
                'subject' => $subject,
                'contract_id' => $contractId,
                'trigger_day' => $triggerDay,
            ]);

            AuditLog::record([
                'user' => 'System',
                'action' => $auditAction,
                'module' => 'System',
                'details' => sprintf('%s. Mailer error: %s', $auditDetails, $exception->getMessage()),
                'status' => 'Failed',
            ]);

            return $log;
        }
    }

    private function frontendUrl(string $path): ?string
    {
        $base = rtrim((string) (env('FRONTEND_URL') ?: config('app.url')), '/');

        if ($base === '') {
            return null;
        }

        return $base . '/' . ltrim($path, '/');
    }
}
