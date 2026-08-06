<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Employee extends Model
{
    protected $fillable = [
        'first_name',
        'surname',
        'start_date',
        'end_date',
        'notification_days',
    ];

    protected $casts = [
        'start_date' => 'date',
        'end_date' => 'date',
        'notification_days' => 'array',
    ];
}
