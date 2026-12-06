import { defineConfig } from 'vite';

// Relative base so the build can be dropped on any static host or sub-folder.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1200 } });
