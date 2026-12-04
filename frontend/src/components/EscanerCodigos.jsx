import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { compararFirmas, firmaDeUrl, firmaVisual } from '../imagen';
import { Modal } from '../ui';

// Escáner para conteo/cobros: BarcodeDetector + comparación perceptual cuando
// el equipo no lee código. Nunca registra una sola coincidencia por color.
export default function EscanerCodigos({ open, onClose, onLeer, productos = [] }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const detectorRef = useRef(null);
  const firmasRef = useRef([]);
  const historialRef = useRef([]);
  const ultimoRef = useRef(0);
  const [estado, setEstado] = useState('iniciando');
  const [candidato, setCandidato] = useState('');
  const [codigo, setCodigo] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    let cancelado = false;
    let vivo = true;

    (async () => {
      const conImagen = (productos || []).filter((p) => p.imagen_url);
      const firmas = await Promise.all(conImagen.map((p) =>
        firmaDeUrl(p.imagen_url).then((firma) => (firma ? { producto: p, firma } : null))));
      if (vivo) firmasRef.current = firmas.filter(Boolean);
    })();

    const iniciar = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setEstado('no-soportado');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
        if (cancelado) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if ('BarcodeDetector' in window) {
          try {
            detectorRef.current = new window.BarcodeDetector({
              formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'data_matrix'],
            });
          } catch (error) {
            try { detectorRef.current = new window.BarcodeDetector(); }
            catch (e) { detectorRef.current = null; }
          }
        }
        setEstado('activo');

        const entregar = (valor) => {
          const texto = String(valor || '').trim();
          if (!texto) return;
          const ahora = Date.now();
          if (ahora - ultimoRef.current < 1500) return;
          ultimoRef.current = ahora;
          onLeer(texto);
        };

        const buscar = async () => {
          if (cancelado) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2) {
            let leyo = false;
            if (detectorRef.current) {
              try {
                const codigos = await detectorRef.current.detect(video);
                if (codigos?.length && codigos[0].rawValue) {
                  entregar(codigos[0].rawValue);
                  leyo = true;
                }
              } catch (error) { /* frame sin lectura */ }
            }
            if (!leyo && firmasRef.current.length) {
              try {
                const objetivo = firmaVisual(video, 32);
                let mejor = null;
                firmasRef.current.forEach((entry) => {
                  const cmp = compararFirmas(objetivo, entry.firma);
                  if (cmp.coincide && (!mejor || cmp.hamming < mejor.hamming)) mejor = { ...entry, hamming: cmp.hamming };
                });
                const ahora = Date.now();
                const recientes = historialRef.current.filter((h) => ahora - h.fecha < 2000);
                if (mejor) {
                  recientes.push({ id: mejor.producto.id, fecha: ahora });
                  setCandidato(mejor.producto.nombre);
                } else setCandidato('');
                historialRef.current = recientes.slice(-8);
                if (mejor && recientes.filter((h) => h.id === mejor.producto.id).length >= 4) {
                  const p = mejor.producto;
                  entregar(p.sku || p.codigo_barras || p.codigo || p.nombre);
                }
              } catch (error) { /* frame sin comparación */ }
            }
          }
          timerRef.current = window.setTimeout(buscar, 320);
        };
        buscar();
      } catch (error) {
        setEstado('sin-camara');
      }
    };
    iniciar();

    return () => {
      cancelado = true;
      vivo = false;
      window.clearTimeout(timerRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      historialRef.current = [];
    };
  }, [open, onLeer, productos]);

  return (
    <Modal open={open} onClose={onClose} title="Escanear producto" subtitle="Código de barras, QR o muestra el producto a la cámara" size="md">
      <div className="form-stack">
        <div style={{ position: 'relative', background: '#061c33', borderRadius: 12, overflow: 'hidden', aspectRatio: '4 / 3' }}>
          <video ref={videoRef} muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          <div style={{ position: 'absolute', inset: '18% 12%', border: '2px solid #25D366', borderRadius: 10, pointerEvents: 'none' }} />
        </div>
        {estado === 'iniciando' && <div className="notice notice-info"><Camera size={15} /> Activando cámara…</div>}
        {estado === 'activo' && (
          <div className="notice notice-info">
            {candidato ? `Confirmando: ${candidato}` : 'Mantén el código o el producto dentro del recuadro. Se requieren varias lecturas seguidas.'}
          </div>
        )}
        {estado === 'no-soportado' && <div className="notice notice-warn">Este dispositivo no abre la cámara. Escribe el código abajo.</div>}
        {estado === 'sin-camara' && <div className="notice notice-warn">No se pudo abrir la cámara. Revisa el permiso o escribe el código abajo.</div>}
        <div className="field">
          <label>Código o nombre del producto</label>
          <div className="inline">
            <input className="input" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ej. SNA004" />
            <button className="btn btn-primary btn-sm" disabled={!codigo.trim()} onClick={() => onLeer(codigo.trim())}>Usar</button>
          </div>
        </div>
        <button className="btn btn-outline btn-block" onClick={onClose}><X size={14} /> Cerrar escáner</button>
      </div>
    </Modal>
  );
}
