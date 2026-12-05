import { defineConfig } from 'vite';

// Caminhos relativos para funcionar em https://<usuario>.github.io/<repo>/.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
