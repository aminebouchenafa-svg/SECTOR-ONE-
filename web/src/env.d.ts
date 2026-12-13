/// <reference types="vite/client" />
declare const __APP_VERSION__: string
declare module '*.png' { const src: string; export default src }
declare module '*.jpg' { const src: string; export default src }
declare module 'pdfjs-dist/build/pdf.worker.min.mjs?url' { const src: string; export default src }
