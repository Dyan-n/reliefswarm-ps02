import '@testing-library/jest-dom/vitest';

if (typeof window !== 'undefined') {
  if (typeof window.URL.createObjectURL !== 'function') {
    window.URL.createObjectURL = () => 'blob:mock-maplibre-worker';
  }
  if (typeof window.URL.revokeObjectURL !== 'function') {
    window.URL.revokeObjectURL = () => {};
  }
  if (typeof HTMLCanvasElement !== 'undefined') {
    // Avoid jsdom noisy stderr when axe-core / MapLibre probe canvas context
    HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  }
}
