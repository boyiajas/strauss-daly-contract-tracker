<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Tender extends Model
{
    protected $fillable = [
        'name',
        'important_date',
        'status',
        'description',
        'notification_email',
        'notification_phone',
        'notification_emails',
        'notification_phones',
        'notification_days',
        'documents',
    ];

    protected $casts = [
        'important_date' => 'date',
        'notification_emails' => 'array',
        'notification_phones' => 'array',
        'notification_days' => 'array',
        'documents' => 'array',
    ];
}
