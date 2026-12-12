// Estado de la pestaña Ejecución, subido a App para que la auditoría en curso siga
// sondeándose aunque se cambie de pestaña. Solo usa el Módulo 1: nunca lanza análisis.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { iniciarAuditoria } from '../api/ejecucion.js';
import { obtenerTareaActual } from '../api/lectura.js';
import { INTERVALO_SONDEO_AUDITORIA_MS } from '../config.js';
import { useSondeoTarea } from '../hooks/useSondeoTarea.js';
import { horaReloj } from '../utilidades/formato.js';
import {
  esExitosa,
  lineaComando,
  lineaErrorApi,
  lineaFase,
  lineasAceptada,
  lineasFinales,
  lineasReenganche,
} from '../vistas/ejecucion/lineasTerminal.js';

export const ESTADO_INICIAL = Object.freeze({ fase: 'inactivo', ruta: '', tarea: null, lineas: [] });

/** Reducer puro de la máquina inactivo → ejecutando → exitosa | fallida → inactivo. */
export function reducerEjecucion(estado, accion) {
  const hora = accion.hora ?? horaReloj();
  switch (accion.tipo) {
    case 'RUTA':
      return { ...estado, ruta: accion.valor };
    case 'INICIAR':
      return { ...estado, fase: 'ejecutando', tarea: null, lineas: [lineaComando(hora, accion.ruta)] };
    case 'ACEPTADA':
      return { ...estado, tarea: accion.tarea, lineas: [...estado.lineas, ...lineasAceptada(hora, accion.tarea)] };
    case 'REENGANCHAR':
      return { ...estado, fase: 'ejecutando', tarea: accion.tarea, lineas: lineasReenganche(hora, accion.tarea) };
    case 'PROGRESO': {
      if (estado.fase !== 'ejecutando') return estado;
      const cambioFase = estado.tarea && accion.tarea.fase !== estado.tarea.fase && accion.tarea.estado === 'ejecutando';
      return {
        ...estado,
        tarea: accion.tarea,
        lineas: cambioFase ? [...estado.lineas, lineaFase(hora, accion.tarea.fase)] : estado.lineas,
      };
    }
    case 'TERMINADA':
      if (estado.fase !== 'ejecutando') return estado;
      return {
        ...estado,
        fase: esExitosa(accion.tarea) ? 'exitosa' : 'fallida',
        tarea: accion.tarea,
        lineas: [...estado.lineas, ...lineasFinales(hora, accion.tarea)],
      };
    case 'FALLO':
      if (estado.fase !== 'ejecutando') return estado;
      return { ...estado, fase: 'fallida', lineas: [...estado.lineas, lineaErrorApi(hora, accion.error)] };
    case 'OCULTAR':
      // La ruta escrita se conserva siempre: solo se oculta el terminal y el resultado.
      return { ...estado, fase: 'inactivo', tarea: null, lineas: [] };
    default:
      return estado;
  }
}

/** Limpieza aplicada en una COPIA al enviar: espacios de los extremos y comillas envolventes. */
export function rutaParaEnviar(texto) {
  let r = String(texto ?? '').trim();
  const m = /^(["'])(.*)\1$/.exec(r);
  if (m) r = m[2].trim();
  return r;
}

const Contexto = createContext(null);

export function EjecucionProvider({ children }) {
  const [estado, despachar] = useReducer(reducerEjecucion, ESTADO_INICIAL);
  const [otraTareaActiva, setOtraTareaActiva] = useState(false);
  const enVuelo = useRef(false);

  // Reenganche: si al abrir la app ya hay una auditoría en curso (p. ej. tras recargar), se sigue.
  useEffect(() => {
    let vivo = true;
    obtenerTareaActual()
      .then(({ tarea }) => {
        if (!vivo || !tarea) return;
        if (tarea.tipo === 'auditoria') {
          enVuelo.current = true;
          despachar({ tipo: 'REENGANCHAR', tarea });
        } else {
          setOtraTareaActiva(true);
        }
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);

  const terminar = useCallback(() => {
    enVuelo.current = false;
  }, []);

  useSondeoTarea(estado.fase === 'ejecutando' ? estado.tarea?.id : null, INTERVALO_SONDEO_AUDITORIA_MS, {
    alActualizar: (tarea) => despachar({ tipo: 'PROGRESO', tarea }),
    alTerminar: (tarea) => {
      terminar();
      despachar({ tipo: 'TERMINADA', tarea });
    },
    alFallar: (error) => {
      terminar();
      despachar({ tipo: 'FALLO', error });
    },
  });

  const auditar = useCallback(async () => {
    const ruta = rutaParaEnviar(estado.ruta);
    if (!ruta || enVuelo.current) return;
    enVuelo.current = true; // bloqueo síncrono contra el doble clic
    despachar({ tipo: 'INICIAR', ruta });
    try {
      const { tarea } = await iniciarAuditoria(ruta);
      despachar({ tipo: 'ACEPTADA', tarea });
    } catch (error) {
      enVuelo.current = false;
      despachar({ tipo: 'FALLO', error });
    }
  }, [estado.ruta]);

  const valor = useMemo(
    () => ({
      estado,
      otraTareaActiva,
      setOtraTareaActiva,
      setRuta: (valor) => despachar({ tipo: 'RUTA', valor }),
      auditar,
      ocultar: () => despachar({ tipo: 'OCULTAR' }),
    }),
    [estado, otraTareaActiva, auditar],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useEjecucion() {
  const v = useContext(Contexto);
  if (!v) throw new Error('useEjecucion debe usarse dentro de EjecucionProvider');
  return v;
}
