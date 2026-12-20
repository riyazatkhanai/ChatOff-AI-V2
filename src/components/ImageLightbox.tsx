import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { formatFileSize } from '../services/imageAttachmentService';

export interface LightboxImageItem {
  id: string;
  src: string;
  fileName: string;
  fileSizeBytes: number;
  width?: number;
  height?: number;
}

interface ImageLightboxProps {
  images: LightboxImageItem[];
  initialIndex: number;
  onClose: () => void;
}

export function ImageLightbox({ images, initialIndex, onClose }: ImageLightboxProps) {
  const [currentIndex, setCurrentIndex] = useState(
    Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1)))
  );
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setCurrentIndex(Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1))));
    setZoomed(false);
  }, [initialIndex, images.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        e.preventDefault();
        setZoomed(false);
        setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        e.preventDefault();
        setZoomed(false);
        setCurrentIndex((prev) => (prev + 1) % images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [images.length, onClose]);

  if (images.length === 0) return null;
  const active = images[currentIndex] ?? images[0];

  const metaParts = [formatFileSize(active.fileSizeBytes)];
  if (active.width && active.height) {
    metaParts.push(`${active.width} × ${active.height}`);
  }
  if (images.length > 1) {
    metaParts.push(`${currentIndex + 1} / ${images.length}`);
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Image preview: ${active.fileName}`}
      data-image-lightbox="open"
      className="fixed inset-0 z-[120] flex flex-col bg-black/92 backdrop-blur-sm text-white select-none"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="shrink-0 h-14 px-3 sm:px-5 flex items-center justify-between gap-3 bg-black/45 border-b border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate">{active.fileName}</p>
          <p className="text-[11px] text-white/70 truncate">{metaParts.join(' · ')}</p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            aria-label={zoomed ? 'Zoom out' : 'Zoom in'}
            title={zoomed ? 'Zoom out' : 'Zoom in'}
            className="h-11 w-11 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            {zoomed ? <ZoomOut className="w-5 h-5" /> : <ZoomIn className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close image preview"
            title="Close"
            className="h-11 w-11 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Center Image Stage */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-auto p-4 sm:p-8">
        {images.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setZoomed(false);
              setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
            }}
            aria-label="Previous image"
            className="fixed left-3 sm:left-5 top-1/2 -translate-y-1/2 z-10 h-11 w-11 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        <img
          src={active.src}
          alt={active.fileName}
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          className={
            zoomed
              ? 'max-w-none max-h-none w-auto h-auto rounded-lg shadow-2xl cursor-zoom-out'
              : 'max-w-full max-h-full object-contain rounded-lg shadow-2xl cursor-zoom-in'
          }
        />

        {images.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setZoomed(false);
              setCurrentIndex((prev) => (prev + 1) % images.length);
            }}
            aria-label="Next image"
            className="fixed right-3 sm:right-5 top-1/2 -translate-y-1/2 z-10 h-11 w-11 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}
