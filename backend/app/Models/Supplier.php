<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Supplier extends Model
{
    protected $fillable = [
        'name',
        'address',
        'contacts',
    ];

    protected $casts = [
        'contacts' => 'array',
    ];

    public function contracts()
    {
        return $this->hasMany(Contract::class);
    }
}
