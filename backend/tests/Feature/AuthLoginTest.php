<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AuthLoginTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Artisan::call('migrate', [
            '--path' => 'database/migrations/0001_01_01_000000_create_users_table.php',
        ]);
        Artisan::call('migrate', [
            '--path' => 'database/migrations/2026_04_06_130409_add_profile_fields_to_users_table.php',
        ]);
        Artisan::call('migrate', [
            '--path' => 'database/migrations/2026_04_06_130424_create_audit_logs_table.php',
        ]);
    }

    public function test_active_user_can_log_in_with_valid_credentials(): void
    {
        $user = User::factory()->create([
            'name' => 'Test Admin',
            'email' => 'test-admin@straussdaly.co.za',
            'role' => 'Admin',
            'department' => 'Corporate Services',
            'status' => 'Active',
            'password' => Hash::make('Str0ng!TestPass'),
        ]);

        $response = $this->postJson('/api/login', [
            'email' => 'TEST-ADMIN@straussdaly.co.za',
            'password' => 'Str0ng!TestPass',
        ]);

        $response
            ->assertOk()
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonPath('user.email', $user->email)
            ->assertJsonPath('user.role', 'Admin')
            ->assertJsonMissingPath('user.password');
    }

    public function test_login_rejects_invalid_password(): void
    {
        User::factory()->create([
            'email' => 'user@straussdaly.co.za',
            'status' => 'Active',
            'password' => Hash::make('CorrectPass!123'),
        ]);

        $response = $this->postJson('/api/login', [
            'email' => 'user@straussdaly.co.za',
            'password' => 'WrongPass!123',
        ]);

        $response
            ->assertUnauthorized()
            ->assertJson([
                'message' => 'Invalid email or password.',
            ]);
    }

    public function test_login_rejects_unknown_email(): void
    {
        $response = $this->postJson('/api/login', [
            'email' => 'missing@straussdaly.co.za',
            'password' => 'AnyPass!123',
        ]);

        $response
            ->assertUnauthorized()
            ->assertJson([
                'message' => 'Invalid email or password.',
            ]);
    }

    public function test_login_blocks_inactive_user(): void
    {
        User::factory()->create([
            'email' => 'inactive@straussdaly.co.za',
            'status' => 'Inactive',
            'password' => Hash::make('ValidPass!123'),
        ]);

        $response = $this->postJson('/api/login', [
            'email' => 'inactive@straussdaly.co.za',
            'password' => 'ValidPass!123',
        ]);

        $response
            ->assertForbidden()
            ->assertJson([
                'message' => 'Your account is inactive. Please contact an administrator.',
            ]);
    }
}
