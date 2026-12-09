<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $email = strtolower(trim($credentials['email']));

        $user = User::query()
            ->whereRaw('LOWER(email) = ?', [$email])
            ->first();

        if (! $user || ! Hash::check($credentials['password'], $user->password)) {
            AuditLog::record([
                'user' => $email,
                'action' => 'Failed Login',
                'module' => 'Authentication',
                'details' => sprintf('Failed login attempt for "%s"', $email),
                'status' => 'Failed',
            ]);

            return response()->json([
                'message' => 'Invalid email or password.',
            ], 401);
        }

        if (strtolower((string) $user->status) !== 'active') {
            AuditLog::record([
                'user' => $user->name,
                'action' => 'Blocked Login',
                'module' => 'Authentication',
                'details' => sprintf('Inactive account login attempt for "%s"', $user->email),
                'status' => 'Failed',
            ]);

            return response()->json([
                'message' => 'Your account is inactive. Please contact an administrator.',
            ], 403);
        }

        AuditLog::record([
            'user' => $user->name,
            'action' => 'Logged In',
            'module' => 'Authentication',
            'details' => sprintf('User "%s" (%s) signed in', $user->name, $user->email),
            'status' => 'Success',
        ]);

        return response()->json([
            'user' => $user,
        ]);
    }
}
