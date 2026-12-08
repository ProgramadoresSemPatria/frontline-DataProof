// Copia o WASM do MediaPipe para public/ (servido pelo próprio domínio; o SEB não libera CDN).
import { cpSync } from 'node:fs';
cpSync('node_modules/@mediapipe/tasks-vision/wasm', 'public/mediapipe/wasm', { recursive: true });
