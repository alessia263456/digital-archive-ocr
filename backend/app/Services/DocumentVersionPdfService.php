<?php

namespace App\Services;

use App\Models\DocumentVersion;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\Process\Process;

final class DocumentVersionPdfService
{
    public function __construct(private readonly DocumentStorageService $storage) {}

    public function originalPdfPath(DocumentVersion $version): ?string
    {
        if ($version->source_pdf_storage_key && $this->storage->exists($version->source_pdf_storage_key)) {
            return $version->source_pdf_storage_key;
        }

        $sourceKeys = $version->source_storage_keys ?? [];
        foreach ($sourceKeys as $key) {
            if (strtolower(pathinfo($key, PATHINFO_EXTENSION)) === 'pdf' && $this->storage->exists($key)) {
                return $key;
            }
        }

        if ($sourceKeys === [] || collect($sourceKeys)->contains(fn (string $key): bool => !in_array(
            strtolower(pathinfo($key, PATHINFO_EXTENSION)), ['jpg', 'jpeg', 'png'], true,
        ))) {
            return null;
        }

        $destination = "versions/{$version->document_id}/{$version->id}/source/original.pdf";
        if ($this->storage->exists($destination)) return $destination;

        $work = sys_get_temp_dir().'/document-version-pdf-'.Str::uuid();
        if (!mkdir($work, 0700)) throw new RuntimeException('Spațiul temporar pentru PDF nu poate fi creat.');
        try {
            $images = [];
            foreach ($sourceKeys as $index => $key) {
                $extension = strtolower(pathinfo($key, PATHINFO_EXTENSION));
                $extension = $extension === 'jpeg' ? 'jpg' : $extension;
                $path = $work.'/'.sprintf('%04d', $index).'.'.$extension;
                $source = $this->storage->readStream($key);
                if (!is_resource($source)) throw new RuntimeException('Imaginea originală nu poate fi citită.');
                $target = fopen($path, 'xb');
                try {
                    if (!is_resource($target) || stream_copy_to_stream($source, $target) === false) {
                        throw new RuntimeException('Imaginea originală nu poate fi pregătită.');
                    }
                } finally {
                    fclose($source);
                    if (is_resource($target)) fclose($target);
                }
                $images[] = $path;
            }

            $pdf = $work.'/original.pdf';
            (new Process(['img2pdf', '--imgsize', '300dpi', '--output', $pdf, ...$images]))->mustRun();
            $stream = fopen($pdf, 'rb');
            try {
                if (!is_resource($stream) || !$this->storage->put($destination, $stream, ['visibility' => 'private'])) {
                    throw new RuntimeException('PDF-ul original nu a putut fi pregătit.');
                }
            } finally {
                if (is_resource($stream)) fclose($stream);
            }

            return $destination;
        } finally {
            File::deleteDirectory($work);
        }
    }
}
