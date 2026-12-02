import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './auth';
import { ToastProvider } from './ui';
import { instalarTelemetria } from './telemetria';
import { reenviarCola } from './api';
import './styles.css';

instalarTelemetria();

// Filas y tarjetas marcadas como clicables también se abren con teclado.
// Antes solo respondían al ratón: inaccesible con lector de pantalla/tab.
document.addEventListener('keydown', (evento) => {
  const elemento = evento.target;
  if ((evento.key === 'Enter' || evento.key === ' ')
    && elemento?.matches?.('[data-clickable]')) {
    evento.preventDefault();
    elemento.click();
  }
});

// Tema persistido antes del primer render para evitar parpadeo.
// Se aceptan ambos valores por compatibilidad con versiones anteriores.
const temaGuardado = localStorage.getItem('dadini_tema') || 'claro';
document.documentElement.dataset.theme = temaGuardado === 'dark' ? 'oscuro' : temaGuardado;
if (temaGuardado === 'dark') localStorage.setItem('dadini_tema', 'oscuro');

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);

// PWA: el service worker cachea la interfaz para que el sistema abra sin red.
// Solo en producción (en dev el archivo no existe en el servidor de Vite).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    // El service worker avisa cuando hay red: antes el mensaje se publicaba
    // pero nadie lo escuchaba y la cola solo se reenviaba con el evento online.
    navigator.serviceWorker.addEventListener('message', (evento) => {
      if (evento.data?.tipo === 'SINCRONIZAR') reenviarCola();
    });
  });
}
