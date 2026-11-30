<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['id', 'physical_dossier_id', 'nomenclature_entry_id', 'metadata', 'metadata_revision', 'retention_status', 'retention_computation_base', 'retention_base_date', 'retention_years', 'first_eligible_date', 'retention_extension_date', 'current_version_id', 'destruction_started_at', 'created_by'])]
final class Document extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'metadata' => 'array',
            'metadata_revision' => 'integer',
            'retention_years' => 'integer',
            'retention_base_date' => 'date:Y-m-d',
            'first_eligible_date' => 'date:Y-m-d',
            'retention_extension_date' => 'date:Y-m-d',
            'destruction_started_at' => 'immutable_datetime',
        ];
    }

    public function versions(): HasMany
    {
        return $this->hasMany(DocumentVersion::class);
    }

    public function currentVersion(): BelongsTo
    {
        return $this->belongsTo(DocumentVersion::class, 'current_version_id');
    }

    public function nomenclatureEntry(): BelongsTo
    {
        return $this->belongsTo(NomenclatureEntry::class);
    }

    public function physicalDossier(): BelongsTo
    {
        return $this->belongsTo(PhysicalDossier::class);
    }
}
