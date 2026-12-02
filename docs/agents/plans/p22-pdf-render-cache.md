# Deferred performance improvement — temporary private raster cache

**Status:** Deferred until after final integration and acceptance. No implementation or contract change is part of the current timeout fix.

The proposed future improvement is to reuse OCR-time page rasters in a private cache with a 12-hour inactivity TTL. Successful Editor page-image delivery and Redaction use would refresh the TTL; expired or missing sets would regenerate in bounded background processing without rerunning OCR. A scheduled cleanup would remove only raster-cache objects and preserve originals, OCR results, redacted PDFs, approved versions, and audit records.

Revisit after submission with a separate approved plan. Reuse the existing database queue and PostgreSQL locking if still applicable, preserve current synchronous Redaction generation when cached rasters are available, and propose any required C-011 or C-028 contract changes separately before implementation.
