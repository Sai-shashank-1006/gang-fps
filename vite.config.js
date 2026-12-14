import { defineConfig } from 'vite';

// Relative asset paths, so the build works at https://<user>.github.io/<repo>/ whatever the repo is called.
export default defineConfig({ base: './' });
