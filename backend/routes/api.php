<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\DocumentDraftController;
use App\Http\Controllers\PhysicalDossierController;
use App\Http\Controllers\ArchiveController;
use App\Http\Controllers\DocumentMetadataController;
use App\Http\Controllers\DocumentAccessController;
use App\Http\Controllers\AdminAccountController;
use App\Http\Controllers\AdminFolderPermissionController;
use App\Http\Controllers\ShareLinkController;
use App\Http\Controllers\AuditHistoryController;
use App\Http\Controllers\RetentionController;
use App\Http\Controllers\NomenclatureController;
use App\Http\Controllers\StatisticsController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\DocumentDestructionController;
use Illuminate\Support\Facades\Route;

Route::post('/login', [AuthController::class, 'login'])
    ->middleware('throttle:login')
    ->name('auth.login');

Route::post('/logout', [AuthController::class, 'logout'])
    ->middleware('auth:web')
    ->name('auth.logout');

Route::post('/share-links/authorize', [ShareLinkController::class, 'authorizeRecipient'])->name('share-links.authorize');

Route::get('/user', [AuthController::class, 'currentUser'])
    ->middleware(['auth:web', 'session.lifetime'])
    ->name('auth.user');

Route::middleware(['auth:web', 'session.lifetime', 'role:admin'])->prefix('admin')->group(function () {
    Route::get('/accounts', [AdminAccountController::class, 'index'])->name('admin.accounts.index');
    Route::post('/accounts', [AdminAccountController::class, 'store'])->name('admin.accounts.store');
    Route::delete('/accounts/{account}', [AdminAccountController::class, 'destroy'])->whereNumber('account')->name('admin.accounts.destroy');
    Route::get('/accounts/{account}/permissions', [AdminFolderPermissionController::class, 'index'])
        ->whereNumber('account')->name('admin.accounts.permissions.index');
    Route::put('/permissions', [AdminFolderPermissionController::class, 'store'])->name('admin.permissions.store');
    Route::delete('/permissions', [AdminFolderPermissionController::class, 'destroy'])->name('admin.permissions.destroy');
});

Route::middleware(['auth:web', 'session.lifetime', 'role:admin'])->group(function () {
    Route::post('/documents/{document}/destruction', [DocumentDestructionController::class, 'destroy'])->name('documents.destruction');
});

Route::middleware(['auth:web', 'session.lifetime', 'role:admin'])
    ->post('/documents/{document}/retention-extension', [RetentionController::class, 'extend'])
    ->name('documents.retention-extension');

Route::middleware(['auth:web', 'session.lifetime', 'role:admin,arhivar'])->group(function () {
    Route::get('/statistics', [StatisticsController::class, 'index'])->name('statistics.index');
    Route::get('/retention/documents', [RetentionController::class, 'index'])->name('retention.documents.index');
    Route::get('/audit-events', [AuditHistoryController::class, 'index'])->name('audit-events.index');
    Route::get('/destruction-evidence/{document}', [DocumentDestructionController::class, 'evidence'])->name('destruction-evidence.show');
    Route::get('/nomenclature', [NomenclatureController::class, 'index'])->name('nomenclature.index');
    Route::get('/share-links', [ShareLinkController::class, 'index'])->name('share-links.index');
    Route::post('/share-links', [ShareLinkController::class, 'store'])->name('share-links.store');
    Route::delete('/share-links/{shareLink}', [ShareLinkController::class, 'destroy'])->name('share-links.destroy');
    Route::get('/documents/{document}/versions', [DocumentAccessController::class, 'versions'])->name('documents.versions.index');
    Route::get('/documents/{document}/metadata', [DocumentMetadataController::class, 'show'])->name('documents.metadata.show');
    Route::patch('/documents/{document}/metadata', [DocumentMetadataController::class, 'update'])->name('documents.metadata.update');
    Route::get('/physical-dossiers', [PhysicalDossierController::class, 'index'])->name('physical-dossiers.index');
    Route::post('/drafts', [DocumentDraftController::class, 'store'])->name('drafts.store');
    Route::get('/drafts/queue', [DocumentDraftController::class, 'queue'])->name('drafts.queue');
    Route::get('/drafts/recent', [DocumentDraftController::class, 'recent'])->name('drafts.recent');
    Route::delete('/drafts/{draft}', [DocumentDraftController::class, 'destroy'])->name('drafts.destroy');
    Route::post('/drafts/{draft}/retry', [DocumentDraftController::class, 'retry'])->name('drafts.retry');
    Route::post('/drafts/{draft}/permanent-failure', [DocumentDraftController::class, 'permanentFailure'])->name('drafts.permanent-failure');
    Route::get('/drafts/{draft}', [DocumentDraftController::class, 'show'])->name('drafts.show');
    Route::get('/drafts/{draft}/ocr', [DocumentDraftController::class, 'ocr'])->name('drafts.ocr');
    Route::get('/drafts/{draft}/editor', [DocumentDraftController::class, 'editor'])->name('drafts.editor');
    Route::patch('/drafts/{draft}/editor/ocr', [DocumentDraftController::class, 'saveEditorOcr'])->name('drafts.editor.ocr');
    Route::patch('/drafts/{draft}/editor/redaction-marks', [DocumentDraftController::class, 'saveRedactionMarks'])->name('drafts.editor.redaction-marks');
    Route::post('/drafts/{draft}/editor/redaction-preview', [DocumentDraftController::class, 'generateRedaction'])->name('drafts.editor.redaction-preview');
    Route::get('/drafts/{draft}/editor/redaction-preview', [DocumentDraftController::class, 'redactedPdf'])->name('drafts.editor.redaction-preview.show');
    Route::get('/drafts/{draft}/editor/pages/{page}/image', [DocumentDraftController::class, 'editorPageImage'])->whereNumber('page')->name('drafts.editor.page-image');
    Route::get('/drafts/{draft}/metadata', [DocumentDraftController::class, 'metadata'])->name('drafts.metadata');
    Route::patch('/drafts/{draft}/metadata', [DocumentDraftController::class, 'updateMetadata'])->name('drafts.metadata.update');
    Route::post('/drafts/{draft}/metadata/confirm', [DocumentDraftController::class, 'confirmMetadata'])->name('drafts.metadata.confirm');
    Route::post('/drafts/{draft}/review/confirm', [DocumentDraftController::class, 'confirmFinalReview'])->name('drafts.review.confirm');
    Route::post('/drafts/{draft}/publish', [DocumentDraftController::class, 'publish'])->name('drafts.publish');
    Route::post('/drafts/{draft}/preview', [DocumentDraftController::class, 'preview'])->name('drafts.preview');
});

Route::middleware(['auth:web', 'session.lifetime', 'role:admin,arhivar'])->post('/physical-dossiers', [PhysicalDossierController::class, 'store'])->name('physical-dossiers.store');

Route::middleware(['auth:web', 'session.lifetime', 'role:admin,arhivar,cititor'])->group(function () {
    Route::get('/notifications', [NotificationController::class, 'index'])->name('notifications.index');
    Route::get('/documents/{document}/viewer', [DocumentAccessController::class, 'viewer'])->name('documents.viewer');
    Route::get('/documents/{document}/versions/{version}/pdf', [DocumentAccessController::class, 'pdf'])->name('documents.pdf');
    Route::get('/archive/browse', [ArchiveController::class, 'browse'])->name('archive.browse');
    Route::get('/documents', [ArchiveController::class, 'index'])->name('documents.index');
});
