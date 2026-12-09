<?php

use App\Http\Controllers\AuditLogController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\ClientController;
use App\Http\Controllers\ContractController;
use App\Http\Controllers\DepartmentController;
use App\Http\Controllers\EmployeeController;
use App\Http\Controllers\NotificationLogController;
use App\Http\Controllers\NotificationSettingController;
use App\Http\Controllers\SystemSettingController;
use App\Http\Controllers\TenderController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\SupplierController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/health', function (Request $request) {
    return response()->json([
        'status' => 'ok',
        'timestamp' => now()->toIso8601String(),
    ]);
});

Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');

Route::get('/contracts', [ContractController::class, 'index']);
Route::post('/contracts', [ContractController::class, 'store']);
Route::get('/contracts/{contract}', [ContractController::class, 'show']);
Route::get('/contracts/{contract}/document', [ContractController::class, 'document']);
Route::patch('/contracts/{contract}', [ContractController::class, 'update']);
Route::post('/contracts/{contract}/approve', [ContractController::class, 'approve']);
Route::post('/contracts/{contract}/archive', [ContractController::class, 'archive']);
Route::post('/contracts/{contract}/unarchive', [ContractController::class, 'unarchive']);
Route::delete('/contracts/{contract}', [ContractController::class, 'destroy']);

Route::get('/tenders', [TenderController::class, 'index']);
Route::post('/tenders', [TenderController::class, 'store']);
Route::get('/tenders/{tender}/document', [TenderController::class, 'document']);
Route::patch('/tenders/{tender}', [TenderController::class, 'update']);
Route::delete('/tenders/{tender}', [TenderController::class, 'destroy']);

Route::get('/clients', [ClientController::class, 'index']);
Route::post('/clients', [ClientController::class, 'store']);
Route::patch('/clients/{client}', [ClientController::class, 'update']);
Route::delete('/clients/{client}', [ClientController::class, 'destroy']);

Route::get('/suppliers', [SupplierController::class, 'index']);
Route::post('/suppliers', [SupplierController::class, 'store']);
Route::patch('/suppliers/{supplier}', [SupplierController::class, 'update']);
Route::delete('/suppliers/{supplier}', [SupplierController::class, 'destroy']);

Route::get('/departments', [DepartmentController::class, 'index']);
Route::post('/departments', [DepartmentController::class, 'store']);
Route::patch('/departments/{department}', [DepartmentController::class, 'update']);

Route::get('/employees', [EmployeeController::class, 'index']);
Route::post('/employees', [EmployeeController::class, 'store']);
Route::patch('/employees/{employee}', [EmployeeController::class, 'update']);
Route::delete('/employees/{employee}', [EmployeeController::class, 'destroy']);

Route::get('/users', [UserController::class, 'index']);
Route::post('/users', [UserController::class, 'store']);
Route::get('/users/{user}', [UserController::class, 'show']);
Route::patch('/users/{user}', [UserController::class, 'update']);
Route::delete('/users/{user}', [UserController::class, 'destroy']);

Route::get('/notification-settings', [NotificationSettingController::class, 'show']);
Route::put('/notification-settings', [NotificationSettingController::class, 'update']);

Route::get('/notification-logs', [NotificationLogController::class, 'index']);
Route::post('/notification-logs', [NotificationLogController::class, 'store']);
Route::post('/notification-logs/test', [NotificationLogController::class, 'test']);

Route::get('/audit-logs', [AuditLogController::class, 'index']);

Route::get('/system-settings', [SystemSettingController::class, 'show']);
Route::put('/system-settings', [SystemSettingController::class, 'update']);
