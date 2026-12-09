<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class UserSeeder extends Seeder
{
    /**
     * Seed the application's core users without embedding plaintext credentials.
     *
     * Set SEED_DEFAULT_PASSWORD in your local .env when seeding a fresh environment;
     * otherwise each newly created account receives a unique random password.
     * Existing user records and passwords are never overwritten.
     */
    public function run(): void
    {
        $defaultPassword = env('SEED_DEFAULT_PASSWORD');

        $users = [
            [
                'name' => 'Admin',
                'email' => 'admin@straussdaly.co.za',
                'role' => 'Admin',
                'department' => 'Corporate Services',
                'status' => 'Active',
            ],
            [
                'name' => 'Paula Authoriser',
                'email' => 'authoriser@straussdaly.co.za',
                'role' => 'Authoriser',
                'department' => 'Corporate Services',
                'status' => 'Active',
            ],
            [
                'name' => 'Sarah Manager',
                'email' => 'manager@straussdaly.co.za',
                'role' => 'Manager',
                'department' => 'Conveyancing',
                'status' => 'Active',
            ],
            [
                'name' => 'Mike Viewer',
                'email' => 'viewer@straussdaly.co.za',
                'role' => 'Viewer',
                'department' => 'Finance',
                'status' => 'Active',
            ],
        ];

        foreach ($users as $user) {
            $password = is_string($defaultPassword) && $defaultPassword !== ''
                ? $defaultPassword
                : Str::random(24);

            User::firstOrCreate(
                ['email' => $user['email']],
                [
                    'name' => $user['name'],
                    'role' => $user['role'],
                    'department' => $user['department'],
                    'status' => $user['status'],
                    'email_verified_at' => now(),
                    'password' => Hash::make($password),
                ]
            );
        }
    }
}
