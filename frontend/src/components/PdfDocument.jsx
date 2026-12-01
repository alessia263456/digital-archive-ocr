import React, { createContext, forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useRef, useState } from 'react';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import './PdfDocument.css';

const assetBase = `${import.meta.env.BASE_URL}pdfjs/`;
const PdfContext = createContext(null);
let pdfjsPromise;

function loadPdfjs() {
  pdfjsPromise ??= import('pdfjs-dist').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    return pdfjs;
  });
  return pdfjsPromise;
}

function PdfCanvasPage({ pdf, pageNumber, rootRef, scale, maximumWidth, onError, thumbnail = false }) {
  const pageRef = useRef(null);
  const canvasRef = useRef(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [page, setPage] = useState(null);
  const [pageRatio, setPageRatio] = useState(0.72);
  const [pageError, setPageError] = useState(false);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = pageRef.current;
    if (!element) return undefined;
    const observer = new IntersectionObserver(([entry]) => setNearViewport(entry.isIntersecting), {
      root: rootRef?.current || null,
      rootMargin: thumbnail ? '160px' : '640px',
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [rootRef, thumbnail]);

  useEffect(() => {
    if (!nearViewport || !pdf) return undefined;
    let active = true;
    setPageError(false);
    pdf.getPage(pageNumber).then((loadedPage) => {
      if (!active) return;
      const viewport = loadedPage.getViewport({ scale: 1 });
      setPageRatio(viewport.width / viewport.height);
      setPage(loadedPage);
    }).catch((error) => {
      if (!active) return;
      setPageError(true);
      onError?.(error);
    });
    return () => {
      active = false;
      setPage(null);
      setPageError(false);
    };
  }, [pdf, pageNumber, nearViewport, onError]);

  useEffect(() => {
    const element = pageRef.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!nearViewport || !page || !canvas || !width) return undefined;
    const renderScale = width / page.getViewport({ scale: 1 }).width;
    const viewport = page.getViewport({ scale: renderScale });
    const outputScale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(viewport.width * outputScale);
    canvas.height = Math.ceil(viewport.height * outputScale);
    canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
    const context = canvas.getContext('2d', { alpha: false });
    const task = page.render({
      canvasContext: context,
      viewport,
      transform: outputScale === 1 ? null : [outputScale, 0, 0, outputScale, 0, 0],
      background: '#FFFFFF',
    });
    task.promise.catch((error) => {
      if (error?.name !== 'RenderingCancelledException') onError?.(error);
    });
    return () => task.cancel();
  }, [nearViewport, page, width, scale, thumbnail, onError]);

  return <div ref={pageRef} className={`pdf-page-canvas${thumbnail ? ' pdf-page-canvas-thumbnail' : ''}${pageError ? ' pdf-page-load-failed' : ''}`} style={{ width: thumbnail ? '100%' : `${scale}%`, maxWidth: thumbnail || scale <= 100 ? maximumWidth : 'none', aspectRatio: pageRatio }} data-page={pageNumber}>
    {nearViewport && page && <canvas ref={canvasRef} aria-label={thumbnail ? `Miniatura, pagina ${pageNumber}` : `Pagina ${pageNumber}`} />}
    {nearViewport && pageError && <span className="pdf-page-load-error" role="alert">Pagina {pageNumber} nu a putut fi încărcată.</span>}
  </div>;
}

function PdfPageSequence({ scale = 100, currentPage, onPageChange, maximumWidth = 'calc(var(--space-3xl) * 12 + var(--space-2xl))', className = '', onError }) {
  const { pdf, pageCount, registerSequence } = useContext(PdfContext);
  const scrollRef = useRef(null);
  const lastPageRef = useRef(currentPage);

  useEffect(() => {
    registerSequence(scrollRef);
  }, [registerSequence]);

  useEffect(() => { lastPageRef.current = currentPage; }, [currentPage]);

  function updateCurrentPage() {
    const viewport = scrollRef.current;
    if (!viewport) return;
    const box = viewport.getBoundingClientRect();
    const center = box.top + box.height / 2;
    const pageElements = [...viewport.querySelectorAll('.pdf-document-page')];
    const lastPageNumber = Number(pageElements.at(-1)?.dataset.page);
    const closest = [...pageElements].sort((left, right) => {
      const a = left.getBoundingClientRect(), b = right.getBoundingClientRect();
      return Math.abs((a.top + a.bottom) / 2 - center) - Math.abs((b.top + b.bottom) / 2 - center);
    })[0];
    const atMobileEnd = window.matchMedia('(max-width: 639px)').matches
      && currentPage === lastPageNumber
      && viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1;
    const pageNumber = atMobileEnd
      ? lastPageNumber
      : closest ? Number(closest.dataset.page) : 0;
    if (pageNumber && pageNumber !== lastPageRef.current) {
      lastPageRef.current = pageNumber;
      onPageChange?.(pageNumber);
    }
  }

  return <div ref={scrollRef} className={`pdf-document-pages ${className}`} aria-label="Pagini document" onScroll={updateCurrentPage}>
    {pdf && Array.from({ length: pageCount }, (_, index) => index + 1).map((pageNumber) => {
      return <article className="pdf-document-page" data-page={pageNumber} key={pageNumber}>
        <PdfCanvasPage pdf={pdf} pageNumber={pageNumber} rootRef={scrollRef} scale={scale} maximumWidth={maximumWidth} onError={onError} />
      </article>;
    })}
  </div>;
}

function PdfPageThumbnails({ onSelectPage, currentPage, onError }) {
  const { pdf, pageCount, goToPage } = useContext(PdfContext);
  const scrollRef = useRef(null);
  return <ol className="pdf-page-thumbnails" ref={scrollRef} aria-label="Miniaturi de pagină">
    {pdf && Array.from({ length: pageCount }, (_, index) => index + 1).map((pageNumber) => {
      return <li key={pageNumber}>
      <button className="pdf-page-thumbnail" type="button" aria-current={currentPage === pageNumber ? 'page' : undefined} aria-label={`Pagina ${pageNumber}`} onClick={() => { goToPage(pageNumber); onSelectPage?.(pageNumber); }}>
        <PdfCanvasPage pdf={pdf} pageNumber={pageNumber} rootRef={scrollRef} scale={100} maximumWidth="calc(var(--space-3xl) * 2 - var(--space-sm))" onError={onError} thumbnail />
        <span>Pagina {pageNumber}</span>
      </button>
    </li>;
    })}
  </ol>;
}

export const PdfDocument = forwardRef(function PdfDocument({ source, className = '', children, onError, onPageCount, initialPage = 1 }, ref) {
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [pageCount, setPageCount] = useState(0);
  const [pdf, setPdf] = useState(null);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const sequenceRef = useRef(null);
  const callbacksRef = useRef({ onError, onPageCount });
  callbacksRef.current = { onError, onPageCount };

  useEffect(() => {
    setPageCount(0);
    setPdf(null);
    setCurrentPage(initialPage);
    setError('');
    if (!source) { setStatus('idle'); return undefined; }
    setStatus('loading');
    let active = true;
    let loadingTask;
    loadPdfjs().then(({ getDocument }) => {
      if (!active) return null;
      loadingTask = getDocument({
        url: source,
        withCredentials: true,
        disableRange: false,
        rangeChunkSize: 65536,
        cMapUrl: `${assetBase}cmaps/`,
        cMapPacked: true,
        iccUrl: `${assetBase}iccs/`,
        standardFontDataUrl: `${assetBase}standard_fonts/`,
        wasmUrl: `${assetBase}wasm/`,
        useWorkerFetch: true,
      });
      return loadingTask.promise;
    }).then((documentProxy) => {
      if (!documentProxy) return;
      if (!active) { void documentProxy.destroy(); return; }
      setPdf(documentProxy);
      setPageCount(documentProxy.numPages);
      setStatus('ready');
      callbacksRef.current.onPageCount?.(documentProxy.numPages);
    }).catch((requestError) => {
      if (!active) return;
      setStatus('error');
      setError('PDF-ul nu a putut fi încărcat. Reîncărcați pagina și încercați din nou.');
      callbacksRef.current.onError?.(requestError);
    });
    return () => {
      active = false;
      if (loadingTask) void loadingTask.destroy();
    };
  }, [source, initialPage]);

  const registerSequence = useCallback((sequence) => { sequenceRef.current = sequence; }, []);
  const goToPage = useCallback((pageNumber) => {
    sequenceRef.current?.current?.querySelector(`article[data-page="${pageNumber}"]`)?.scrollIntoView({ block: 'center' });
    setCurrentPage(pageNumber);
  }, []);
  useImperativeHandle(ref, () => ({
    goToPage,
  }), [goToPage]);

  return <PdfContext.Provider value={{ pdf, pageCount, currentPage, setCurrentPage, registerSequence, goToPage }}>
    <div className={`pdf-document ${className}`} aria-busy={status === 'loading'}>
      {status === 'loading' && <p className="pdf-document-status" role="status">Se încarcă paginile documentului…</p>}
      {status === 'error' && <p className="pdf-document-error" role="alert">{error}</p>}
      {typeof children === 'function' ? children({ status, error, pageCount, currentPage, setCurrentPage, goToPage }) : children}
    </div>
  </PdfContext.Provider>;
});

export { PdfPageSequence, PdfPageThumbnails };
